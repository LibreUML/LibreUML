/**
 * The one way an element leaves the model. Every delete (canvas, explorer,
 * sidebar, package, standalone file) ends here, so no link to it survives in
 * another diagram, whichever door was used.
 */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import { clearArchTraces } from '../archTraceOps';
import {
  activityNodeDeleteCascadeIds,
  applyDeleteActivityNode,
  applyDeleteActivityPartition,
} from '../activityModelOps';
import { applyDeleteStateVertex, stateVertexSubtree } from '../stateMachineModelOps';
import { applyDeleteDeploymentElement, deploymentElement, deploymentSubtree } from '../deploymentModelOps';
import { applyDeleteErElement, erDeleteCascadeIds } from '../erModelOps';
import { cascadeDeleteLifeline } from './sequenceRules';

/** What goes with an element: itself and whatever only exists inside it. */
export function removalIds(model: SemanticModel, id: string): Set<string> {
  if (model.activityNodes?.[id]) return activityNodeDeleteCascadeIds(model, id);
  if (model.stateVertices?.[id]) return stateVertexSubtree(model, id);
  if (deploymentElement(model, id)) return deploymentSubtree(model, id);
  const er = erDeleteCascadeIds(model, id);
  return er.size > 0 ? er : new Set([id]);
}

/** The relations that cannot outlive these elements. */
export function relationsTouching(model: SemanticModel, ids: Set<string>): Set<string> {
  return new Set(
    Object.values(model.relations ?? {})
      .filter((r) => ids.has(r.sourceId) || ids.has(r.targetId))
      .map((r) => r.id),
  );
}

/** The name to show for an element, which may be empty; undefined when there is no such element. */
export function elementName(model: SemanticModel, id: string): string | undefined {
  const named = [
    model.classes, model.interfaces, model.enums, model.dataTypes, model.packages, model.actors,
    model.useCases, model.systemBoundaries, model.ucModules, model.domainEntities, model.activityNodes,
    model.activityPartitions, model.stateVertices, model.nodes, model.artifacts, model.components,
    model.lifelines, model.erEntities, model.erRelationships, model.erAttributes, model.erSpecializations,
    model.objectInstances,
  ];
  for (const collection of named) {
    const element = collection?.[id] as { name?: string; vertexType?: string; activityType?: string } | undefined;
    if (element) return element.name || element.vertexType || element.activityType || '';
  }
  return undefined;
}

/**
 * Drops every link to the given elements or operations. A lifeline that stood
 * for one keeps the name it was showing: the interaction is still there.
 */
