/** Telling a lifeline what it stands for. */
import type { IRLifeline, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { lifelineSubject } from '../../core/domain/vfs/lifelineSubjects';

/** The names the palette hands out: they say nothing, so the subject's name replaces them. */
const HANDED_OUT = /^(Lifeline|Actor)( \d+)?$/;

/**
 * Points the lifeline at its subject, or at none. Calls on it to operations the
 * new subject does not have lose that link. Call inside one commit.
 */
export function applyLifelineSubject(model: SemanticModel, lifelineId: string, subjectId: string | undefined): void {
  const lifeline: IRLifeline | undefined = model.lifelines?.[lifelineId];
  if (!lifeline || lifeline.represents === subjectId) return;

  const subject = lifelineSubject(model, subjectId);
  if (subjectId && !subject) return;
  const previous = lifelineSubject(model, lifeline.represents);

  if (subject) {
    lifeline.represents = subjectId;
    lifeline.participantKind = subject.participantKind;
    if (!lifeline.alias || HANDED_OUT.test(lifeline.alias) || lifeline.alias === subject.name) {
      delete lifeline.alias;
      lifeline.name = subject.name;
    }
  } else {
    delete lifeline.represents;
    if (lifeline.participantKind !== 'ACTOR') lifeline.participantKind = 'ANONYMOUS';
    // It keeps the name it was showing.
    if (!lifeline.alias && previous) lifeline.name = previous.name;
  }
  dropForeignCalls(model, lifeline);
}

/** Calls on the lifeline to operations its subject does not declare lose that link. */
function dropForeignCalls(model: SemanticModel, lifeline: IRLifeline): void {
  const operations = new Set(lifelineSubject(model, lifeline.represents)?.classifier?.operationIds ?? []);
  for (const message of Object.values(model.messages ?? {})) {
    if (message.targetLifelineId !== lifeline.id || !message.operationId) continue;
    if (!operations.has(message.operationId)) delete message.operationId;
  }
}

/** An object changed class: the lifelines that stand for it take other calls now. */
export function followObjectClass(model: SemanticModel, objectId: string): void {
  for (const lifeline of Object.values(model.lifelines ?? {})) {
    if (lifeline.represents === objectId) dropForeignCalls(model, lifeline);
  }
}
