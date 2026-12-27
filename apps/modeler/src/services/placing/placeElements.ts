/**
 * Puts elements that come from outside into a model. What the model already has
 * is the same element, used and not copied, and it only gains what it did not
 * say (ADR-0038).
 */
import type { IRClass, IREnum, IRInterface, IRObjectInstance, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { mergeElementsInto } from '../../store/model.store';
import { mergeStandaloneModel } from '../../utils/mergeStandaloneModel';

export interface Placement {
  /** Every incoming element and relation → the one of the model that it is. */
  ids: Map<string, string>;
  /** Incoming elements the model already had. */
  matched: Set<string>;
}

type Classifier = IRClass | IRInterface | IREnum;

export const classifiersOf = (model: SemanticModel): Classifier[] =>
  [...Object.values(model.classes), ...Object.values(model.interfaces), ...Object.values(model.enums)];

const members = (c: Classifier): number => (c.kind === 'ENUM' ? c.literals.length : (c.attributeIds?.length ?? 0) + c.operationIds.length);

/** Elements of these kinds are known by their name, when only one has it. */
const NAMED = [
  'dataTypes', 'actors', 'useCases', 'systemBoundaries', 'ucModules', 'components', 'nodes', 'artifacts', 'domainEntities',
] as const;

/** Not something an element gains: they say where it is, and the model has said that already. */
const PLACE = new Set(['packageName', 'parentComponentId', 'parentNodeId']);

/** The one classifier of the model this one is, if there is no doubt about it. */
function sameClassifier(existing: Classifier[], incoming: Classifier): Classifier | undefined {
  const found = existing.filter((c) => c.name === incoming.name
    && (!c.packageName || !incoming.packageName || c.packageName === incoming.packageName)
    // An enum cannot take the members of a class, nor the other way round.
    && ((c.kind === 'ENUM') === (incoming.kind === 'ENUM') || members(incoming) === 0));
  const exact = found.filter((c) => c.packageName === incoming.packageName);
  if (found.length === 1) return found[0];
  return exact.length === 1 ? exact[0] : undefined;
}

/** Pairs the members with the ones of the same name, or signature, that are already there. */
function pairMembers(target: SemanticModel, own: Classifier, from: SemanticModel, incoming: Classifier, ids: Map<string, string>): void {
  if (own.kind === 'ENUM' || incoming.kind === 'ENUM') return;
  const signature = (model: SemanticModel, id: string) => {
    const operation = model.operations[id];
    return operation && `${operation.name}/${operation.parameters.length}`;
  };
  const pair = (mine: string[], theirs: string[], key: (model: SemanticModel, id: string) => string | undefined) => {
    const known = new Map(mine.map((id) => [key(target, id), id]));
    for (const id of theirs) {
      const same = known.get(key(from, id));
      if (same) ids.set(id, same);
    }
  };
  pair(own.attributeIds ?? [], incoming.attributeIds ?? [], (model, id) => model.attributes[id]?.name);
  pair(own.operationIds, incoming.operationIds, signature);
}

function findSame(target: SemanticModel, from: SemanticModel, originalId: (id: string) => string): Placement {
  const ids = new Map<string, string>();
  const matched = new Set<string>();
  const used = new Set<string>();
  const same = (id: string, own: string) => { ids.set(id, own); matched.add(id); used.add(own); };

  const existing = classifiersOf(target);
  for (const incoming of classifiersOf(from)) {
    const free = existing.filter((c) => !used.has(c.id));
    const own = free.find((c) => c.id === originalId(incoming.id) && (c.kind === 'ENUM') === (incoming.kind === 'ENUM'))
      ?? sameClassifier(free, incoming);
    if (!own) continue;
    same(incoming.id, own.id);
    pairMembers(target, own, from, incoming, ids);
  }
  for (const key of NAMED) {
    const mine = (target[key] ?? {}) as Record<string, { id: string; name: string }>;
    for (const { id, name } of Object.values((from[key] ?? {}) as typeof mine)) {
      const called = Object.values(mine).filter((e) => e.name === name && name !== '' && !used.has(e.id));
      const own = mine[originalId(id)] ?? (called.length === 1 ? called[0] : undefined);
      if (own && !used.has(own.id)) same(id, own.id);
    }
  }
  // An object is known by its name and its class.
  const classOf = (object: IRObjectInstance) => (object.classifierId ? ids.get(object.classifierId) ?? object.classifierId : undefined);
  for (const object of Object.values(from.objectInstances ?? {})) {
    const own = target.objectInstances?.[originalId(object.id)] ?? Object.values(target.objectInstances ?? {})
      .find((o) => object.name && o.name === object.name && o.classifierId === classOf(object));
    if (own && !used.has(own.id)) same(object.id, own.id);
  }

  const lines = Object.values(target.relations);
  for (const relation of Object.values(from.relations)) {
    const [sourceId, targetId] = [ids.get(relation.sourceId), ids.get(relation.targetId)];
    // Two equal lines stay two lines.
    const own = sourceId && targetId && lines.find((r) => !used.has(r.id) && r.kind === relation.kind
      && r.sourceId === sourceId && r.targetId === targetId && (r.name ?? '') === (relation.name ?? ''));
    if (own) { ids.set(relation.id, own.id); used.add(own.id); }
  }
  return { ids, matched };
}

type Collections = Record<string, Record<string, Record<string, unknown>>>;

/** What an element already there did not say. */
function gain(own: Record<string, unknown>, incoming: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(incoming)) {
    if (PLACE.has(key)) continue;
    if (key === 'attributeIds' || key === 'operationIds') {
      const mine = (own[key] ??= []) as string[];
      mine.push(...(value as string[]).filter((id) => !mine.includes(id)));
    } else if (key === 'literals') {
      const mine = own.literals as IREnum['literals'];
      const names = new Set(mine.map((l) => l.name));
      mine.push(...(value as IREnum['literals']).filter((l) => !names.has(l.name)));
    } else if (own[key] === undefined) own[key] = value;
  }
}

/**
 * Call inside one commit; `target` is changed in place. `originalId` gives the
 * id an element had where it comes from: one that left this same model is found by it.
 */
export function placeElements(target: SemanticModel, from: SemanticModel, originalId: (id: string) => string = (id) => id): Placement {
  const { ids, matched } = findSame(target, from, originalId);
  const { elements, packageNames, idMap, shared } = mergeStandaloneModel(from, null, undefined, target, ids);
  for (const [collection, incoming] of Object.entries(shared as Collections)) {
    const own = (target as unknown as Collections)[collection];
    for (const [id, element] of Object.entries(incoming)) {
      if (collection !== 'packages' && own[id]) gain(own[id], element);
    }
  }
  mergeElementsInto(target, elements, packageNames);
  return { ids: idMap, matched };
}