export function unlinkRemoved(model: SemanticModel, gone: Set<string>, names: Map<string, string> = new Map()): void {
  if (gone.size === 0) return;
  const has = (id: string | undefined): boolean => !!id && gone.has(id);
  const values = <T>(record: Record<string, T> | undefined): T[] => Object.values(record ?? {});

  for (const id of relationsTouching(model, gone)) delete model.relations[id];
  for (const id of gone) clearArchTraces(model, id);

  for (const lifeline of values(model.lifelines)) {
    if (!has(lifeline.represents)) continue;
    lifeline.name = names.get(lifeline.represents!) || lifeline.name;
    delete lifeline.represents;
  }
  for (const message of values(model.messages)) {
    if (has(message.operationId)) delete message.operationId;
  }
  for (const activity of values(model.activities)) {
    if (has(activity.realizesUseCaseId)) delete activity.realizesUseCaseId;
    if (has(activity.contextClassifierId)) delete activity.contextClassifierId;
  }
  for (const node of values(model.activityNodes)) {
    if (has(node.classifierId)) delete node.classifierId;
    if (has(node.callsOperationId)) delete node.callsOperationId;
  }
  for (const partition of values(model.activityPartitions)) {
    if (has(partition.representsId)) delete partition.representsId;
  }
  for (const machine of values(model.stateMachines)) {
    if (has(machine.contextClassifierId)) delete machine.contextClassifierId;
  }
  for (const subject of [...values(model.actors), ...values(model.domainEntities)]) {
    if (has(subject.classId)) delete subject.classId;
  }
  for (const object of values(model.objectInstances)) {
    if (has(object.classifierId)) {
      delete object.classifierId;
      object.slots = {};
    } else if (Object.keys(object.slots ?? {}).some(has)) {
      object.slots = Object.fromEntries(Object.entries(object.slots).filter(([id]) => !gone.has(id)));
    }
  }
  for (const component of values(model.components)) {
    if (component.providedInterfaces?.some(has)) {
      component.providedInterfaces = component.providedInterfaces.filter((id) => !gone.has(id));
    }
    if (component.requiredInterfaces?.some(has)) {
      component.requiredInterfaces = component.requiredInterfaces.filter((id) => !gone.has(id));
    }
  }
  for (const node of values(model.nodes)) {
    if (node.deployedComponents?.some(has)) {
      node.deployedComponents = node.deployedComponents.filter((id) => !gone.has(id));
    }
  }
  for (const member of [
    ...values(model.classes), ...values(model.interfaces), ...values(model.enums), ...values(model.dataTypes),
  ]) {
    if (has(member.packageId)) delete member.packageId;
  }
  for (const owner of values(model.packages)) {
    for (const key of ['packageIds', 'classIds', 'interfaceIds', 'enumIds', 'dataTypeIds'] as const) {
      if (owner[key]?.some(has)) owner[key] = owner[key].filter((id) => !gone.has(id));
    }
  }
}

export interface Removal {
  elementIds: Set<string>;
  relationIds: Set<string>;
}

/**
 * Deletes an element from the model, with what it owns and every link to it.
 * Views are the caller's: it gets back what stopped existing.
 */
export function removeElement(model: SemanticModel, id: string): Removal {
  const elementIds = removalIds(model, id);
  const relationIds = relationsTouching(model, elementIds);
  const names = new Map<string, string>();
  const name = elementName(model, id);
  if (name) names.set(id, name);
  // Operations go with their class, and so do the calls to them.
  const operations: string[] = [];

  const classifier = model.classes[id] ?? model.interfaces[id];
  if (classifier) {
    operations.push(...(classifier.operationIds ?? []));
    for (const attributeId of classifier.attributeIds ?? []) delete model.attributes[attributeId];
    for (const operationId of classifier.operationIds ?? []) delete model.operations[operationId];
    delete model.classes[id];
    delete model.interfaces[id];
  } else if (model.activityNodes?.[id]) {
    applyDeleteActivityNode(model, id);
  } else if (model.activityPartitions?.[id]) {
    applyDeleteActivityPartition(model, id);
  } else if (model.stateVertices?.[id]) {
    applyDeleteStateVertex(model, id);
  } else if (deploymentElement(model, id)) {
    applyDeleteDeploymentElement(model, id);
  } else if (model.lifelines?.[id]) {
    delete model.lifelines[id];
    cascadeDeleteLifeline(model, id);
  } else if (model.objectInstances?.[id]) {
    delete model.objectInstances[id];
  } else if (model.domainEntities?.[id]) {
    for (const attributeId of model.domainEntities[id].attributeIds) delete model.domainAttributes?.[attributeId];
    delete model.domainEntities[id];
  } else if (model.enums[id]) {
    delete model.enums[id];
  } else if (model.dataTypes?.[id]) {
    delete model.dataTypes[id];
  } else if (model.packages[id]) {
    delete model.packages[id];
  } else if (model.actors?.[id]) {
    delete model.actors[id];
  } else if (model.useCases?.[id]) {
    delete model.useCases[id];
  } else if (model.systemBoundaries?.[id]) {
    delete model.systemBoundaries[id];
  } else if (model.ucModules?.[id]) {
    delete model.ucModules[id];
  } else {
    applyDeleteErElement(model, id);
  }

  unlinkRemoved(model, new Set([...elementIds, ...operations]), names);
  model.updatedAt = Date.now();
  return { elementIds, relationIds };
}
