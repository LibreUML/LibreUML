/**
 * What a sequence model keeps true by itself: which executions a message opens
 * or closes, and what has to go when something it depends on is deleted.
 */
import type { IRActivation, IRMessage, SemanticModel } from '../../core/domain/vfs/vfs.types';

/**
 * For a new SYNC execution on `lifelineId` at `sequenceNumber`, the innermost
 * still-open activation already on that lifeline, so the new bar nests inside it
 * (self-calls, re-entrant incoming calls) instead of overlapping it.
 */
function findParentActivationForNesting(
  model: SemanticModel,
  lifelineId: string,
  sequenceNumber: number,
  isSelfMessage: boolean,
): string | undefined {
  if (!model.activations || !model.messages) return undefined;
  let bestId: string | undefined;
  let bestSeq = -Infinity;
  for (const act of Object.values(model.activations)) {
    if (act.lifelineId !== lifelineId || act.endMessageId) continue;
    const startMsg = model.messages[act.startMessageId];
    if (!startMsg) continue;
    // For an *incoming* SYNC, a self-call is an atomic call+return that has
    // already returned, so the incoming call must not nest into it (otherwise its
    // short bar would re-extend to enclose the new message). But a *self-message*
    // is a new frame pushed on the call stack while the current execution is still
    // open, so it DOES nest into whatever is innermost — including an open
    // self-call — giving each self-message a deeper offset (true call-stack depth).
    const candidateIsSelfCall = startMsg.sourceLifelineId === startMsg.targetLifelineId;
    if (candidateIsSelfCall && !isSelfMessage) continue;
    const startSeq = startMsg.sequenceNumber;
    if (startSeq >= sequenceNumber) continue;
    if (startSeq > bestSeq) {
      bestSeq = startSeq;
      bestId = act.id;
    }
  }
  return bestId;
}

function activationStartSeq(model: SemanticModel, act: IRActivation): number {
  return model.messages?.[act.startMessageId]?.sequenceNumber ?? -Infinity;
}

/**
 * Closes the activation a REPLY returns from and unwinds the call stack: every
 * still-open execution that started later on the same lifeline closes at the
 * same point (a nested execution cannot outlive its caller), as in EA/StarUML.
 *
 * Prefers the call named by `inReplyTo`; falls back to the innermost open
 * activation on the returning (source) lifeline when it is missing or stale.
 */
function closeActivationsForReply(
  model: SemanticModel,
  replyId: string,
  reply: Omit<IRMessage, 'id' | 'kind'>,
): void {
  const acts = model.activations;
  if (!acts) return;

  let target =
    reply.inReplyTo !== undefined
      ? Object.values(acts).find((a) => a.startMessageId === reply.inReplyTo && !a.endMessageId)
      : undefined;

  if (!target) {
    // A reply returns control to its TARGET lifeline (the caller). The execution
    // it closes is therefore the open call on the SOURCE lifeline that was opened
    // by a SYNC coming FROM that caller — not merely the innermost open bar. Using
    // the innermost would close a nested self-call and leave the principal call
    // open, so the next message would wrongly nest into it instead of starting a
    // fresh principal execution. Pick the most recent such match; fall back to
    // the innermost open bar only when none matches.
    const openOnSource = Object.values(acts).filter(
      (a) => a.lifelineId === reply.sourceLifelineId && !a.endMessageId,
    );
    const byStartDesc = (x: IRActivation, y: IRActivation) =>
      activationStartSeq(model, y) - activationStartSeq(model, x);
    const returnsToCaller = openOnSource
      .filter((a) => model.messages?.[a.startMessageId]?.sourceLifelineId === reply.targetLifelineId)
      .sort(byStartDesc);
    target = returnsToCaller[0] ?? [...openOnSource].sort(byStartDesc)[0];
  }
  if (!target) return;

  const { lifelineId } = target;
  const fromSeq = activationStartSeq(model, target);
  for (const a of Object.values(acts)) {
    if (a.endMessageId || a.lifelineId !== lifelineId) continue;
    if (activationStartSeq(model, a) >= fromSeq) a.endMessageId = replyId;
  }
}

/**
 * Adds a message and whatever execution it opens or closes. The caller stamps
 * the model and makes room for the message's sequence number.
 */
export function applyMessageCreation(
  model: SemanticModel,
  id: string,
  activationId: string,
  data: Omit<IRMessage, 'id' | 'kind'>,
): void {
  model.messages = model.messages ?? {};
  model.activations = model.activations ?? {};
  model.messages[id] = { ...data, id, kind: 'MESSAGE' };

  if (data.messageKind === 'SYNC') {
    const parentActivationId = findParentActivationForNesting(
      model,
      data.targetLifelineId,
      data.sequenceNumber,
      data.sourceLifelineId === data.targetLifelineId,
    );
    model.activations[activationId] = {
      id: activationId,
      kind: 'ACTIVATION',
      name: '',
      lifelineId: data.targetLifelineId,
      startMessageId: id,
      ...(parentActivationId ? { parentActivationId } : {}),
    };
  }

  if (data.messageKind === 'REPLY') closeActivationsForReply(model, id, data);
}

