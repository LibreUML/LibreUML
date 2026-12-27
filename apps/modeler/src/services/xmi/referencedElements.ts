/**
 * What a diagram's export points at without drawing: a lifeline's class, the
 * operation a message calls, the class behind an actor. Unless it is in the
 * file too, the reference is an id nobody can resolve.
 */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import { semanticModelToDomainNodes } from '../vfsExport.service';
import { XmiConverterService } from '../xmiConverter.service';
import { esc, xmiId } from './xmiHelpers';

/** The class or interface that declares an operation. */
export function ownerOfOperation(model: SemanticModel, operationId: string): string | undefined {
  return [...Object.values(model.classes), ...Object.values(model.interfaces)]
    .find((c) => c.operationIds.includes(operationId))?.id;
}

const stub = (type: string, element: { id: string; name: string }) =>
  `  <packagedElement xmi:type="uml:${type}" xmi:id="${xmiId(element.id)}" name="${esc(element.name)}"/>`;

/**
 * The elements behind `ids`, each once; ids that resolve to nothing are left
 * out. `primitives` are the types their members use, for the root of the model.
 */
export function referencedElements(
  model: SemanticModel,
  ids: Iterable<string | undefined>,
): { primitives: string[]; elements: string[] } {
  const wanted = new Set([...ids].filter((id): id is string => !!id));
  const { nodes } = semanticModelToDomainNodes(model, wanted);
  const { primitives, elements } = XmiConverterService.serializeClassifiers(nodes);
  for (const id of wanted) {
    const actor = model.actors?.[id];
    const useCase = model.useCases?.[id];
    const dataType = model.dataTypes?.[id];
    if (actor) elements.push(stub('Actor', actor));
    else if (useCase) elements.push(stub('UseCase', useCase));
    else if (dataType) elements.push(stub('DataType', dataType));
  }
  return { primitives, elements };
}

/**
 * The link between a class and the actor or concept it stands for, as a plain
 * abstraction named «trace» so that it needs no profile to be read.
 */
export function traceXmi(classId: string, subjectId: string): string {
  return `  <packagedElement xmi:type="uml:Abstraction" xmi:id="trace_${xmiId(subjectId)}" name="trace" client="${xmiId(classId)}" supplier="${xmiId(subjectId)}"/>`;
}
