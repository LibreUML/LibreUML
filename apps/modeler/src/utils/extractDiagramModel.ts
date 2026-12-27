/**
 * The part of a model one diagram needs, for exporting that diagram alone.
 *
 * Schema-agnostic on purpose, like mergeStandaloneModel: it follows ids, so a
 * diagram type gets a complete export without being listed here by hand.
 */
import type { DiagramView, SemanticModel } from '../core/domain/vfs/vfs.types';
import { MODEL_ELEMENT_COLLECTIONS } from './mergeStandaloneModel';
import { lineageOf } from '../store/objectModelOps';

type Entry = Record<string, unknown>;

/** These list their members; following that would pull in all a package holds. */
const MEMBER_LISTS = new Set(['packages', 'systemBoundaries', 'ucModules']);

/** A field saying that the entry is part of, or hangs from, another element. */
const BELONGS_TO = [
  'activityId', 'lifelineId', 'sourceLifelineId', 'targetLifelineId', 'coveredLifelineIds',
  'ownerFragmentId', 'beforeMessageId', 'fromMessageId', 'parentStateId',
  'parentNodeId', 'parentComponentId',
];

/** A reference to a class left out of the export would point nowhere. */
function withoutOutsideRefs(entry: Entry, included: Set<string>): Entry {
  const refs = entry.typeRefs as Record<string, string> | undefined;
  if (!refs || Object.values(refs).every((id) => included.has(id))) return entry;
  const kept = Object.entries(refs).filter(([, id]) => included.has(id));
  const { typeRefs: _dropped, ...rest } = entry;
  return kept.length > 0 ? { ...rest, typeRefs: Object.fromEntries(kept) } : rest;
}

export function extractDiagramModel(view: DiagramView, model: SemanticModel): SemanticModel {
  const source = model as unknown as Record<string, Record<string, Entry> | undefined>;
  const index = new Map<string, { collection: string; entry: Entry }>();
  for (const collection of MODEL_ELEMENT_COLLECTIONS) {
    for (const [id, entry] of Object.entries(source[collection] ?? {})) {
      index.set(id, { collection, entry: entry as Entry });
    }
  }

  const included = new Set<string>();
  const queue: string[] = [];
  const include = (id: string) => {
    if (included.has(id) || !index.has(id)) return;
    included.add(id);
    queue.push(id);
  };
  /** Every id an included value names. A type mentions classes without owning them. */
  const follow = (value: unknown) => {
    if (typeof value === 'string') include(value);
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) if (key !== 'typeRefs') follow(inner);
    }
  };

  // What the diagram shows — and, for architecture, what it opens and hides.
  view.nodes.forEach((n) => include(n.elementId));
  view.edges.forEach((e) => include(e.relationId.replace(/^rel:/, '')));
  if (view.archScopeId) include(view.archScopeId);
  if (view.archScenarioId) include(view.archScenarioId);
  Object.keys(view.archHidden ?? {}).forEach(include);
  view.archOnly?.forEach(include);

  /** The drawn element an architecture element shows up as, itself or above it. */
  const standsFor = (id: unknown): string | undefined => {
    for (let at = id as string | undefined; at; at = source.archElements?.[at]?.parentId as string | undefined) {
      if (included.has(at)) return at;
    }
    return undefined;
  };

  let grew = true;
  while (grew) {
    while (queue.length > 0) {
      const { collection, entry } = index.get(queue.pop()!)!;
      if (!MEMBER_LISTS.has(collection)) follow(entry);
      // An object has the slots its class inherits, so the parents travel too.
      if (collection === 'objectInstances' && entry.classifierId) {
        lineageOf(model, entry.classifierId as string).forEach(include);
      }
    }
    const before = included.size;
    for (const [id, { collection, entry }] of index) {
      if (included.has(id)) continue;
      if (collection === 'relations') {
        if (included.has(entry.sourceId as string) && included.has(entry.targetId as string)) include(id);
      } else if (collection === 'archRelations') {
        // A line between two boxes may stand for a relation between their insides.
        const from = standsFor(entry.sourceId);
        const to = standsFor(entry.targetId);
        if (from && to && from !== to) include(id);
      } else if (BELONGS_TO.some((key) => [entry[key]].flat().some((v) => included.has(v as string)))) {
        include(id);
      }
    }
    grew = included.size > before;
  }

  const partial: Record<string, unknown> = {
    id: model.id, name: 'Diagram Snapshot', version: model.version,
    createdAt: Date.now(), updatedAt: Date.now(),
  };
  if (model.schemaVersion !== undefined) partial.schemaVersion = model.schemaVersion;
  if (model.archLanguage) partial.archLanguage = model.archLanguage;
  for (const collection of ['packages', 'classes', 'interfaces', 'enums', 'dataTypes', 'attributes', 'operations', 'relations']) {
    partial[collection] = {};
  }
  for (const id of included) {
    const { collection, entry } = index.get(id)!;
    ((partial[collection] ??= {}) as Record<string, Entry>)[id] = withoutOutsideRefs(entry, included);
  }
  const packageNames = [...new Set(
    [...included].map((id) => index.get(id)!.entry.packageName).filter((n): n is string => typeof n === 'string' && !!n),
  )];
  if (packageNames.length > 0) partial.packageNames = packageNames;
  return partial as unknown as SemanticModel;
}
