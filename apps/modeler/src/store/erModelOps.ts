/**
 * ER mutations shared by both store surfaces (ADR-0001).
 *
 * Same pattern as activityModelOps: pure functions that mutate the model they
 * are given; `model.store` wraps them in `withUndo`, `standaloneModelOps` in
 * `update`. Ownership of attributes has a single source of truth
 * (`owner.attributeIds`); the inverse index is computed, never stored.
 *
 * Participations are ordinary IRRelations of kind ER_PARTICIPATION with
 * `sourceId = relationshipId` and `targetId = entityId`, so the canvas keeps
 * drawing, selecting and cascade-deleting them like any other edge.
 */
import type {
  ErCardinality,
  IRErAttribute,
  IRErEntity,
  IRErRelationship,
  IRRelation,
  SemanticModel,
} from '../core/domain/vfs/vfs.types';
import { isValidErCardinality } from '../core/domain/er/erCardinality';

// ─── Queries ─────────────────────────────────────────────────────────────────

/** Participation relations of a relationship, in insertion order. */
export function getErParticipations(model: SemanticModel, relationshipId: string): IRRelation[] {
  return Object.values(model.relations ?? {}).filter(
    (r) => r.kind === 'ER_PARTICIPATION' && r.sourceId === relationshipId,
  );
}

/** attributeId → ownerId (entity, relationship, or composite attribute). */
export function buildErAttributeOwnerIndex(model: SemanticModel): Map<string, string> {
  const index = new Map<string, string>();
  const add = (ownerId: string, ids: readonly string[] | undefined) => {
    for (const attrId of ids ?? []) index.set(attrId, ownerId);
  };
  for (const e of Object.values(model.erEntities ?? {})) add(e.id, e.attributeIds);
  for (const r of Object.values(model.erRelationships ?? {})) add(r.id, r.attributeIds);
  for (const a of Object.values(model.erAttributes ?? {})) add(a.id, a.attributeIds);
  return index;
}

/** `rootId` plus every descendant attribute (composites), as the delete cascade removes them. */
function collectAttributeTree(model: SemanticModel, attributeIds: readonly string[] | undefined, out: Set<string>) {
  for (const attrId of attributeIds ?? []) {
    if (out.has(attrId)) continue;
    out.add(attrId);
    collectAttributeTree(model, model.erAttributes?.[attrId]?.attributeIds, out);
  }
}

/**
 * Ids removed from the model's ER element collections when `id` is deleted:
 * the element itself plus all its (nested) attributes. Exposed so callers that
 * also prune ViewNodes ("Delete from Model") know the full set.
 */
export function erDeleteCascadeIds(model: SemanticModel, id: string): Set<string> {
  const ids = new Set<string>();
  if (model.erEntities?.[id]) {
    ids.add(id);
    collectAttributeTree(model, model.erEntities[id].attributeIds, ids);
  } else if (model.erRelationships?.[id]) {
    ids.add(id);
    collectAttributeTree(model, model.erRelationships[id].attributeIds, ids);
  } else if (model.erAttributes?.[id]) {
    ids.add(id);
    collectAttributeTree(model, model.erAttributes[id].attributeIds, ids);
  } else if (model.erSpecializations?.[id]) {
    ids.add(id);
  }
  return ids;
}

function removeRelationsTouching(model: SemanticModel, ids: Set<string>) {
  for (const [relId, rel] of Object.entries(model.relations ?? {})) {
    if (ids.has(rel.sourceId) || ids.has(rel.targetId)) delete model.relations[relId];
  }
}

function removeFromOwner(model: SemanticModel, attributeId: string) {
  const ownerId = buildErAttributeOwnerIndex(model).get(attributeId);
  if (!ownerId) return;
  const owner = model.erEntities?.[ownerId] ?? model.erRelationships?.[ownerId] ?? model.erAttributes?.[ownerId];
  if (owner?.attributeIds) owner.attributeIds = owner.attributeIds.filter((a) => a !== attributeId);
}

