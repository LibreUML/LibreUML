/**
 * The rules of deployment diagrams (UML 2.5 §19), written once and applied to
 * whichever model owns them: the project's or a standalone file's (ADR-0001).
 *
 * These functions mutate the model they are given; callers wrap them in one
 * undo step.
 */
import type { IRArtifact, IRComponent, IRNode, RelationKind, SemanticModel } from '../core/domain/vfs/vfs.types';

type NewNode = Omit<IRNode, 'id' | 'kind' | 'deployedComponents'>;
type NewArtifact = Omit<IRArtifact, 'id' | 'kind'>;

export type DeploymentElement = IRNode | IRArtifact | IRComponent;

export function deploymentElement(model: SemanticModel, id: string): DeploymentElement | undefined {
  return model.nodes?.[id] ?? model.artifacts?.[id] ?? model.components?.[id];
}

/** Nodes hold and are held; a component reaches a node only through an artifact. */
export type DeployedElement = IRNode | IRArtifact;

export function deployedElement(model: SemanticModel, id: string): DeployedElement | undefined {
  return model.nodes?.[id] ?? model.artifacts?.[id];
}

export function applyCreateDeploymentNode(model: SemanticModel, id: string, data: NewNode): void {
  model.nodes ??= {};
  model.nodes[id] = { ...data, id, kind: 'NODE', deployedComponents: [] };
  model.updatedAt = Date.now();
}

export function applyUpdateDeploymentNode(model: SemanticModel, id: string, patch: Partial<IRNode>): void {
  const current = model.nodes?.[id];
  if (!current) return;
  model.nodes[id] = { ...current, ...patch, id, kind: 'NODE' };
  model.updatedAt = Date.now();
}

export function applyCreateArtifact(model: SemanticModel, id: string, data: NewArtifact): void {
  model.artifacts ??= {};
  model.artifacts[id] = { ...data, id, kind: 'ARTIFACT' };
  model.updatedAt = Date.now();
}

export function applyUpdateArtifact(model: SemanticModel, id: string, patch: Partial<IRArtifact>): void {
  const current = model.artifacts?.[id];
  if (!current) return;
  const next: IRArtifact = { ...current, ...patch, id, kind: 'ARTIFACT' };
  if (!next.fileName?.trim()) delete next.fileName;
  model.artifacts[id] = next;
  model.updatedAt = Date.now();
}

export function applyCreateComponent(model: SemanticModel, id: string, data: { name: string }): void {
  model.components ??= {};
  model.components[id] = { ...data, id, kind: 'COMPONENT', providedInterfaces: [], requiredInterfaces: [] };
  model.updatedAt = Date.now();
}

export function applyUpdateComponent(model: SemanticModel, id: string, patch: Partial<IRComponent>): void {
  const current = model.components?.[id];
  if (!current) return;
  model.components[id] = { ...current, ...patch, id, kind: 'COMPONENT' };
  model.updatedAt = Date.now();
}

/** A copy beside the original, in the same node: no lines and nothing inside. */
export function applyDuplicateDeploymentElement(model: SemanticModel, id: string, newId: string): void {
  const element = deploymentElement(model, id);
  if (!element) return;
  const siblings = { NODE: model.nodes, ARTIFACT: model.artifacts, COMPONENT: model.components }[element.kind];
  const taken = new Set(Object.values(siblings).map((e) => e.name));
  let n = 2;
  while (taken.has(`${element.name} ${n}`)) n += 1;
  const copy = { ...element, name: `${element.name} ${n}` };
  if (copy.kind === 'NODE') applyCreateDeploymentNode(model, newId, copy);
  else if (copy.kind === 'ARTIFACT') applyCreateArtifact(model, newId, copy);
  else applyCreateComponent(model, newId, copy);
}

/** An element and everything nested inside it, however deep. */
export function deploymentSubtree(model: SemanticModel, id: string): Set<string> {
  const found = new Set([id]);
  const all: { id: string; holder?: string }[] = [
    ...[...Object.values(model.nodes ?? {}), ...Object.values(model.artifacts ?? {})]
      .map((e) => ({ id: e.id, holder: e.parentNodeId })),
    ...Object.values(model.components ?? {}).map((c) => ({ id: c.id, holder: c.parentComponentId })),
  ];
  for (let added = true; added; ) {
    added = false;
    for (const e of all) {
      if (e.holder && found.has(e.holder) && !found.has(e.id)) {
        found.add(e.id);
        added = true;
      }
    }
  }
  return found;
}

