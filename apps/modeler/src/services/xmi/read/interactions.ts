/**
 * The interactions of a file. UML gives what happens as a list of occurrences,
 * two for each message; here a message has a number, and everything else is
 * placed by the message it comes after. Going through the list once, in order,
 * gives both.
 */
import {
  FRAGMENT_KINDS, type FragmentKind, type IRInteractionFragment, type IRMessage, type MessageKind,
} from '../../../core/domain/vfs/vfs.types';
import { lifelineSubject } from '../../../core/domain/vfs/lifelineSubjects';
import { named, type Reading } from './reading';

const SORTS: Record<string, MessageKind> = {
  synchCall: 'SYNC', asynchCall: 'ASYNC', asynchSignal: 'ASYNC', reply: 'REPLY', createMessage: 'CREATE', deleteMessage: 'DESTROY',
};
const EXECUTIONS = new Set(['BehaviorExecutionSpecification', 'ActionExecutionSpecification', 'ExecutionSpecification']);

/** The id of the interaction an exported diagram becomes, without what the exporter puts before it. */
export const interactionKey = (id: string): string => id.replace(/^(xmi:)?interaction_/, '');

interface MessageEnd { messageId: string; end: 'SEND' | 'RECEIVE' }

function readInteraction(reading: Reading, el: Element): void {
  const { file, model } = reading;
  const lifelineEls = file.children(el, 'lifeline');
  file.take(el);
  if (lifelineEls.length === 0) return;

  // ── Who takes part ─────────────────────────────────────────────────────────
  for (const lifelineEl of lifelineEls) {
    const base = named(reading, lifelineEl);
    const part = file.take(file.get(file.ref(lifelineEl, 'represents')));
    const typeId = part && file.ref(part, 'type');
    const subject = lifelineSubject(model, typeId);
    const decomposition = file.take(file.get(file.ref(lifelineEl, 'decomposedAs')));
    const inside = decomposition && file.ref(decomposition, 'refersTo');
    const shown = base.name || part?.getAttribute('name') || '';
    (model.lifelines ??= {})[base.id] = {
      ...base, kind: 'LIFELINE', name: subject?.name ?? shown,
      participantKind: subject?.participantKind ?? 'ANONYMOUS',
      ...(subject ? { represents: typeId } : {}),
      ...(shown && shown !== subject?.name ? { alias: shown } : {}),
      ...(inside ? { decomposedAs: interactionKey(inside) } : {}),
      ...(decomposition?.getAttribute('name') ? { decomposedName: decomposition.getAttribute('name')! } : {}),
    };
  }
  const isLifeline = (id: string | undefined): id is string => !!id && !!model.lifelines?.[id];
  const covered = (of: Element) => file.refs(of, 'covered').filter(isLifeline);

  // ── Which end of which message each occurrence is ──────────────────────────
  const messageEls = file.children(el, 'message');
  const endOf = new Map<string, MessageEnd>();
  for (const m of messageEls) {
    const [send, receive] = [file.ref(m, 'sendEvent'), file.ref(m, 'receiveEvent')];
    if (send) endOf.set(send, { messageId: file.idOf(m), end: 'SEND' });
    if (receive) endOf.set(receive, { messageId: file.idOf(m), end: 'RECEIVE' });
  }

  // ── Once through what happens ──────────────────────────────────────────────
  const numbers = new Map<string, number>();
  const number = (messageId: string) => {
    if (!numbers.has(messageId)) numbers.set(messageId, numbers.size + 1);
    return numbers.get(messageId)!;
  };
  const operandsOf = new Map<string, { fragment: IRInteractionFragment; operand: number }[]>();
  const occurrences: { id: string; lifelineId: string; messageId: string }[] = [];
  const executions: { el: Element; lifelineId: string; before: number }[] = [];
  const coregions: { id: string; lifelineId: string; ends: string[]; after: number }[] = [];
  const open: { fragment: IRInteractionFragment; operand: number }[] = [];
  const fragments: IRInteractionFragment[] = [];

  /** The brackets of a coregion are a `par` on one lifeline that holds single ends. */
  const isCoregion = (fragment: Element): boolean => {
    const held = file.children(fragment, 'operand').map((operand) => file.children(operand, 'fragment'));
    if (fragment.getAttribute('interactionOperator') !== 'par' || covered(fragment).length !== 1 || held.some((h) => h.length > 1)) return false;
    const ends = held.flat().map((h) => endOf.get(file.idOf(h))?.messageId);
    return ends.every(Boolean) && new Set(ends).size === ends.length;
  };

  const read = (what: Element): void => {
    const type = file.typeOf(what);
    const id = file.idOf(what);
    const end = endOf.get(id);
    if (end) {
      if (!numbers.has(end.messageId)) operandsOf.set(end.messageId, [...open]);
      number(end.messageId);
      const lifelineId = covered(what)[0];
      if (lifelineId) occurrences.push({ id, lifelineId, messageId: end.messageId });
      return;
    }
    if (EXECUTIONS.has(type)) {
      const lifelineId = covered(what)[0];
      if (lifelineId) executions.push({ el: what, lifelineId, before: occurrences.length });
      return;
    }
    const at = { afterSequenceNumber: numbers.size };
    if (type === 'StateInvariant') {
      const [invariant] = file.children(what, 'invariant');
      const lifelineId = covered(what)[0];
      if (!lifelineId) return;
      (model.stateInvariants ??= {})[id] = {
        ...named(reading, what), kind: 'STATE_INVARIANT', lifelineId, ...at,
        constraint: file.text(invariant && (file.children(invariant, 'specification')[0] ?? invariant)),
      };
    } else if (type === 'InteractionUse') {
      const use = named(reading, what);
      const target = file.ref(what, 'refersTo');
      const name = use.name || file.get(target)?.getAttribute('name') || '';
      (model.interactionUses ??= {})[id] = {
        ...use, kind: 'INTERACTION_USE', coveredLifelineIds: covered(what), ...at, referencedName: name,
        ...(target ? { referencedDiagramId: interactionKey(target) } : {}),
      };
    } else if (type === 'Continuation') {
      (model.continuations ??= {})[id] = { ...named(reading, what), kind: 'CONTINUATION', coveredLifelineIds: covered(what), ...at };
    } else if (type === 'CombinedFragment' || type === 'ConsiderIgnoreFragment') {
      readFragment(what, id);
    }
  };

  const readFragment = (what: Element, id: string): void => {
    const operands = file.children(what, 'operand').map((operand) => file.take(operand));
    if (isCoregion(what)) {
      file.take(what);
      const after = numbers.size;
      const ends = operands.flatMap((operand) => file.children(operand, 'fragment'));
      ends.forEach(read);
      coregions.push({ id, lifelineId: covered(what)[0], ends: ends.map((e) => endOf.get(file.idOf(e))!.messageId), after });
      return;
    }
    // The operator that is not said is the default one.
    const operator = (what.getAttribute('interactionOperator') ?? 'seq').toUpperCase() as FragmentKind;
    if (!FRAGMENT_KINDS.includes(operator)) return;
    const set = file.children(what, 'ownedComment').map((c) => /^\{([\s\S]*)\}$/.exec(file.text(c))?.[1]).find((s) => s !== undefined);
    const messageSet = set?.split(',').map((s) => s.trim()).filter(Boolean)
      ?? file.refs(what, 'message').flatMap((m) => file.get(m)?.getAttribute('name') ?? []);
    const outer = open.at(-1);
    const fragment: IRInteractionFragment = {
      ...named(reading, what), kind: 'FRAGMENT', fragmentKind: operator, coveredLifelineIds: covered(what),
      operands: operands.map((operand) => {
        const [guard] = file.children(operand, 'guard');
        return { id: file.idOf(operand), guard: file.text(guard && (file.children(guard, 'specification')[0] ?? guard)), messageIds: [], fragmentIds: [] };
      }),
      ...(outer ? { parentFragmentId: outer.fragment.id } : {}), ...(messageSet.length > 0 ? { messageSet } : {}),
    };
    fragment.name ||= `${operator.toLowerCase()}-${fragments.length + 1}`;
    outer?.fragment.operands[outer.operand].fragmentIds.push(id);
    fragments.push(fragment);
    for (const gate of file.children(what, 'cfragmentGate')) {
      const base = named(reading, gate);
      (model.gates ??= {})[base.id] = { ...base, kind: 'GATE', ownerFragmentId: id, side: 'LEFT', afterSequenceNumber: numbers.size };
    }
    operands.forEach((operand, i) => {
      open.push({ fragment, operand: i });
      file.children(operand, 'fragment').forEach(read);
      open.pop();
    });
  };
  file.children(el, 'fragment').forEach(read);

  // ── Messages, with the lifelines their ends are on ─────────────────────────
  const lifelineAt = (event: string | undefined) => occurrences.find((o) => o.id === event)?.lifelineId ?? '';
  const unanswered: IRMessage[] = [];
  const messages = [...messageEls].map((m) => ({ m, sequenceNumber: number(file.idOf(m)) })).sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  /** Those that do not say whom they cover: it is whoever takes part in them. */
  const silent = new Set(fragments.filter((f) => f.coveredLifelineIds.length === 0));
  for (const { m, sequenceNumber } of messages) {
    const [send, receive] = [file.ref(m, 'sendEvent'), file.ref(m, 'receiveEvent')];
    const [sourceLifelineId, targetLifelineId] = [lifelineAt(send), lifelineAt(receive)];
    const [sourceGateId, targetGateId] = [send, receive].map((id) => (id && model.gates?.[id] ? id : undefined));
    // With no end on any lifeline there is nowhere to draw it.
    if (!sourceLifelineId && !targetLifelineId) continue;
    const base = named(reading, m);
    const guarded = /^\[(.*?)\]\s*([\s\S]*)$/.exec(base.name);
    const signature = file.ref(m, 'signature');
    const said = file.children(m, 'argument').map((a) => file.text(a)).join(', ');
    const messageKind = SORTS[m.getAttribute('messageSort') ?? 'synchCall'] ?? 'SYNC';
    const calls = messageKind === 'REPLY' && unanswered.filter((c) => c.sourceLifelineId === targetLifelineId && c.targetLifelineId === sourceLifelineId);
    const call = calls && calls.at(-1);
    const inside = operandsOf.get(base.id) ?? [];
    const message: IRMessage = {
      ...base, name: guarded ? guarded[2] : base.name, kind: 'MESSAGE', messageKind, sourceLifelineId, targetLifelineId, sequenceNumber,
      ...(guarded ? { guard: guarded[1] } : {}), ...(said ? { arguments: said } : {}),
      ...(signature && model.operations[signature] ? { operationId: signature } : {}),
      ...(sourceGateId ? { sourceGateId } : !sourceLifelineId ? { isFound: true } : {}),
      ...(targetGateId ? { targetGateId } : !targetLifelineId ? { isLost: true } : {}),
      ...(inside.length > 0 ? { fragmentId: inside.at(-1)!.fragment.id } : {}), ...(call ? { inReplyTo: call.id } : {}),
    };
    (model.messages ??= {})[message.id] = message;
    if (messageKind === 'SYNC') unanswered.push(message);
    // A block holds what the blocks inside it hold.
    for (const { fragment, operand } of inside) {
      fragment.operands[operand].messageIds.push(message.id);
      for (const id of [sourceLifelineId, targetLifelineId]) {
        if (id && silent.has(fragment) && !fragment.coveredLifelineIds.includes(id)) fragment.coveredLifelineIds.push(id);
      }
    }
  }
  // One that covers nobody cannot be drawn.
  for (const fragment of fragments) if (fragment.coveredLifelineIds.length > 0) (model.interactionFragments ??= {})[fragment.id] = fragment;

  // ── Executions, from the message that starts them to the one that ends them ─
  const sequence = (messageId: string | undefined) => (messageId ? numbers.get(messageId) ?? 0 : 0);
  for (const { el: bar, lifelineId, before } of executions) {
    /** An execution can start at an occurrence of its own: the message is the one just before. */
    const messageOf = (event: string | undefined, limit: number) => endOf.get(event ?? '')?.messageId
      ?? occurrences.slice(0, limit).filter((o) => o.lifelineId === lifelineId).at(-1)?.messageId;
    const startMessageId = messageOf(file.ref(bar, 'start'), before);
    if (!startMessageId || !model.messages?.[startMessageId]) continue;
    const finish = file.ref(bar, 'finish');
    const endMessageId = endOf.get(finish ?? '')?.messageId;
    const base = named(reading, bar);
    (model.activations ??= {})[base.id] = {
      ...base, kind: 'ACTIVATION', name: '', lifelineId, startMessageId,
      ...(endMessageId && endMessageId !== startMessageId ? { endMessageId } : {}),
    };
  }
  const bars = Object.values(model.activations ?? {}).filter((a) => executions.some(({ el: bar }) => file.idOf(bar) === a.id));
  for (const bar of bars) {
    const start = sequence(bar.startMessageId);
    const around = bars.filter((o) => o !== bar && o.lifelineId === bar.lifelineId && sequence(o.startMessageId) < start
      && (!o.endMessageId || sequence(o.endMessageId) > start)).sort((a, b) => sequence(b.startMessageId) - sequence(a.startMessageId))[0];
    if (around) bar.parentActivationId = around.id;
  }

  for (const { id, lifelineId, ends, after } of coregions) {
    const held = ends.map(sequence);
    (model.coregions ??= {})[id] = {
      id, name: '', kind: 'COREGION', lifelineId,
      fromSequence: held.length > 0 ? Math.min(...held) : after + 1, toSequence: held.length > 0 ? Math.max(...held) : after + 1,
    };
  }

  // ── Orders and times between ends ──────────────────────────────────────────
  const known = (event: string | undefined) => {
    const end = endOf.get(event ?? '');
    return end && model.messages?.[end.messageId] ? end : undefined;
  };
  for (const order of file.within(el).filter((e) => e.localName === 'generalOrdering')) {
    const [before, after] = [known(file.ref(order, 'before')), known(file.ref(order, 'after'))];
    if (!before || !after) continue;
    const base = named(reading, order);
    (model.generalOrderings ??= {})[base.id] = {
      ...base, kind: 'GENERAL_ORDERING', beforeMessageId: before.messageId, beforeEnd: before.end, afterMessageId: after.messageId, afterEnd: after.end,
    };
  }
  for (const rule of file.children(el, 'ownedRule')) {
    const type = file.typeOf(rule);
    if (type !== 'TimeConstraint' && type !== 'DurationConstraint') continue;
    const [from, to] = file.refs(rule, 'constrainedElement').map(known);
    if (!from || (type === 'DurationConstraint' && !to)) continue;
    const [spec] = file.children(rule, 'specification');
    const limits = spec ? ['min', 'max'].map((side) => file.text(file.get(file.ref(spec, side)))).filter(Boolean) : [];
    const base = named(reading, rule);
    (model.timeConstraints ??= {})[base.id] = {
      ...base, name: '', kind: 'TIME_CONSTRAINT', constraintKind: type === 'TimeConstraint' ? 'TIME' : 'DURATION',
      fromMessageId: from.messageId, fromEnd: from.end, ...(to ? { toMessageId: to.messageId, toEnd: to.end } : {}),
      expression: base.name || [...new Set(limits)].join('..') || file.text(spec),
    };
  }
}

export function readInteractions(reading: Reading): void {
  const { file } = reading;
  file.roots.flatMap((root) => file.within(root)).filter((el) => file.typeOf(el) === 'Interaction').forEach((el) => readInteraction(reading, el));
}
