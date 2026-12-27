/**
 * The rules of object diagrams (UML 2.5 §9.8), applied to whichever model owns
 * them: the project's or a standalone file's (ADR-0001).
 *
 * An object points at its class, and its slots at that class's attributes (its
 * own or inherited), all by id: renaming either is seen at once.
 */
import type { IRAttribute, IRObjectInstance, SemanticModel } from '../core/domain/vfs/vfs.types';
import { followObjectClass } from './modelOps/lifelineSubject';

const ASSOCIATIONS = new Set(['ASSOCIATION', 'AGGREGATION', 'COMPOSITION']);

/** A class and everything it inherits from, the nearest first. */
export function lineageOf(model: SemanticModel, classifierId: string): string[] {
  const lineage = [classifierId];
  for (const at of lineage) {
    for (const r of Object.values(model.relations ?? {})) {
      if ((r.kind === 'GENERALIZATION' || r.kind === 'REALIZATION') && r.sourceId === at && !lineage.includes(r.targetId)) {
        lineage.push(r.targetId);
      }
    }
  }
  return lineage;
}

/** The attributes an instance of the class has a slot for, inherited ones first. */
export function slotAttributes(model: SemanticModel, classifierId: string | undefined): IRAttribute[] {
  if (!classifierId || !model.classes[classifierId]) return [];
  return lineageOf(model, classifierId)
    .reverse()
    .flatMap((id) => (model.classes[id] ?? model.interfaces[id])?.attributeIds ?? [])
    .map((id) => model.attributes[id])
    .filter((a): a is IRAttribute => !!a);
}

/** Only the slots its class has, and only those with a value. */
function fittingSlots(model: SemanticModel, classifierId: string | undefined, slots: Record<string, string>) {
  const known = new Set(slotAttributes(model, classifierId).map((a) => a.id));
  return Object.fromEntries(Object.entries(slots).filter(([id, value]) => known.has(id) && value.trim() !== ''));
}

export function applyCreateObject(
  model: SemanticModel,
  id: string,
  data: { name: string; classifierId?: string },
): void {
  model.objectInstances ??= {};
  model.objectInstances[id] = {
    id, kind: 'OBJECT_INSTANCE', name: data.name, slots: {},
    ...(data.classifierId && model.classes[data.classifierId] ? { classifierId: data.classifierId } : {}),
  };
  model.updatedAt = Date.now();
}

export function applyUpdateObject(
  model: SemanticModel,
  id: string,
  patch: { name?: string; classifierId?: string | null; slots?: Record<string, string> },
): void {
  const current = model.objectInstances?.[id];
  if (!current) return;
  const next: IRObjectInstance = { ...current };
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.classifierId === null) delete next.classifierId;
  else if (patch.classifierId && model.classes[patch.classifierId]) next.classifierId = patch.classifierId;
  if (patch.slots || next.classifierId !== current.classifierId) {
    next.slots = fittingSlots(model, next.classifierId, patch.slots ?? current.slots);
  }
  model.objectInstances![id] = next;
  if (next.classifierId !== current.classifierId) followObjectClass(model, id);
  model.updatedAt = Date.now();
}

/** Whether some association of their classes allows a link between the two. */
export function linkIsBacked(model: SemanticModel, firstId: string, secondId: string): boolean {
  const first = model.objectInstances?.[firstId]?.classifierId;
  const second = model.objectInstances?.[secondId]?.classifierId;
  // Without a class there is nothing to hold the link against.
  if (!first || !second) return true;
  const from = new Set(lineageOf(model, first));
  const to = new Set(lineageOf(model, second));
  return Object.values(model.relations ?? {}).some(
    (r) => ASSOCIATIONS.has(r.kind) &&
      ((from.has(r.sourceId) && to.has(r.targetId)) || (to.has(r.sourceId) && from.has(r.targetId))),
  );
}

/** A name for a new instance of a class: «customer», «customer2»… */
export function instanceName(model: SemanticModel, classifierId: string): string {
  const name = model.classes[classifierId]?.name ?? 'object';
  const base = name.charAt(0).toLowerCase() + name.slice(1);
  const taken = new Set(Object.values(model.objectInstances ?? {}).map((o) => o.name));
  let n = 1;
  while (taken.has(n === 1 ? base : `${base}${n}`)) n += 1;
  return n === 1 ? base : `${base}${n}`;
}
