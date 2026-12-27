/**
 * Calls and the operations they call: a sequence message or an activity action
 * that showed an operation's name keeps showing it when it is renamed.
 */
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { lifelineSubject } from '../../core/domain/vfs/lifelineSubjects';

/** "pay" and "pay(total)" follow a rename of `pay`; any other wording is the author's. */
function renamed(label: string, before: string, after: string): string {
  if (label === before) return after;
  return label.startsWith(`${before}(`) ? after + label.slice(before.length) : label;
}

/** Call inside the rename's own step. */
export function followOperationRename(model: SemanticModel, operationId: string, before: string, after: string): void {
  if (before === after || !after.trim()) return;
  for (const message of Object.values(model.messages ?? {})) {
    if (message.operationId === operationId && message.name) message.name = renamed(message.name, before, after);
  }
  for (const node of Object.values(model.activityNodes ?? {})) {
    if (node.callsOperationId === operationId && node.name) node.name = renamed(node.name, before, after);
  }
}

/**
 * Calls of a diagram that name an operation of their target without pointing
 * at it, with the operation each one means.
 */
export function unlinkedCalls(
  model: SemanticModel,
  view: DiagramView | null,
): { messageId: string; operationId: string }[] {
  const drawn = view ? new Set(view.nodes.map((n) => n.elementId)) : null;
  return Object.values(model.messages ?? {}).flatMap((message) => {
    if (message.operationId || (message.messageKind !== 'SYNC' && message.messageKind !== 'ASYNC')) return [];
    if (drawn && !drawn.has(message.targetLifelineId)) return [];
    const target = model.lifelines?.[message.targetLifelineId]?.represents;
    const owner = lifelineSubject(model, target)?.classifier;
    const name = (message.name ?? '').trim();
    const operationId = owner?.operationIds.find((id) => {
      const operation = model.operations[id]?.name;
      return !!operation && (name === operation || name.startsWith(`${operation}(`));
    });
    return operationId ? [{ messageId: message.id, operationId }] : [];
  });
}
