/**
 * Repository operations. Each takes a model and returns a new one (or an
 * error); nothing is mutated, so the caller can wrap an operation in undo.
 *
 * Two kinds of rule exist and they are kept apart on purpose:
 *   - **Integrity** (here): what would leave the model unreadable — a missing
 *     parent, a cycle in the decomposition, a relation to nothing. Refused.
 *   - **Quality** (`validate.ts`, `canRelate`): a missing verb, a pair the
 *     viewpoint discourages. Reported, never refused, so an unfinished model
 *     can always be drawn and saved.
 */

import { ancestorsOf, descendantsOf, removalClosure } from './queries';
import { withoutStepsOf } from './scenarios';
import { getViewpoint } from './viewpoints';
import type {
  ArchElement,
  ArchError,
  ArchErrorCode,
  ArchLifecycle,
  ArchRelation,
  ArchResult,
  ArchTaggedValue,
  ArchitectureModel,
  Viewpoint,
} from './types';

/** How operations find a viewpoint. Tests pass their own to prove it is just data. */
export type ViewpointLookup = (id: string) => Viewpoint | undefined;

export interface NewElement {
  id: string;
  viewpoint: string;
  type: string;
  name: string;
  description?: string;
  technology?: string;
  external?: boolean;
  lifecycle?: ArchLifecycle;
  parentId?: string;
  instanceOf?: string;
  replicas?: number;
  taggedValues?: ArchTaggedValue[];
}

export interface ElementPatch {
  name?: string;
  description?: string;
  technology?: string;
  external?: boolean;
  lifecycle?: ArchLifecycle;
  replicas?: number;
  traces?: string[];
  taggedValues?: ArchTaggedValue[];
}

export interface NewRelation {
  id: string;
  viewpoint: string;
  type: string;
  sourceId: string;
  targetId: string;
  label: string;
  technology?: string;
  async?: boolean;
  taggedValues?: ArchTaggedValue[];
}

export interface RelationPatch {
  type?: string;
  label?: string;
  technology?: string;
  async?: boolean;
  taggedValues?: ArchTaggedValue[];
}

function fail(code: ArchErrorCode, message: string): { ok: false; error: ArchError } {
  return { ok: false, error: { code, message } };
}

/** Checks that `type` may sit under `parent` (or at the root) and not break external-ness. */
function checkPlacement(
  model: ArchitectureModel,
  viewpoint: Viewpoint,
  type: string,
  parentId: string | undefined,
): { ok: false; error: ArchError } | null {
  const def = viewpoint.elementTypes[type];
  if (!def) return fail('UNKNOWN_ELEMENT_TYPE', `Unknown element type "${type}" in ${viewpoint.id}.`);

  if (parentId === undefined) {
    if (!def.parents.includes(null)) {
      return fail('PARENT_TYPE_NOT_ALLOWED', `A ${type} must live inside another element.`);
    }
    return null;
  }

  const parent = model.elements[parentId];
  if (!parent) return fail('PARENT_NOT_FOUND', `Parent "${parentId}" does not exist.`);
  if (parent.viewpoint !== viewpoint.id) {
    return fail('VIEWPOINT_MISMATCH', 'A parent must belong to the same viewpoint.');
  }
  if (!def.parents.includes(parent.type)) {
    return fail('PARENT_TYPE_NOT_ALLOWED', `A ${type} cannot live inside a ${parent.type}.`);
  }
  if (viewpoint.rules.externalIsAtomic && parent.external) {
    return fail('EXTERNAL_HAS_CHILDREN', 'An external element cannot be decomposed.');
  }
  return null;
}

/** A replica count is a whole number of at least one, on a type that has them. */
function checkReplicas(viewpoint: Viewpoint, type: string, replicas: number | undefined) {
  if (replicas === undefined) return null;
  if (!viewpoint.elementTypes[type]?.canReplicate || !Number.isInteger(replicas) || replicas < 1) {
    return fail('REPLICAS_INVALID', `A ${type} cannot run ${replicas} times.`);
  }
  return null;
}