/** Clears the references messages hold to deleted gates. */
export function clearGateRefsOnMessages(model: SemanticModel, gateIds: Set<string>): void {
  if (gateIds.size === 0) return;
  for (const m of Object.values(model.messages ?? {})) {
    if (m.sourceGateId && gateIds.has(m.sourceGateId)) delete m.sourceGateId;
    if (m.targetGateId && gateIds.has(m.targetGateId)) delete m.targetGateId;
  }
}

/** Deletes the gates a fragment owns: they live on its boundary. */
function removeGatesForFragment(model: SemanticModel, fragmentId: string): void {
  const removed = new Set<string>();
  for (const [id, gate] of Object.entries(model.gates ?? {})) {
    if (gate.ownerFragmentId !== fragmentId) continue;
    removed.add(id);
    delete model.gates![id];
  }
  clearGateRefsOnMessages(model, removed);
}

function stripMessageFromFragments(model: SemanticModel, messageId: string): void {
  for (const fragment of Object.values(model.interactionFragments ?? {})) {
    for (const operand of fragment.operands) {
      operand.messageIds = operand.messageIds.filter((id) => id !== messageId);
    }
  }
}

/** Removes the records of a collection that match. */
function deleteWhere<T>(records: Record<string, T> | undefined, matches: (record: T) => boolean): void {
  for (const [id, record] of Object.entries(records ?? {})) {
    if (matches(record)) delete records![id];
  }
}

/** Takes a lifeline off records that span several; one that spanned only it goes. */
function uncoverLifeline<T extends { coveredLifelineIds: string[] }>(
  records: Record<string, T> | undefined,
  lifelineId: string,
  onRemove?: (id: string) => void,
): void {
  for (const [id, record] of Object.entries(records ?? {})) {
    record.coveredLifelineIds = record.coveredLifelineIds.filter((l) => l !== lifelineId);
    if (record.coveredLifelineIds.length > 0) continue;
    onRemove?.(id);
    delete records![id];
  }
}

/** Everything that cannot outlive a deleted lifeline. */
export function cascadeDeleteLifeline(model: SemanticModel, lifelineId: string): void {
  if (!model.messages) return;
  const removed = new Set<string>();
  for (const [id, message] of Object.entries(model.messages)) {
    if (message.sourceLifelineId !== lifelineId && message.targetLifelineId !== lifelineId) continue;
    removed.add(id);
    delete model.messages[id];
  }
  deleteWhere(
    model.activations,
    (a) =>
      a.lifelineId === lifelineId ||
      removed.has(a.startMessageId) ||
      (!!a.endMessageId && removed.has(a.endMessageId)),
  );
  for (const fragment of Object.values(model.interactionFragments ?? {})) {
    for (const operand of fragment.operands) {
      operand.messageIds = operand.messageIds.filter((id) => !removed.has(id));
    }
  }
  uncoverLifeline(model.interactionFragments, lifelineId, (id) => removeGatesForFragment(model, id));
  deleteWhere(model.stateInvariants, (s) => s.lifelineId === lifelineId);
  deleteWhere(model.coregions, (c) => c.lifelineId === lifelineId);
  uncoverLifeline(model.continuations, lifelineId);
  uncoverLifeline(model.interactionUses, lifelineId);
}

/** Deletes a message, the replies to it, and what was anchored to any of them. */
export function cascadeDeleteMessage(model: SemanticModel, messageId: string): void {
  if (!model.messages?.[messageId]) return;
  const removed = new Set<string>([messageId]);
  delete model.messages[messageId];
  for (const [id, message] of Object.entries(model.messages)) {
    if (message.inReplyTo !== messageId) continue;
    removed.add(id);
    delete model.messages[id];
    stripMessageFromFragments(model, id);
  }

  for (const [id, activation] of Object.entries(model.activations ?? {})) {
    if (activation.startMessageId === messageId) delete model.activations![id];
    // Its execution stays open until something else closes it.
    else if (activation.endMessageId === messageId) delete activation.endMessageId;
  }

  stripMessageFromFragments(model, messageId);
  deleteWhere(model.generalOrderings, (g) => removed.has(g.beforeMessageId) || removed.has(g.afterMessageId));
  deleteWhere(
    model.timeConstraints,
    (t) => removed.has(t.fromMessageId) || (t.toMessageId !== undefined && removed.has(t.toMessageId)),
  );
}

/** Deletes a fragment: its children move to the root and its messages stay. */
export function cascadeDeleteFragment(model: SemanticModel, fragmentId: string): void {
  for (const other of Object.values(model.interactionFragments ?? {})) {
    if (other.parentFragmentId === fragmentId) delete other.parentFragmentId;
    for (const operand of other.operands) {
      operand.fragmentIds = operand.fragmentIds.filter((id) => id !== fragmentId);
    }
  }
  for (const message of Object.values(model.messages ?? {})) {
    if (message.fragmentId === fragmentId) delete message.fragmentId;
  }
  removeGatesForFragment(model, fragmentId);
  delete model.interactionFragments![fragmentId];
}
