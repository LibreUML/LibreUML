/**
 * What a lifeline can stand for: a class, an interface, an actor, or one
 * object of the model. An object answers the calls its class declares.
 */
import type { IRClass, IRInterface, LifelineParticipantKind, SemanticModel } from './vfs.types';

export interface LifelineSubject {
  name: string;
  participantKind: LifelineParticipantKind;
  /** The name as a lifeline shows it: an object says its class too. */
  label: string;
  /** Whose operations it takes. */
  classifier?: IRClass | IRInterface;
}

export function lifelineSubject(model: SemanticModel, id: string | undefined): LifelineSubject | undefined {
  if (!id) return undefined;
  const plain = (name: string, participantKind: LifelineParticipantKind, classifier?: IRClass | IRInterface) =>
    ({ name, label: name, participantKind, classifier });
  if (model.classes[id]) return plain(model.classes[id].name, 'CLASS', model.classes[id]);
  if (model.interfaces[id]) return plain(model.interfaces[id].name, 'INTERFACE', model.interfaces[id]);
  if (model.actors?.[id]) return plain(model.actors[id].name, 'ACTOR');
  const object = model.objectInstances?.[id];
  if (!object) return undefined;
  const classifier = object.classifierId ? model.classes[object.classifierId] : undefined;
  return {
    name: object.name,
    participantKind: 'OBJECT',
    classifier,
    label: classifier ? `${object.name} : ${classifier.name}`.trim() : object.name,
  };
}