function purge(model: SemanticModel, ids: Set<string>) {
  for (const id of ids) {
    delete model.erEntities?.[id];
    delete model.erRelationships?.[id];
    delete model.erAttributes?.[id];
    delete model.erSpecializations?.[id];
  }
  removeRelationsTouching(model, ids);
}

// ─── Entities ────────────────────────────────────────────────────────────────

export function applyCreateErEntity(
  model: SemanticModel,
  id: string,
  data: Omit<IRErEntity, 'id' | 'kind' | 'attributeIds'> & { attributeIds?: string[] },
): void {
  model.erEntities ??= {};
  model.erEntities[id] = { ...data, attributeIds: data.attributeIds ?? [], id, kind: 'ER_ENTITY' };
  model.updatedAt = Date.now();
}

export function applyUpdateErEntity(model: SemanticModel, id: string, patch: Partial<IRErEntity>): void {
  const current = model.erEntities?.[id];
  if (!current) return;
  model.erEntities![id] = { ...current, ...patch, id, kind: 'ER_ENTITY' };
  model.updatedAt = Date.now();
}

/** Takes the entity's attributes and every participation that touches it. */
export function applyDeleteErEntity(model: SemanticModel, id: string): void {
  if (!model.erEntities?.[id]) return;
  purge(model, erDeleteCascadeIds(model, id));
  model.updatedAt = Date.now();
}

// ─── Relationships ───────────────────────────────────────────────────────────

export function applyCreateErRelationship(
  model: SemanticModel,
  id: string,
  data: Omit<IRErRelationship, 'id' | 'kind' | 'attributeIds'> & { attributeIds?: string[] },
): void {
  model.erRelationships ??= {};
  model.erRelationships[id] = { ...data, attributeIds: data.attributeIds ?? [], id, kind: 'ER_RELATIONSHIP' };
  model.updatedAt = Date.now();
}

export function applyUpdateErRelationship(model: SemanticModel, id: string, patch: Partial<IRErRelationship>): void {
  const current = model.erRelationships?.[id];
  if (!current) return;
  model.erRelationships![id] = { ...current, ...patch, id, kind: 'ER_RELATIONSHIP' };
  model.updatedAt = Date.now();
}

/** Takes the relationship's attributes and its participations; the entities survive. */
export function applyDeleteErRelationship(model: SemanticModel, id: string): void {
  if (!model.erRelationships?.[id]) return;
  purge(model, erDeleteCascadeIds(model, id));
  model.updatedAt = Date.now();
}

// ─── Attributes ──────────────────────────────────────────────────────────────

/** Appends a new attribute to the end of `ownerId.attributeIds`. No-op if the owner is missing. */
export function applyAddErAttribute(
  model: SemanticModel,
  ownerId: string,
  id: string,
  data: Omit<IRErAttribute, 'id' | 'kind'>,
): void {
  const owner = model.erEntities?.[ownerId] ?? model.erRelationships?.[ownerId] ?? model.erAttributes?.[ownerId];
  if (!owner) return;
  model.erAttributes ??= {};
  model.erAttributes[id] = { ...data, id, kind: 'ER_ATTRIBUTE' };
  owner.attributeIds = [...(owner.attributeIds ?? []), id];
  model.updatedAt = Date.now();
}

export function applyUpdateErAttribute(model: SemanticModel, id: string, patch: Partial<IRErAttribute>): void {
  const current = model.erAttributes?.[id];
  if (!current) return;
  model.erAttributes![id] = { ...current, ...patch, id, kind: 'ER_ATTRIBUTE' };
  model.updatedAt = Date.now();
}

/** Removes the attribute, its sub-attributes, and its slot in the owner. */
export function applyDeleteErAttribute(model: SemanticModel, id: string): void {
  if (!model.erAttributes?.[id]) return;
  const ids = erDeleteCascadeIds(model, id);
  removeFromOwner(model, id);
  purge(model, ids);
  model.updatedAt = Date.now();
}

export interface ErAttributeInput extends Partial<Omit<IRErAttribute, 'kind'>> {
  name: string;
}

/**
 * Replaces the *direct* attribute list of an owner (modal save): inputs with a
 * known id are updated and keep their sub-attributes, inputs without one are
 * created with `genId()`, and attributes no longer listed are deleted (cascading
 * into their own sub-attributes). Order follows `inputs`.
 */
