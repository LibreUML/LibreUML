/** A Mermaid `sequenceDiagram`, as an interaction of the model. */
import type { FragmentKind, IRInteractionFragment, IRMessage, MessageKind, SemanticModel, ViewNode } from '../../core/domain/vfs/vfs.types';
import { applyMessageCreation } from '../../store/modelOps/sequenceRules';
import { computeSlotLayout, LIFELINE_HEAD_W, stateInvariantSlotY } from '../../features/diagram/hooks/controllers/sequenceLayout';
import { getNoteShapeSize } from '../../canvas/shapes/NoteShape';
import type { NoteViewModel } from '../../adapters/view-models/node.view-model';
import { emptyModel } from '../../store/emptyModel';
import { plainText, type MermaidDiagram, type MermaidSource, type SkipReason, type Statement } from './source';

/** Longest first, so `-->>` is not read as `-->`. */
const ARROWS = [
  '<<-->>', '<<->>', '-->>', '--|\\', '--|/', '--//', '->>', '-->', '--x', '--)', '--\\', '-|\\', '-|/', '-//', '->', '-x', '-)', '-\\',
];

interface Arrow { from: string; to: string; token: string; mark?: '+' | '-'; text: string }

const FRAGMENTS: Record<string, FragmentKind> = {
  loop: 'LOOP', alt: 'ALT', opt: 'OPT', par: 'PAR', par_over: 'PAR', critical: 'CRITICAL', break: 'BREAK',
};
/** The word that opens the next operand of each. */
const NEXT_OPERAND: Record<string, FragmentKind> = { else: 'ALT', and: 'PAR', option: 'CRITICAL' };

/** Splits a message; a participant called `my-xray` is tried before the `-x` arrow inside it. */
function readArrow(text: string, known: (name: string) => boolean): Arrow | null {
  const colon = text.indexOf(':');
  const ends = colon < 0 ? text : text.slice(0, colon);
  const found: Arrow[] = [];
  for (let at = 1; at < ends.length; at += 1) {
    const token = ARROWS.find((a) => ends.startsWith(a, at));
    if (!token) continue;
    const from = ends.slice(0, at).replace(/\(\)\s*$/, '').trim();
    const right = /^\s*(?:\(\))?\s*([+-])?\s*(?:\(\))?(.*)$/.exec(ends.slice(at + token.length))!;
    const to = right[2].trim();
    if (!from || !to) continue;
    found.push({ from, to, token, mark: right[1] as '+' | '-' | undefined, text: colon < 0 ? '' : plainText(text.slice(colon + 1)) });
  }
  return found.find((a) => known(a.from) && known(a.to)) ?? found.find((a) => known(a.from)) ?? found[0] ?? null;
}

