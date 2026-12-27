/**
 * What a diagram's export points at without drawing: a lifeline's class, the
 * operation a message calls, the class behind an actor. Unless it is in the
 * file too, the reference is an id nobody can resolve.
 */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import { classifierOf, classifierXmi, Types } from './classifiers';
import { packaged, type XmiElement } from './tree';

/** The class or interface that declares an operation. */
export function ownerOfOperation(model: SemanticModel, operationId: string): string | undefined {
  return [...Object.values(model.classes), ...Object.values(model.interfaces)]
    .find((c) => c.operationIds.includes(operationId))?.id;
}

/**
 * The elements behind `ids`, each once; ids that resolve to nothing are left
 * out. `types` are what their members use, for the root of the model.
 */
export function referencedElements(
  model: SemanticModel,
  ids: Iterable<string | undefined>,
): { types: XmiElement[]; elements: XmiElement[] } {
  const wanted = [...new Set([...ids].filter((id): id is string => !!id))];
  const pool = new Types(model, wanted.filter((id) => classifierOf(model, id)));
  const elements = wanted.flatMap((id): XmiElement[] => {
    const classifier = classifierOf(model, id);
    if (classifier) return [classifierXmi(model, classifier, pool)];
    const stub = (type: string, element: { name: string } | undefined) => (element ? [packaged(type, id, { name: element.name })] : []);
    return [
      ...stub('Actor', model.actors?.[id]), ...stub('UseCase', model.useCases?.[id]),
      ...stub('Component', model.components?.[id]), ...stub('DataType', model.dataTypes?.[id]),
    ];
  });
  return { types: pool.elements(), elements };
}

/**
 * The link between a class and the actor or concept it stands for, as a plain
 * abstraction named «trace» so that it needs no profile to be read.
 */
export function traceXmi(classId: string, subjectId: string): XmiElement {
  return packaged('Abstraction', `trace_${subjectId}`, { name: 'trace', client: [classId], supplier: [subjectId] });
}