export function applySetErAttributes(
  model: SemanticModel,
  ownerId: string,
  inputs: readonly ErAttributeInput[],
  genId: () => string,
): void {
  const owner = model.erEntities?.[ownerId] ?? model.erRelationships?.[ownerId] ?? model.erAttributes?.[ownerId];
  if (!owner) return;
  model.erAttributes ??= {};

  const previous = new Set(owner.attributeIds ?? []);
  const nextIds: string[] = [];
  for (const input of inputs) {
    const existing = input.id && previous.has(input.id) ? model.erAttributes[input.id] : undefined;
    if (existing) {
      model.erAttributes[existing.id] = { ...existing, ...input, id: existing.id, kind: 'ER_ATTRIBUTE', attributeIds: existing.attributeIds };
      nextIds.push(existing.id);
    } else {
      const id = genId();
      model.erAttributes[id] = { ...input, id, kind: 'ER_ATTRIBUTE' };
      nextIds.push(id);
    }
  }
  const keep = new Set(nextIds);
  const removed = new Set<string>();
  for (const oldId of previous) {
    if (!keep.has(oldId)) {
      removed.add(oldId);
      collectAttributeTree(model, model.erAttributes[oldId]?.attributeIds, removed);
    }
  }
  owner.attributeIds = nextIds;
  purge(model, removed);
  model.updatedAt = Date.now();
}

// ─── Participations ──────────────────────────────────────────────────────────

/**
 * Links a relationship to an entity. Direction is normalised: source is always
 * the relationship, target the entity. Rejected (no-op) when either end is
 * missing or the cardinality is invalid.
 */
export function applyCreateErParticipation(
  model: SemanticModel,
  id: string,
  relationshipId: string,
  entityId: string,
  cardinality: ErCardinality,
  role?: string,
): void {
  // Normalización (plan F2): si el llamador pasó los extremos al revés
  // (entidad, relación) se intercambian; la fuente siempre es la relación.
  if (model.erEntities?.[relationshipId] && model.erRelationships?.[entityId]) {
    [relationshipId, entityId] = [entityId, relationshipId];
  }
  if (!model.erRelationships?.[relationshipId] || !model.erEntities?.[entityId]) return;
  if (!isValidErCardinality(cardinality)) return;
  model.relations[id] = {
    id,
    kind: 'ER_PARTICIPATION',
    sourceId: relationshipId,
    targetId: entityId,
    erParticipation: { min: cardinality.min, max: cardinality.max, ...(role ? { role } : {}) },
  };
  model.updatedAt = Date.now();
}

export function applyUpdateErParticipation(
  model: SemanticModel,
  id: string,
  patch: { cardinality?: ErCardinality; role?: string },
): void {
  const rel = model.relations?.[id];
  if (!rel || rel.kind !== 'ER_PARTICIPATION') return;
  if (patch.cardinality && !isValidErCardinality(patch.cardinality)) return;
  // Una participación sin `erParticipation` (dato importado o corrupto) se
  // puede reparar dándole cardinalidad; sin ella no hay nada que conservar.
  const card = patch.cardinality ?? rel.erParticipation;
  if (!card) return;
  const role = 'role' in patch ? patch.role : rel.erParticipation?.role;
  rel.erParticipation = { min: card.min, max: card.max, ...(role ? { role } : {}) };
  model.updatedAt = Date.now();
}

/**
 * Deletes whichever ER element `id` is (entity, relationship, attribute or
 * specialization) with its cascade; returns every id removed so the caller can
 * prune the ViewNodes. No-op (empty set) for ids that are not ER elements.
 */
export function applyDeleteErElement(model: SemanticModel, id: string): Set<string> {
  const ids = erDeleteCascadeIds(model, id);
  if (ids.size === 0) return ids;
  if (model.erAttributes?.[id]) removeFromOwner(model, id);
  purge(model, ids);
  model.updatedAt = Date.now();
  return ids;
}

