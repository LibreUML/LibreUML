/**
 * Sequence diagram to XMI 2.1 / UML 2.5 (§17): one interaction.
 *
 *  - A lifeline represents a part of the interaction, typed by the class,
 *    interface or actor it stands for (or that of the object it stands for).
 *  - A message has an occurrence at each end that is on a lifeline; one end
 *    alone is what makes it found or lost.
 *  - What happens is a list of fragments in order. A block holds, in each
 *    operand, the occurrences and blocks that are inside it.
 *  - An activation is an execution between two occurrences; a coregion is a
 *    `par` of one lifeline, which is what its brackets abbreviate.
 *  - A guard on one message has no place in UML: it goes in the name, as drawn.
 *  - An interaction drawn in another diagram travels as an empty one, by name.
 */
import type {
  DiagramView, IRInteractionFragment, IRLifeline, IRMessage, IRTimeConstraint, MessageKind, SemanticModel,
} from '../core/domain/vfs/vfs.types';
import { fragmentParents, messagesOf } from '../core/domain/vfs/fragmentNesting';
import { lifelineSubject } from '../core/domain/vfs/lifelineSubjects';
import { ownerOfOperation, referencedElements } from './xmi/referencedElements';
import { comment, notesXmi, opaque, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

const MESSAGE_SORT: Record<MessageKind, string> = {
  SYNC: 'synchCall',
  ASYNC: 'asynchCall',
  REPLY: 'reply',
  CREATE: 'createMessage',
  DESTROY: 'deleteMessage',
};

/** Something of the interaction, at its place in time. */
interface Moment {
  at: number;
  xmi: XmiElement;
  /** The lifeline of a message end, for the coregion that may cover it. */
  lifelineId?: string;
}

/** `f(a, b), c` as its arguments. */
function splitArguments(text: string | undefined): string[] {
  const parts = [''];
  let depth = 0;
  for (const char of text ?? '') {
    if (char === ',' && depth === 0) { parts.push(''); continue; }
    if ('([{<'.includes(char)) depth += 1;
    if (')]}>'.includes(char)) depth -= 1;
    parts[parts.length - 1] += char;
  }
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** The operand each thing that happens is in: the innermost one that holds its message. */
function operandIndex(fragments: IRInteractionFragment[]) {
  const parentOf = fragmentParents(fragments);
  const depth = (id: string): number => {
    const seen = new Set<string>();
    for (let at = parentOf.get(id); at && !seen.has(at); at = parentOf.get(at)) seen.add(at);
    return seen.size;
  };
  const ofMessage = new Map<string, string>();
  for (const f of [...fragments].sort((a, b) => depth(a.id) - depth(b.id))) {
    for (const op of f.operands) for (const id of op.messageIds) ofMessage.set(id, op.id);
  }
  const ofFragment = new Map<string, string>();
  for (const f of fragments) {
    const operands = fragments.find((p) => p.id === parentOf.get(f.id))?.operands;
    if (!operands) continue;
    const own = new Set(messagesOf(f));
    const holder = operands.find((op) => op.fragmentIds.includes(f.id)) ?? operands.find((op) => op.messageIds.some((id) => own.has(id)));
    ofFragment.set(f.id, (holder ?? operands[0]).id);
  }
  return { ofMessage, ofFragment };
}

export function buildSequenceDiagramXmi(model: SemanticModel, diagramView: DiagramView | null, diagramName: string): string {
  const drawn = diagramView ? new Set(diagramView.nodes.map((vn) => vn.elementId)) : null;
  const xOf = new Map((diagramView?.nodes ?? []).map((vn) => [vn.elementId, vn.x]));
  const lifelines = Object.values(model.lifelines ?? {})
    .filter((ll) => !drawn || drawn.has(ll.id))
    .sort((a, b) => (xOf.get(a.id) ?? 0) - (xOf.get(b.id) ?? 0));
  const shown = new Set(lifelines.map((ll) => ll.id));
  const all = <T>(of: Record<string, T> | undefined) => Object.values(of ?? {});
  const covering = <T extends { coveredLifelineIds: string[] }>(of: Record<string, T> | undefined) =>
    all(of).filter((e) => e.coveredLifelineIds.some((id) => shown.has(id)));
  const covered = (ids: string[]) => ids.filter((id) => shown.has(id));

  // Every end that is on a lifeline needs it to be here.
  const messages = all(model.messages)
    .filter((m) => (m.isFound || m.sourceGateId || shown.has(m.sourceLifelineId)) && (m.isLost || m.targetGateId || shown.has(m.targetLifelineId)))
    .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const messageById = new Map(messages.map((m) => [m.id, m]));
  const fragments = covering(model.interactionFragments);
  const { ofMessage, ofFragment } = operandIndex(fragments);

  /** What happens at the top of the interaction (''), and in each operand. */
  const moments = new Map<string, Moment[]>();
  const put = (operandId: string | undefined, moment: Moment) => {
    const list = moments.get(operandId ?? '') ?? [];
    list.push(moment);
    moments.set(operandId ?? '', list);
  };
  /** Things placed by the message they come after: with it, unless it ends its block. */
  const operandAfter = (sequence: number): string | undefined => {
    const before = messages.filter((m) => m.sequenceNumber <= sequence).pop();
    const operand = before && ofMessage.get(before.id);
    return operand && messages.some((m) => m.sequenceNumber > sequence && ofMessage.get(m.id) === operand) ? operand : undefined;
  };

  // ── Message ends ───────────────────────────────────────────────────────────
  const ends = new Map<string, { send?: string; receive?: string }>();
  for (const m of messages) {
    const occurrence = (side: 'send' | 'recv', lifelineId: string) => {
      const type = side === 'recv' && m.messageKind === 'DESTROY' ? 'DestructionOccurrenceSpecification' : 'MessageOccurrenceSpecification';
      const id = `${m.id}_${side}`;
      put(ofMessage.get(m.id), {
        at: m.sequenceNumber + (side === 'send' ? 0 : 0.1), lifelineId,
        xmi: uml('fragment', type, id, { covered: [lifelineId], message: [m.id] }),
      });
      return id;
    };
    const end = (missing: boolean | undefined, gateId: string | undefined, lifelineId: string, side: 'send' | 'recv') => {
      if (missing) return undefined;
      return gateId && model.gates?.[gateId] ? gateId : shown.has(lifelineId) ? occurrence(side, lifelineId) : undefined;
    };
    ends.set(m.id, {
      send: end(m.isFound, m.sourceGateId, m.sourceLifelineId, 'send'),
      receive: end(m.isLost, m.targetGateId, m.targetLifelineId, 'recv'),
    });
  }
  const endOf = (messageId: string | undefined, end: 'SEND' | 'RECEIVE' | undefined) =>
    ends.get(messageId ?? '')?.[end === 'SEND' ? 'send' : 'receive'];

  // ── Activations, between what opened them and what closed them ─────────────
  for (const a of all(model.activations).filter((act) => shown.has(act.lifelineId))) {
    const on = (m: IRMessage | undefined, first: 'send' | 'receive') => {
      const own = m && {
        send: m.sourceLifelineId === a.lifelineId ? ends.get(m.id)?.send : undefined,
        receive: m.targetLifelineId === a.lifelineId ? ends.get(m.id)?.receive : undefined,
      };
      return own?.[first] ?? own?.send ?? own?.receive;
    };
    const opening = messageById.get(a.startMessageId);
    const start = on(opening, 'receive');
    if (!opening || !start) continue;
    put(ofMessage.get(opening.id), {
      at: opening.sequenceNumber + 0.2,
      xmi: uml('fragment', 'BehaviorExecutionSpecification', a.id, {
        covered: [a.lifelineId], start: [start], finish: [on(messageById.get(a.endMessageId ?? ''), 'send') ?? start],
      }),
    });
  }

  // ── Marks on the lifelines ─────────────────────────────────────────────────
  for (const si of all(model.stateInvariants).filter((s) => shown.has(s.lifelineId))) {
    put(operandAfter(si.afterSequenceNumber), {
      at: si.afterSequenceNumber + 0.5,
      xmi: uml('fragment', 'StateInvariant', si.id, { covered: [si.lifelineId] }, [
        uml('invariant', 'Constraint', `${si.id}_inv`, {}, [opaque('specification', `${si.id}_spec`, si.constraint || '')]),
      ]),
    });
  }
  /** Interactions of other diagrams, by the id of the diagram. */
  const elsewhere = new Map<string, string>();
  const interactionOf = (diagramId: string | undefined, ownId: string, name: string) => {
    const id = `interaction_${diagramId || ownId}`;
    if (!elsewhere.has(id)) elsewhere.set(id, name);
    return id;
  };
  for (const use of covering(model.interactionUses)) {
    const name = use.referencedName || use.name || 'ref';
    put(operandAfter(use.afterSequenceNumber), {
      at: use.afterSequenceNumber + 0.5,
      xmi: uml('fragment', 'InteractionUse', use.id, {
        name, covered: covered(use.coveredLifelineIds), refersTo: [interactionOf(use.referencedDiagramId, use.id, name)],
      }),
    });
  }
  for (const c of covering(model.continuations)) {
    const last = messages.filter((m) => m.sequenceNumber <= c.afterSequenceNumber).pop();
    put(last && ofMessage.get(last.id), {
      at: c.afterSequenceNumber + 0.5,
      xmi: uml('fragment', 'Continuation', c.id, { name: c.name || 'continuation', covered: covered(c.coveredLifelineIds) }),
    });
  }
  for (const ll of lifelines.filter((l) => l.decomposedAs)) {
    const name = ll.decomposedName || ll.alias || ll.name || 'decomposition';
    put(undefined, {
      at: -1,
      xmi: uml('fragment', 'PartDecomposition', `decomp_${ll.id}`, {
        name, covered: [ll.id], refersTo: [interactionOf(ll.decomposedAs, ll.id, name)],
      }),
    });
  }

  // ── Coregions take the ends they cover, one to each operand ────────────────
  for (const co of all(model.coregions).filter((c) => shown.has(c.lifelineId))) {
    const inside = (m: Moment) => m.lifelineId === co.lifelineId && Math.floor(m.at) >= co.fromSequence && Math.floor(m.at) <= co.toSequence;
    const [operandId, list] = [...moments].find(([, l]) => l.some(inside)) ?? ['', []];
    const held = list.filter(inside);
    if (held.length > 0) moments.set(operandId, list.filter((m) => !held.includes(m)));
    put(operandId, {
      at: held[0]?.at ?? co.fromSequence,
      xmi: uml('fragment', 'CombinedFragment', co.id, { interactionOperator: 'par', covered: [co.lifelineId] },
        (held.length ? held : [undefined]).map((m, i) => uml('operand', 'InteractionOperand', `${co.id}_op${i}`, { covered: [co.lifelineId] }, [m?.xmi]))),
    });
  }

  // ── Blocks, from the innermost out ─────────────────────────────────────────
  const inOrder = (operandId: string) => (moments.get(operandId) ?? []).sort((a, b) => a.at - b.at).map((m) => m.xmi);
  const pending = new Set(fragments);
  while (pending.size > 0) {
    const holdsNoOther = (f: IRInteractionFragment) =>
      ![...pending].some((o) => o !== f && f.operands.some((op) => op.id === ofFragment.get(o.id)));
    const f = [...pending].find(holdsNoOther) ?? [...pending][0];
    pending.delete(f);
    const set = f.fragmentKind === 'IGNORE' || f.fragmentKind === 'CONSIDER' ? f.messageSet ?? [] : [];
    const own = new Set(messagesOf(f));
    const first = messages.find((m) => own.has(m.id))?.sequenceNumber;
    put(ofFragment.get(f.id), {
      at: first === undefined ? Infinity : first - 0.1,
      xmi: uml('fragment', set.length ? 'ConsiderIgnoreFragment' : 'CombinedFragment', f.id, {
        interactionOperator: f.fragmentKind.toLowerCase(), covered: covered(f.coveredLifelineIds),
        message: set.length ? messages.filter((m) => set.includes(m.name)).map((m) => m.id) : undefined,
      }, [
        // The set by name too: a message that is not drawn has nothing to point at.
        set.length > 0 && comment(`${f.id}_set`, `{${set.join(', ')}}`),
        ...all(model.gates).filter((g) => g.ownerFragmentId === f.id).map((g) => uml('cfragmentGate', 'Gate', g.id, { name: g.name })),
        ...f.operands.map((op) => uml('operand', 'InteractionOperand', op.id, { covered: covered(f.coveredLifelineIds) }, [
          ...inOrder(op.id),
          !!op.guard?.trim() && uml('guard', 'InteractionConstraint', `${op.id}_g`, {}, [opaque('specification', `${op.id}_spec`, op.guard.trim())]),
        ])),
      ]),
    });
  }

  // ── Timing: an interval between two values, which live beside the interaction ─
  const values: XmiElement[] = [];
  const timing = (tc: IRTimeConstraint): XmiElement | undefined => {
    const isDuration = tc.constraintKind === 'DURATION';
    const anchors = [endOf(tc.fromMessageId, tc.fromEnd), isDuration ? endOf(tc.toMessageId, tc.toEnd ?? 'RECEIVE') : undefined];
    if (!anchors[0] || (isDuration && !anchors[1])) return undefined;
    const [min, max = min] = (tc.expression || '').split('..').map((s) => s.trim());
    const ids = [`${tc.id}_min`, ...(max === min ? [] : [`${tc.id}_max`])];
    ids.forEach((id, i) => values.push(packaged(isDuration ? 'Duration' : 'TimeExpression', id, {}, [opaque('expr', `${id}_expr`, i ? max : min)])));
    return uml('ownedRule', isDuration ? 'DurationConstraint' : 'TimeConstraint', tc.id, { name: tc.expression, constrainedElement: anchors }, [
      uml('specification', isDuration ? 'DurationInterval' : 'TimeInterval', `${tc.id}_spec`, { min: [ids[0]], max: [ids[1] ?? ids[0]] }),
    ]);
  };

  // ── Who takes part ─────────────────────────────────────────────────────────
  /** The operation a message calls, when a class or interface still declares it. */
  const ownerOfCall = (m: IRMessage) => (m.operationId && model.operations[m.operationId] ? ownerOfOperation(model, m.operationId) : undefined);
  const partType = (ll: IRLifeline): string | undefined => {
    const subject = lifelineSubject(model, ll.represents);
    return subject?.participantKind === 'ACTOR' ? ll.represents : subject?.classifier?.id;
  };
  const nameOf = (ll: IRLifeline) => ll.alias || ll.name || 'lifeline';
  const messageXmi = (m: IRMessage) => uml('message', 'Message', m.id, {
    name: [m.guard?.trim() && `[${m.guard.trim()}]`, m.name].filter(Boolean).join(' '),
    messageSort: MESSAGE_SORT[m.messageKind], sendEvent: [ends.get(m.id)?.send], receiveEvent: [ends.get(m.id)?.receive],
    signature: [ownerOfCall(m) && m.operationId],
  }, splitArguments(m.arguments).map((text, i) => opaque('argument', `${m.id}_arg${i}`, text)));

  const referenced = referencedElements(model, [...lifelines.map(partType), ...messages.map(ownerOfCall)]);
  const interaction = packaged('Interaction', `interaction_${model.id}`, { name: diagramName }, [
    ...all(model.timeConstraints).map(timing),
    ...lifelines.filter(partType).map((ll) => uml('ownedAttribute', 'Property', `part_${ll.id}`, { name: nameOf(ll), type: [partType(ll)] })),
    ...lifelines.map((ll) => uml('lifeline', 'Lifeline', ll.id, {
      name: nameOf(ll), represents: [partType(ll) && `part_${ll.id}`], decomposedAs: [ll.decomposedAs && `decomp_${ll.id}`],
    })),
    ...inOrder(''),
    ...all(model.generalOrderings).map((go) => {
      const [before, after] = [endOf(go.beforeMessageId, go.beforeEnd), endOf(go.afterMessageId, go.afterEnd)];
      return !!before && !!after && uml('generalOrdering', 'GeneralOrdering', go.id, { before: [before], after: [after] });
    }),
    ...messages.map(messageXmi),
  ]);
  return xmiDocument('SEQUENCE_DIAGRAM', model.id, diagramName, [
    ...referenced.types, ...referenced.elements, ...values, interaction,
    ...[...elsewhere].map(([id, name]) => packaged('Interaction', id, { name })),
    ...notesXmi(diagramView),
  ]);
}