export function addElement(
  model: ArchitectureModel,
  input: NewElement,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult<{ id: string }> {
  if (model.elements[input.id] || model.relations[input.id]) {
    return fail('DUPLICATE_ID', `Id "${input.id}" is already in use.`);
  }
  const viewpoint = lookup(input.viewpoint);
  if (!viewpoint) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${input.viewpoint}".`);

  const placement = checkPlacement(model, viewpoint, input.type, input.parentId);
  if (placement) return placement;

  if (input.external && !viewpoint.elementTypes[input.type].canBeExternal) {
    return fail('EXTERNAL_NOT_ALLOWED', `A ${input.type} cannot be external.`);
  }

  const replicas = checkReplicas(viewpoint, input.type, input.replicas);
  if (replicas) return replicas;

  const element: ArchElement = { ...input };
  const allowed = viewpoint.elementTypes[input.type].instanceOf;
  const original = input.instanceOf === undefined ? undefined : model.elements[input.instanceOf];
  if (allowed) {
    if (!original || original.viewpoint !== viewpoint.id || !allowed.includes(original.type)) {
      return fail('INSTANCE_TARGET_INVALID', `A ${input.type} needs a ${allowed.join(' or ')} to be a copy of.`);
    }
    // A copy goes by the name of its original.
    element.name = original.name;
  } else if (input.instanceOf !== undefined) {
    return fail('INSTANCE_TARGET_INVALID', `A ${input.type} is not a copy of anything.`);
  }
  return {
    ok: true,
    id: input.id,
    model: { ...model, elements: { ...model.elements, [input.id]: element } },
  };
}

export function updateElement(
  model: ArchitectureModel,
  id: string,
  patch: ElementPatch,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult {
  const current = model.elements[id];
  if (!current) return fail('NOT_FOUND', `Element "${id}" does not exist.`);
  const viewpoint = lookup(current.viewpoint);
  if (!viewpoint) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${current.viewpoint}".`);

  if (patch.external) {
    if (!viewpoint.elementTypes[current.type]?.canBeExternal) {
      return fail('EXTERNAL_NOT_ALLOWED', `A ${current.type} cannot be external.`);
    }
    if (
      viewpoint.rules.externalIsAtomic &&
      Object.values(model.elements).some((e) => e.parentId === id)
    ) {
      return fail('EXTERNAL_HAS_CHILDREN', 'An element with children cannot be made external.');
    }
  }

  const replicas = checkReplicas(viewpoint, current.type, patch.replicas);
  if (replicas) return replicas;

  const next: ArchElement = { ...current };
  for (const key of Object.keys(patch) as Array<keyof ElementPatch>) {
    const value = patch[key];
    if (value === undefined) delete (next as unknown as Record<string, unknown>)[key];
    else (next as unknown as Record<string, unknown>)[key] = value;
  }
  const elements = { ...model.elements, [id]: next };
  if (next.name !== current.name) {
    for (const copy of Object.values(model.elements)) {
      if (copy.instanceOf === id) elements[copy.id] = { ...copy, name: next.name };
    }
  }
  return { ok: true, model: { ...model, elements } };
}

/** Moves an element under another parent, or to the root with `null`. */
export function moveElement(
  model: ArchitectureModel,
  id: string,
  newParentId: string | null,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult {
  const current = model.elements[id];
  if (!current) return fail('NOT_FOUND', `Element "${id}" does not exist.`);
  const viewpoint = lookup(current.viewpoint);
  if (!viewpoint) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${current.viewpoint}".`);

  if (newParentId === id || (newParentId && descendantsOf(model, id).some((d) => d.id === newParentId))) {
    return fail('PARENT_CYCLE', 'An element cannot be moved inside itself.');
  }
  const placement = checkPlacement(model, viewpoint, current.type, newParentId ?? undefined);
  if (placement) return placement;

  const next: ArchElement = { ...current };
  if (newParentId === null) delete next.parentId;
  else next.parentId = newParentId;
  return { ok: true, model: { ...model, elements: { ...model.elements, [id]: next } } };
}

/**
 * Removes an element, everything inside it, every copy of any of them, and every
 * relation that touched one. The ids come back so their views can go too.
 */
export function removeElement(
  model: ArchitectureModel,
  id: string,
): ArchResult<{ removedElementIds: string[]; removedRelationIds: string[]; removedStepCount: number }> {
  if (!model.elements[id]) return fail('NOT_FOUND', `Element "${id}" does not exist.`);

  const gone = removalClosure(model, id);
  const removedElementIds = [...gone];
  const removedRelationIds = Object.values(model.relations)
    .filter((r) => gone.has(r.sourceId) || gone.has(r.targetId))
    .map((r) => r.id);
  const goneRelations = new Set(removedRelationIds);

  const elements = Object.fromEntries(Object.entries(model.elements).filter(([k]) => !gone.has(k)));
  const relations = Object.fromEntries(
    Object.entries(model.relations).filter(([k]) => !goneRelations.has(k)),
  );
  // A story cannot mention who no longer exists: those messages go in the same step.
  const { scenarios, removed: removedStepCount } = withoutStepsOf(model.scenarios, gone);
  return { ok: true, model: { ...model, elements, relations, scenarios }, removedElementIds, removedRelationIds, removedStepCount };
}

export function addRelation(
  model: ArchitectureModel,
  input: NewRelation,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult<{ id: string }> {
  if (model.elements[input.id] || model.relations[input.id]) {
    return fail('DUPLICATE_ID', `Id "${input.id}" is already in use.`);
  }
  const viewpoint = lookup(input.viewpoint);
  if (!viewpoint) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${input.viewpoint}".`);
  if (!viewpoint.relationTypes[input.type]) {
    return fail('UNKNOWN_RELATION_TYPE', `Unknown relation type "${input.type}" in ${viewpoint.id}.`);
  }
  const source = model.elements[input.sourceId];
  const target = model.elements[input.targetId];
  if (!source || !target) {
    return fail('ENDPOINT_NOT_FOUND', 'Both ends of a relation must exist.');
  }
  if (source.id === target.id) return fail('SELF_RELATION', 'An element cannot relate to itself.');
  if (source.viewpoint !== viewpoint.id || target.viewpoint !== viewpoint.id) {
    return fail('VIEWPOINT_MISMATCH', 'Both ends must belong to the relation\'s viewpoint.');
  }

  const relation: ArchRelation = { ...input };
  return {
    ok: true,
    id: input.id,
    model: { ...model, relations: { ...model.relations, [input.id]: relation } },
  };
}

/**
 * Moves the ends of a relation, keeping what it says. Reversing it is moving
 * both. The new pair passes the same checks a new relation would.
 */
export function retargetRelation(
  model: ArchitectureModel,
  id: string,
  ends: { sourceId?: string; targetId?: string },
  lookup: ViewpointLookup = getViewpoint,
): ArchResult {
  const current = model.relations[id];
  if (!current) return fail('NOT_FOUND', `Relation "${id}" does not exist.`);
  const rest = Object.fromEntries(Object.entries(model.relations).filter(([k]) => k !== id));
  const moved = addRelation({ ...model, relations: rest }, { ...current, ...ends }, lookup);
  if (!moved.ok) return moved;
  return { ok: true, model: moved.model };
}

export function updateRelation(
  model: ArchitectureModel,
  id: string,
  patch: RelationPatch,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult {
  const current = model.relations[id];
  if (!current) return fail('NOT_FOUND', `Relation "${id}" does not exist.`);
  if (patch.type !== undefined) {
    const viewpoint = lookup(current.viewpoint);
    if (!viewpoint) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${current.viewpoint}".`);
    if (!viewpoint.relationTypes[patch.type]) {
      return fail('UNKNOWN_RELATION_TYPE', `Unknown relation type "${patch.type}".`);
    }
  }
  const next: ArchRelation = { ...current };
  for (const key of Object.keys(patch) as Array<keyof RelationPatch>) {
    const value = patch[key];
    if (value === undefined) {
      if (key !== 'type' && key !== 'label') delete (next as unknown as Record<string, unknown>)[key];
    } else {
      (next as unknown as Record<string, unknown>)[key] = value;
    }
  }
  return { ok: true, model: { ...model, relations: { ...model.relations, [id]: next } } };
}

export function removeRelation(model: ArchitectureModel, id: string): ArchResult {
  if (!model.relations[id]) return fail('NOT_FOUND', `Relation "${id}" does not exist.`);
  const relations = Object.fromEntries(Object.entries(model.relations).filter(([k]) => k !== id));
  return { ok: true, model: { ...model, relations } };
}

/**
 * Copies that would go with an element without being inside it, and the
 * environments they run in (for a confirmation message).
 */
export function instancesLostBy(model: ArchitectureModel, id: string): { count: number; environments: string[] } {
  const inside = new Set([id, ...descendantsOf(model, id).map((d) => d.id)]);
  const lost = [...removalClosure(model, id)].filter((e) => !inside.has(e)).map((e) => model.elements[e]).filter((e) => e?.instanceOf !== undefined);
  const environments = new Set(lost.map((e) => ancestorsOf(model, e.id).at(-1)?.name).filter((n): n is string => !!n));
  return { count: lost.length, environments: [...environments].sort((a, b) => a.localeCompare(b)) };
}

/** Relations that would disappear if the element were removed (for a confirmation message). */
export function relationsLostBy(model: ArchitectureModel, id: string): ArchRelation[] {
  const ids = removalClosure(model, id);
  return Object.values(model.relations).filter((r) => ids.has(r.sourceId) || ids.has(r.targetId));
}