export function readSequence(source: MermaidSource): MermaidDiagram {
  const model: SemanticModel = { ...emptyModel('mermaid'), lifelines: {}, messages: {}, activations: {}, interactionFragments: {} };
  const skipped: MermaidDiagram['skipped'] = [];
  const skip = (statement: Statement, reason: SkipReason) => skipped.push({ ...statement, reason });

  const order: string[] = []; // lifelines, left to right
  const idByName = new Map<string, string>();
  const participant = (name: string, options: { label?: string; actor?: boolean } = {}): string => {
    const known = idByName.get(name);
    const label = options.label ?? plainText(name);
    if (known) {
      const lifeline = model.lifelines![known];
      if (options.label) lifeline.name = lifeline.alias = label;
      if (options.actor) lifeline.participantKind = 'ACTOR';
      return known;
    }
    const id = crypto.randomUUID();
    idByName.set(name, id);
    order.push(id);
    model.lifelines![id] = {
      id, kind: 'LIFELINE', name: label, alias: label, participantKind: options.actor ? 'ACTOR' : 'ANONYMOUS',
    };
    return id;
  };

  let count = 0;
  let last: IRMessage | undefined;
  /** Calls nobody has answered yet, the oldest first. */
  let unanswered: IRMessage[] = [];
  const toCreate = new Set<string>();
  const toDestroy = new Set<string>();

  /** `before`: the calls without an answer when the block began; each way out answers them anew. */
  type Open = { statement: Statement; fragment?: IRInteractionFragment; before: IRMessage[] };
  const blocks: Open[] = [];
  const openFragments = () => blocks.flatMap((b) => b.fragment ?? []);

  const openOn = (lifelineId: string) => Object.values(model.activations!)
    .filter((a) => a.lifelineId === lifelineId && !a.endMessageId);
  const activate = (lifelineId: string) => {
    if (!last || last.targetLifelineId !== lifelineId) return;
    if (Object.values(model.activations!).some((a) => a.startMessageId === last!.id && a.lifelineId === lifelineId)) return;
    const id = crypto.randomUUID();
    const parent = openOn(lifelineId).at(-1);
    model.activations![id] = {
      id, kind: 'ACTIVATION', name: '', lifelineId, startMessageId: last.id, ...(parent ? { parentActivationId: parent.id } : {}),
    };
  };
  const deactivate = (lifelineId: string) => {
    const bar = openOn(lifelineId).at(-1);
    if (bar && last && bar.startMessageId !== last.id) bar.endMessageId = last.id;
  };

  const message = (statement: Statement, arrow: Arrow) => {
    const from = participant(arrow.from);
    const to = participant(arrow.to);
    const dashed = arrow.token.includes('--');
    const call = unanswered.filter((m) => m.sourceLifelineId === to && m.targetLifelineId === from).at(-1);
    let kind: MessageKind = arrow.token.endsWith(')') ? 'ASYNC' : 'SYNC';
    // A dashed arrow is an answer when there is a call to answer; on its own it
    // is a message nobody waits for.
    if (dashed) kind = call ? 'REPLY' : 'ASYNC';
    if (toCreate.delete(to)) kind = 'CREATE';
    else if (toDestroy.has(to)) { toDestroy.delete(to); kind = 'DESTROY'; }
    else if (toDestroy.delete(from)) skip(statement, 'destroyedSender');
    if (/^<<|x$|[\\/]$/.test(arrow.token)) skip(statement, 'arrowHead');

    count += 1;
    const id = crypto.randomUUID();
    const inside = openFragments();
    applyMessageCreation(model, id, crypto.randomUUID(), {
      name: arrow.text, messageKind: kind, sourceLifelineId: from, targetLifelineId: to, sequenceNumber: count,
      ...(inside.length > 0 ? { fragmentId: inside.at(-1)!.id } : {}),
      ...(kind === 'REPLY' ? { inReplyTo: call!.id } : {}),
    });
    last = model.messages![id];
    if (kind === 'REPLY') {
      unanswered = unanswered.filter((m) => m !== call);
      // Another way out had answered already: the receiver is busy until the last one.
      const bar = Object.values(model.activations!).find((a) => a.startMessageId === call!.id && a.lifelineId === from);
      if (bar?.endMessageId) bar.endMessageId = id;
    }
    if (kind === 'SYNC' || kind === 'ASYNC') unanswered = [...unanswered, last];
    for (const fragment of inside) {
      fragment.operands.at(-1)!.messageIds.push(id);
      for (const end of [from, to]) if (!fragment.coveredLifelineIds.includes(end)) fragment.coveredLifelineIds.push(end);
    }
    if (arrow.mark === '+') activate(to);
    if (arrow.mark === '-') deactivate(from);
  };

  const notes: { text: string; about: string; after: number }[] = [];

  const read = (statement: Statement) => {
    const { text } = statement;
    const word = /^\w+/.exec(text)?.[0].toLowerCase() ?? '';
    const rest = text.slice(word.length).trim();
    const known = (name: string) => idByName.has(name);

    const declared = /^(create\s+)?(participant|actor)\s+(.+)$/i.exec(text);
    if (declared) {
      const named = /^(.+?)\s*(?:@\{(.*)\})?\s*(?:\s+as\s+(.+))?$/i.exec(declared[3])!;
      let alias: string | undefined;
      if (named[2] !== undefined) {
        alias = /["']?alias["']?\s*:\s*"([^"]*)"/.exec(named[2])?.[1];
        if (/["']?type["']?\s*:/.test(named[2])) skip(statement, 'participantType');
      }
      const label = named[3] ?? alias;
      const id = participant(named[1].trim(), { label: label && plainText(label), actor: declared[2].toLowerCase() === 'actor' });
      if (declared[1]) toCreate.add(id);
      return;
    }
    if (word === 'destroy' && known(rest)) { toDestroy.add(idByName.get(rest)!); return; }
    if (word === 'activate' && known(rest)) { activate(idByName.get(rest)!); return; }
    if (word === 'deactivate' && known(rest)) { deactivate(idByName.get(rest)!); return; }
    if (word === 'autonumber') return;

    const note = /^note\s+(?:left of|right of|over)\s+([^:]+):(.*)$/i.exec(text);
    if (note) {
      const about = note[1].split(',').map((name) => model.lifelines![participant(name.trim())].name);
      notes.push({ text: plainText(note[2], '\n'), about: about.join(', '), after: count });
      return;
    }
    if (word === 'end' && !rest) {
      const block = blocks.pop();
      if (!block) skip(statement, 'unreadable');
      else if (block.fragment && block.fragment.coveredLifelineIds.length === 0) {
        delete model.interactionFragments![block.fragment.id];
        for (const outer of openFragments()) {
          for (const operand of outer.operands) operand.fragmentIds = operand.fragmentIds.filter((id) => id !== block.fragment!.id);
        }
        skip(block.statement, 'emptyBlock');
      }
      return;
    }

    const arrow = readArrow(text, known);
    if (arrow && !(word in FRAGMENTS || word in NEXT_OPERAND || word === 'rect' || word === 'box')) {
      message(statement, arrow);
      return;
    }
    if (word in FRAGMENTS) {
      const id = crypto.randomUUID();
      const outer = openFragments().at(-1);
      const kind = FRAGMENTS[word];
      const fragment: IRInteractionFragment = {
        id, kind: 'FRAGMENT', fragmentKind: kind, coveredLifelineIds: [],
        name: `${kind.toLowerCase()}-${Object.keys(model.interactionFragments!).length + 1}`,
        operands: [{ id: crypto.randomUUID(), guard: plainText(rest), messageIds: [], fragmentIds: [] }],
        ...(outer ? { parentFragmentId: outer.id } : {}),
      };
      outer?.operands.at(-1)!.fragmentIds.push(id);
      model.interactionFragments![id] = fragment;
      blocks.push({ statement, fragment, before: unanswered });
      return;
    }
    if (word in NEXT_OPERAND) {
      const block = blocks.at(-1);
      const fragment = block?.fragment;
      if (!fragment || (fragment.fragmentKind !== NEXT_OPERAND[word] && word !== 'option')) { skip(statement, 'unreadable'); return; }
      // A critical region is one operand in UML: with ways out, it is a choice.
      if (word === 'option') fragment.fragmentKind = 'ALT';
      if (fragment.fragmentKind === 'ALT') unanswered = block!.before;
      fragment.operands.push({
        id: crypto.randomUUID(), guard: plainText(rest) || (word === 'else' ? 'else' : ''), messageIds: [], fragmentIds: [],
      });
      return;
    }
    if (word === 'rect' || word === 'box') {
      blocks.push({ statement, before: unanswered });
      skip(statement, word === 'box' ? 'box' : 'background');
      return;
    }
    skip(statement, word === 'link' || word === 'links' || word === 'properties' ? 'interaction' : 'unreadable');
  };
  source.statements.forEach(read);

  return {
    type: 'SEQUENCE_DIAGRAM', title: source.title, model, skipped,
    view: { diagramId: '', edges: [], nodes: [...placeLifelines(model, order), ...placeNotes(model, order, notes)] },
  };
}

const MIN_GAP = 200;
const CHAR_W = 7;

/** Centre of each lifeline, far enough apart for what is written between them. */
function centres(model: SemanticModel, order: string[]): number[] {
  const column = new Map(order.map((id, i) => [id, i]));
  const at: number[] = [];
  order.forEach((_, i) => {
    let x = i === 0 ? LIFELINE_HEAD_W / 2 : at[i - 1] + MIN_GAP;
    for (const m of Object.values(model.messages ?? {})) {
      const ends = [column.get(m.sourceLifelineId)!, column.get(m.targetLifelineId)!].sort((a, b) => a - b);
      const self = ends[0] === ends[1];
      if (self ? ends[0] !== i - 1 : ends[1] !== i) continue;
      x = Math.max(x, at[ends[0]] + m.name.length * CHAR_W + (self ? 110 : 60));
    }
    at.push(x);
  });
  return at;
}

function placeLifelines(model: SemanticModel, order: string[]): ViewNode[] {
  const at = centres(model, order);
  return order.map((id, i) => ({ id: crypto.randomUUID(), elementId: id, x: at[i] - LIFELINE_HEAD_W / 2, y: 0 }));
}

/** Notes go in a column of their own, level with the moment they talk about. */
function placeNotes(model: SemanticModel, order: string[], notes: { text: string; about: string; after: number }[]): ViewNode[] {
  if (notes.length === 0) return [];
  const slots = computeSlotLayout(model);
  const selfCalls = Object.values(model.messages ?? {}).filter((m) => m.sourceLifelineId === order.at(-1) && m.targetLifelineId === order.at(-1));
  const x = (centres(model, order).at(-1) ?? 0) + LIFELINE_HEAD_W / 2 + 40 +
    Math.max(0, ...selfCalls.map((m) => m.name.length * CHAR_W));
  let free = 0;
  return notes.map((note) => {
    const { height } = getNoteShapeSize({ content: note.text, title: note.about } as NoteViewModel);
    const y = Math.max(free, stateInvariantSlotY(note.after, slots) - 20);
    free = y + height + 16;
    return { id: crypto.randomUUID(), elementId: '', x, y, content: note.text, noteTitle: note.about };
  });
}
