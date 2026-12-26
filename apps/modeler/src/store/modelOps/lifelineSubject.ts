/** What a lifeline stands for: a class, an interface or an actor of the model. */
import type { IRLifeline, SemanticModel } from '../../core/domain/vfs/vfs.types';

/** The names the palette hands out: they say nothing, so the subject's name replaces them. */
const HANDED_OUT = /^(Lifeline|Actor)( \d+)?$/;

/**
 * Points the lifeline at its subject, or at none. Calls on it to operations the
 * new subject does not have lose that link. Call inside one commit.
 */
export function applyLifelineSubject(model: SemanticModel, lifelineId: string, subjectId: string | undefined): void {
  const lifeline: IRLifeline | undefined = model.lifelines?.[lifelineId];
  if (!lifeline || lifeline.represents === subjectId) return;

  const classifier = subjectId ? model.classes[subjectId] ?? model.interfaces[subjectId] : undefined;
  const actor = subjectId ? model.actors?.[subjectId] : undefined;
  const subject = classifier ?? actor;
  if (subjectId && !subject) return;

  const previous = lifeline.represents
    ? model.classes[lifeline.represents] ?? model.interfaces[lifeline.represents] ?? model.actors?.[lifeline.represents]
    : undefined;

  if (subject) {
    lifeline.represents = subjectId;
    lifeline.participantKind = actor ? 'ACTOR' : model.interfaces[subjectId!] ? 'INTERFACE' : 'CLASS';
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

  const operations = new Set(classifier?.operationIds ?? []);
  for (const message of Object.values(model.messages ?? {})) {
    if (message.targetLifelineId !== lifelineId || !message.operationId) continue;
    if (!operations.has(message.operationId)) delete message.operationId;
  }
}