/** Deleting a node takes what is inside it, and every line touching any of it. */
export function applyDeleteDeploymentElement(model: SemanticModel, id: string): void {
  if (!deploymentElement(model, id)) return;
  const gone = deploymentSubtree(model, id);
  for (const elementId of gone) {
    delete model.nodes?.[elementId];
    delete model.artifacts?.[elementId];
    delete model.components?.[elementId];
  }
  for (const [relationId, relation] of Object.entries(model.relations ?? {})) {
    if (gone.has(relation.sourceId) || gone.has(relation.targetId)) delete model.relations[relationId];
  }
  model.updatedAt = Date.now();
}

/** Puts a node or artifact inside a node, or takes it out. Refused when that would close a circle. */
export function applySetDeploymentParent(model: SemanticModel, id: string, parentNodeId: string | undefined): void {
  const element = deployedElement(model, id);
  if (!element) return;
  if (parentNodeId) {
    if (!model.nodes?.[parentNodeId] || deploymentSubtree(model, id).has(parentNodeId)) return;
    element.parentNodeId = parentNodeId;
  } else {
    delete element.parentNodeId;
  }
  model.updatedAt = Date.now();
}

export type DeploymentRefusal = 'selfLine' | 'deployDirection' | 'manifestDirection' | 'componentNeedsArtifact';

type Reading = { kind: RelationKind } | { refusal: DeploymentRefusal };

/**
 * What a line between two deployment elements is, given the tool that drew it
 * (UML 2.5 §19): artifacts are deployed on nodes and manifest components,
 * nodes talk over communication paths, and anything may depend on anything.
 */
export function deploymentRelationKind(
  model: SemanticModel,
  sourceId: string,
  targetId: string,
  picked: RelationKind,
): Reading {
  if (sourceId === targetId) return { refusal: 'selfLine' };
  const sort = (id: string) => (model.nodes?.[id] ? 'node' : model.components?.[id] ? 'component' : 'artifact');
  const from = sort(sourceId);
  const to = sort(targetId);
  const deploys = from === 'artifact' && to === 'node';
  const manifests = from === 'artifact' && to === 'component';

  if (picked === 'DEPENDENCY') return { kind: 'DEPENDENCY' };
  if (picked === 'DEPLOYMENT') return deploys ? { kind: 'DEPLOYMENT' } : { refusal: 'deployDirection' };
  if (picked === 'MANIFESTATION') return manifests ? { kind: 'MANIFESTATION' } : { refusal: 'manifestDirection' };

  // The plain tool: what the line is follows from what it joins.
  if (from === 'node' && to === 'node') return { kind: 'ASSOCIATION' };
  if (deploys) return { kind: 'DEPLOYMENT' };
  if (manifests) return { kind: 'MANIFESTATION' };
  if (from === to) return { kind: 'DEPENDENCY' };
  // What is left runs backwards or skips the artifact: say which.
  if (from === 'component' && to === 'artifact') return { refusal: 'manifestDirection' };
  if (from === 'node' && to === 'artifact') return { refusal: 'deployDirection' };
  return { refusal: 'componentNeedsArtifact' };
}

/**
 * Why a line already drawn as `kind` could not run from one to the other,
 * if it could not: turning it round or moving an end must not change what it
 * means. Undefined for lines that are not between deployment elements.
 */
export function deploymentLineRefusal(
  model: SemanticModel,
  sourceId: string,
  targetId: string,
  kind: RelationKind,
): DeploymentRefusal | 'pathNeedsNodes' | undefined {
  if (!deploymentElement(model, sourceId) || !deploymentElement(model, targetId)) return undefined;
  // Anything may depend on anything, whichever way round.
  const reading = deploymentRelationKind(model, sourceId, targetId, kind);
  if ('refusal' in reading) return reading.refusal;
  return reading.kind === kind ? undefined : 'pathNeedsNodes';
}
