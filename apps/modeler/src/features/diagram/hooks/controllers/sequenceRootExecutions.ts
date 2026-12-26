/**
 * The lifeline that starts a conversation is executing too, though no message
 * ever opened a bar on it. Its bar is worked out when the diagram is drawn:
 * nothing is stored in the model.
 */
import type { IRMessage } from '../../../../core/domain/vfs/vfs.types';

export interface RootExecution {
  lifelineId: string;
  /** 1-based slots of the first call it makes and the last message it takes part in. */
  firstSlot: number;
  lastSlot: number;
}

/** @param messages in the order they happen */
export function findRootExecutions(messages: readonly IRMessage[]): RootExecution[] {
  const roots = new Map<string, RootExecution>();
  const seen = new Set<string>();

  messages.forEach((message, i) => {
    const slot = i + 1;
    const involve = (lifelineId: string, initiates: boolean) => {
      if (!seen.has(lifelineId)) {
        seen.add(lifelineId);
        if (initiates) roots.set(lifelineId, { lifelineId, firstSlot: slot, lastSlot: slot });
      }
      const root = roots.get(lifelineId);
      if (root) root.lastSlot = slot;
    };
    // A found message has no sender on the diagram and a lost one no receiver;
    // the same goes for an end that hangs from a gate.
    if (!message.isFound && !message.sourceGateId) {
      involve(message.sourceLifelineId, message.messageKind !== 'REPLY' && message.messageKind !== 'DESTROY');
    }
    if (!message.isLost && !message.targetGateId) involve(message.targetLifelineId, false);
  });

  return [...roots.values()];
}