// ─── Specializations (EER / ISA, plan F18) ───────────────────────────────────
// A specialization is a node; its links are IRRelations with
// `sourceId = specializationId` and `targetId = entityId`:
// ER_ISA_SUPER (exactly one) and ER_ISA_SUB (one or more).

export type ErIsaRole = 'SUPER' | 'SUB';

export function getErIsaLinks(model: SemanticModel, specializationId: string): IRRelation[] {
  return Object.values(model.relations ?? {}).filter(
    (r) => (r.kind === 'ER_ISA_SUPER' || r.kind === 'ER_ISA_SUB') && r.sourceId === specializationId,
  );
}

/** Direct and indirect supertypes of an entity (cycle-safe). */
export function getErSupertypes(model: SemanticModel, entityId: string): Set<string> {
  const out = new Set<string>();
  const relations = Object.values(model.relations ?? {});
  const queue = [entityId];
  while (queue.length) {
    const current = queue.pop()!;
    for (const sub of relations) {
      if (sub.kind !== 'ER_ISA_SUB' || sub.targetId !== current) continue;
      for (const sup of relations) {
        if (sup.kind !== 'ER_ISA_SUPER' || sup.sourceId !== sub.sourceId || out.has(sup.targetId)) continue;
        out.add(sup.targetId);
        queue.push(sup.targetId);
      }
    }
  }
  return out;
}

export type ErIsaRejection = 'MISSING' | 'DUPLICATE' | 'SECOND_SUPERTYPE' | 'CYCLE';

/**
 * Why `entityId` can't join the specialization with `role`, or null if it can.
 * Rules: one supertype; the entity appears once per specialization; no entity
 * may end up being its own ancestor.
 */
export function checkErIsaLink(
  model: SemanticModel,
  specializationId: string,
  entityId: string,
  role: ErIsaRole,
): ErIsaRejection | null {
  if (!model.erSpecializations?.[specializationId] || !model.erEntities?.[entityId]) return 'MISSING';
  const links = getErIsaLinks(model, specializationId);
  if (links.some((l) => l.targetId === entityId)) return 'DUPLICATE';
  if (role === 'SUPER') {
    if (links.some((l) => l.kind === 'ER_ISA_SUPER')) return 'SECOND_SUPERTYPE';
    // The new supertype must not descend from any of the existing subtypes.
    const ancestors = getErSupertypes(model, entityId);
    if (links.some((l) => ancestors.has(l.targetId))) return 'CYCLE';
  } else {
    const parent = links.find((l) => l.kind === 'ER_ISA_SUPER')?.targetId;
    if (parent && getErSupertypes(model, parent).has(entityId)) return 'CYCLE';
  }
  return null;
}

export function applyCreateErSpecialization(
  model: SemanticModel,
  id: string,
  data: { name?: string; isDisjoint?: boolean; isTotal?: boolean; isExternal?: boolean } = {},
): void {
  model.erSpecializations ??= {};
  model.erSpecializations[id] = {
    id, kind: 'ER_SPECIALIZATION', name: data.name ?? 'ISA',
    isDisjoint: data.isDisjoint ?? true, isTotal: data.isTotal ?? false,
    ...(data.isExternal ? { isExternal: true } : {}),
  };
  model.updatedAt = Date.now();
}

export function applyUpdateErSpecialization(
  model: SemanticModel,
  id: string,
  patch: { isDisjoint?: boolean; isTotal?: boolean },
): void {
  const current = model.erSpecializations?.[id];
  if (!current) return;
  model.erSpecializations![id] = { ...current, ...patch, id, kind: 'ER_SPECIALIZATION' };
  model.updatedAt = Date.now();
}

/** No-op when the link would break a rule (see checkErIsaLink). */
export function applyCreateErIsaLink(
  model: SemanticModel,
  id: string,
  specializationId: string,
  entityId: string,
  role: ErIsaRole,
): void {
  if (checkErIsaLink(model, specializationId, entityId, role)) return;
  model.relations[id] = {
    id,
    kind: role === 'SUPER' ? 'ER_ISA_SUPER' : 'ER_ISA_SUB',
    sourceId: specializationId,
    targetId: entityId,
  };
  model.updatedAt = Date.now();
}

