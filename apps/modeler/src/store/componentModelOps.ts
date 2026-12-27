/**
 * The rules of component diagrams (UML 2.5 §11.6), applied to whichever model
 * owns them: the project's or a standalone file's (ADR-0001). The components
 * themselves are the ones deployment diagrams draw (deploymentModelOps).
 *
 * Which interfaces a component provides and requires is said by its lines: a
 * realization and a usage.
 */
import { deploymentSubtree } from './deploymentModelOps';
import type { RelationKind, SemanticModel } from '../core/domain/vfs/vfs.types';

/** Puts a component inside another, or takes it out. Refused when that would close a circle. */
export function applySetComponentParent(model: SemanticModel, id: string, parentComponentId: string | undefined): void {
  const component = model.components?.[id];
  if (!component) return;
  if (parentComponentId) {
    if (!model.components?.[parentComponentId] || deploymentSubtree(model, id).has(parentComponentId)) return;
    component.parentComponentId = parentComponentId;
  } else {
    delete component.parentComponentId;
  }
  model.updatedAt = Date.now();
}

export type InterfaceLineKind = 'REALIZATION' | 'USAGE' | 'DEPENDENCY';

/**
 * What a line between a component and an interface is, given the tool that drew
 * it. It always leaves the component, whichever end the user started on.
 * Undefined when the two are not a component and an interface.
 */
export function interfaceLine(
  model: SemanticModel,
  firstId: string,
  secondId: string,
  picked: RelationKind | undefined,
): { sourceId: string; targetId: string; kind: InterfaceLineKind } | undefined {
  const pair = [[firstId, secondId], [secondId, firstId]].find(
    ([component, contract]) => !!model.components?.[component] && !!model.interfaces?.[contract],
  );
  if (!pair) return undefined;
  const kind = picked === 'USAGE' || picked === 'DEPENDENCY' ? picked : 'REALIZATION';
  return { sourceId: pair[0], targetId: pair[1], kind };
}

/**
 * Whether a line already drawn would still mean something from one to the
 * other: turning it round must not leave an interface providing a component.
 */
export function componentLineRefusal(
  model: SemanticModel,
  sourceId: string,
  targetId: string,
): 'fromComponent' | undefined {
  return model.interfaces?.[sourceId] && model.components?.[targetId] ? 'fromComponent' : undefined;
}
