/**
 * The one place that says which diagram types nest their boxes by mouse, and
 * what each one records in its model when it does.
 */
import {
  applyDeleteStateVertex, applySetStateParent, applyStateBornInside, stateVertexSubtree,
} from '../../../../store/stateMachineModelOps';
import {
  applyDeleteDeploymentElement, applySetDeploymentParent, deployedElement, deploymentElement, deploymentSubtree,
} from '../../../../store/deploymentModelOps';
import { stateNestingRules } from './stateNesting';
import { deploymentNestingRules } from './deploymentNesting';
import { componentNestingRules } from './componentNesting';
import { applySetComponentParent } from '../../../../store/componentModelOps';
import type { NestingRules } from './nesting';
import type { SemanticModel } from '../../../../core/domain/vfs/vfs.types';

export interface BoxNesting {
  rules: (model: SemanticModel) => NestingRules;
  /** The element the model says holds this one. */
  holderOf: (model: SemanticModel, elementId: string) => string | undefined;
  /** Records that `holderId` now holds the element, or that nothing does. */
  hold: (model: SemanticModel, elementId: string, holderId: string | undefined) => void;
  /** The same for an element that has just been created on its holder. */
  bornInside: (model: SemanticModel, elementId: string, holderId: string) => void;
}

const NESTING: Partial<Record<string, BoxNesting>> = {
  STATE_MACHINE_DIAGRAM: {
    rules: stateNestingRules,
    holderOf: (model, id) => model.stateVertices?.[id]?.parentStateId,
    hold: applySetStateParent,
    bornInside: applyStateBornInside,
  },
  DEPLOYMENT_DIAGRAM: {
    rules: deploymentNestingRules,
    holderOf: (model, id) => deployedElement(model, id)?.parentNodeId,
    hold: applySetDeploymentParent,
    bornInside: applySetDeploymentParent,
  },
  COMPONENT_DIAGRAM: {
    rules: componentNestingRules,
    holderOf: (model, id) => model.components?.[id]?.parentComponentId,
    hold: applySetComponentParent,
    bornInside: applySetComponentParent,
  },
};

export function boxNestingFor(diagramType: string | undefined): BoxNesting | undefined {
  return NESTING[diagramType ?? ''];
}

/**
 * An element the model can keep other elements inside, with what goes when it
 * is deleted. Undefined for every other kind of element.
 */
export function heldElement(model: SemanticModel, elementId: string) {
  const vertex = model.stateVertices?.[elementId];
  if (vertex) {
    return {
      name: vertex.name || vertex.vertexType,
      removed: stateVertexSubtree(model, elementId),
      remove: (target: SemanticModel) => applyDeleteStateVertex(target, elementId),
    };
  }
  const element = deploymentElement(model, elementId);
  if (!element) return undefined;
  return {
    name: element.name,
    removed: deploymentSubtree(model, elementId),
    remove: (target: SemanticModel) => applyDeleteDeploymentElement(target, elementId),
  };
}
