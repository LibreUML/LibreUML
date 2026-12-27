/**
 * mergeStandaloneModel — folds a standalone diagram's private SemanticModel back
 * into the shared project model ("Add to Project").
 *
 * Type-complete by construction: every element id in the local model is mapped to
 * a fresh UUID, then the *serialized* model is token-replaced. Because a UUID is a
 * unique quoted token, this rewrites EVERY cross-reference (attributeIds,
 * sourceLifelineId, coveredLifelineIds, operands[].messageIds, sourceId/targetId…)
 * without the function needing to know each IR type's schema — so it works for
 * class, use-case, sequence, domain and any future diagram type alike.
 *
 * Pure (no stores): returns the remapped element collections to merge into the
 * global model plus the remapped DiagramView. The caller owns the store writes.
 */
import type { SemanticModel, DiagramView } from '../core/domain/vfs/vfs.types';
import { packageAt } from '../core/domain/vfs/packages';

/** Every id-keyed element collection on SemanticModel. */
export const MODEL_ELEMENT_COLLECTIONS = [
  'packages', 'classes', 'interfaces', 'enums', 'dataTypes', 'attributes', 'operations',
  'actors', 'useCases', 'systemBoundaries', 'ucModules', 'domainEntities', 'domainAttributes',
  'activities', 'activityNodes', 'activityPartitions', 'stateMachines', 'stateVertices', 'objectInstances', 'components', 'nodes', 'artifacts',
  'lifelines', 'messages', 'activations', 'interactionFragments', 'stateInvariants',
  'interactionUses', 'gates', 'generalOrderings', 'timeConstraints', 'coregions', 'continuations', 'relations',
  'erEntities', 'erAttributes', 'erRelationships', 'erSpecializations',
  'archElements', 'archRelations', 'archScenarios',
] as const;

type CollectionKey = (typeof MODEL_ELEMENT_COLLECTIONS)[number];

export interface MergeStandaloneResult {
  /** Remapped element collections to merge into the global model. */
  elements: Partial<SemanticModel>;
  /** Package name strings to fold in (not id-based). */
  packageNames: string[];
  /** DiagramView with node.elementId / edge.relationId pointed at the new ids. */
  view: DiagramView | null;
  /** old element id → new global id. */
  idMap: Map<string, string>;
  /** Number of model elements merged. */
  mergedCount: number;
  /** Remapped elements that `into` already has, and so are not in `elements`. */
  shared: Partial<SemanticModel>;
}

/** Changes every id that stands alone between quotes, in one pass over the text. */
function replaceIds(json: string, idMap: ReadonlyMap<string, string>): string {
  return json.replace(/"((?:[^"\\]|\\.)*)"/g, (all, text: string) => {
    const own = idMap.get(text);
    if (own !== undefined) return `"${own}"`;
    // The line keys of an architecture view.
    const line = text.startsWith('rel:') ? idMap.get(text.slice(4)) : undefined;
    return line === undefined ? all : `"rel:${line}"`;
  });
}

export function mergeStandaloneModel(
  localModel: SemanticModel,
  view: DiagramView | null,
  newId: () => string = () => crypto.randomUUID(),
  into?: SemanticModel,
  known: ReadonlyMap<string, string> = new Map(),
): MergeStandaloneResult {
  // 1. Map every element id (across all collections) to a fresh UUID.
  //    What is known to be in the project already, and any package of a path it
  //    has, is that same element.
  const idMap = new Map(known);
  const shared = new Set(known.values());
  for (const { id, name } of Object.values(localModel.packages ?? {})) {
    const own = packageAt(into, name);
    if (own) {
      idMap.set(id, own.id);
      shared.add(own.id);
    }
  }
  for (const key of MODEL_ELEMENT_COLLECTIONS) {
    const coll = localModel[key as CollectionKey] as Record<string, unknown> | undefined;
    if (!coll) continue;
    for (const id of Object.keys(coll)) {
      if (!idMap.has(id)) idMap.set(id, newId());
    }
  }

  // 2. Token-replace each old id (as a quoted JSON token) with its new id. Quoting
  //    avoids accidental substring hits inside names; UUIDs never overlap.
  const remapped = JSON.parse(replaceIds(JSON.stringify(localModel), idMap)) as SemanticModel;

  // 3. Pull out the remapped element collections, apart from what is already there.
  const elements: Partial<SemanticModel> = {};
  const already: Partial<SemanticModel> = {};
  const put = (to: Partial<SemanticModel>, key: string, entries: [string, unknown][]) => {
    if (entries.length > 0) (to as Record<string, unknown>)[key] = Object.fromEntries(entries);
  };
  for (const key of MODEL_ELEMENT_COLLECTIONS) {
    const entries = Object.entries(remapped[key as CollectionKey] ?? {});
    put(elements, key, entries.filter(([id]) => !shared.has(id)));
    put(already, key, entries.filter(([id]) => shared.has(id)));
  }

  if (localModel.archLanguage) elements.archLanguage = localModel.archLanguage;

  // 4. Remap the DiagramView references with the same map.
  return {
    elements,
    packageNames: localModel.packageNames ?? [],
    view: view ? remapView(view, idMap) : null,
    idMap,
    mergedCount: idMap.size - shared.size,
    shared: already,
  };
}

/**
 * The same token replacement for a view, which also names elements in keys
 * (what an architecture diagram hides) and inside line keys (`rel:<id>`).
 */
export function remapView(view: DiagramView, idMap: ReadonlyMap<string, string>): DiagramView {
  let json = replaceIds(JSON.stringify(view), idMap);
  // Summary and step lines are named after their two ends.
  json = json.replace(/"(agg|step):([^">]+)>([^"]+)"/g, (_all, kind, from, to) =>
    `"${kind}:${idMap.get(from) ?? from}>${idMap.get(to) ?? to}"`);
  return JSON.parse(json) as DiagramView;
}
