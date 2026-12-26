/**
 * The project's semantic model. What can be done to it lives in ./modelOps,
 * shared with standalone files; here are the store itself and the operations
 * that only a project has.
 */
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { withUndo } from '../core/undo/undoBridge';
import type { SemanticModel, IRRelation } from '../core/domain/vfs/vfs.types';
import { migrateModel } from './migrations/schema';
import { buildModelOps, type ModelOperations } from './modelOps';

/**
 * Backfills absent collections. This is the cheap guard, not the migration
 * pipeline: it can only handle "a collection is missing", never a change in the
 * shape of data that is present. Real format changes live in
 * `migrations/schema.ts` (ADR-0012), which `loadModel` runs first.
 */
function normalize(m: SemanticModel): SemanticModel {
  m.enums           = m.enums           ?? {};
  m.dataTypes       = m.dataTypes       ?? {};
  m.actors          = m.actors          ?? {};
  m.useCases        = m.useCases        ?? {};
  m.activities         = m.activities         ?? {};
  m.activityNodes      = m.activityNodes      ?? {};
  m.activityPartitions = m.activityPartitions ?? {};
  m.objectInstances = m.objectInstances ?? {};
  m.components      = m.components      ?? {};
  m.nodes           = m.nodes           ?? {};
  m.artifacts       = m.artifacts       ?? {};
  m.packageNames    = m.packageNames    ?? [];
  m.lifelines           = m.lifelines           ?? {};
  m.messages            = m.messages            ?? {};
  m.activations         = m.activations         ?? {};
  m.interactionFragments = m.interactionFragments ?? {};
  m.stateInvariants     = m.stateInvariants     ?? {};
  m.interactionUses     = m.interactionUses     ?? {};
  m.gates               = m.gates               ?? {};
  if (m.domainEntities  !== undefined) m.domainEntities  = m.domainEntities  ?? {};
  if (m.domainAttributes !== undefined) m.domainAttributes = m.domainAttributes ?? {};
  return m;
}

export interface ModelStoreState extends ModelOperations {
  model: SemanticModel | null;

  initModel: (domainModelId: string) => void;
  loadModel: (model: SemanticModel) => void;
  resetModel: () => void;

  integrateExternalElement: (elementId: string) => void;
  untrackElement: (elementId: string) => void;
  /**
   * Bulk-merges remapped element collections into the global model (Add to
   * Project). Ids are pre-remapped to fresh UUIDs by mergeStandaloneModel, so a
   * shallow spread per collection cannot collide. One undo entry.
   */
  mergeModelElements: (elements: Partial<SemanticModel>, packageNames?: string[]) => void;
}

export type ModelStore = ModelStoreState;

/** Adds element collections to a model, in place (an Immer draft). */
export function mergeElementsInto(
  target: SemanticModel,
  elements: Partial<SemanticModel>,
  packageNames?: string[],
): void {
  const model = target as unknown as Record<string, Record<string, unknown>>;
  // An architecture arriving where there was none keeps the language it was drawn in.
  if (
    !target.archLanguage &&
    Object.keys(target.archElements ?? {}).length === 0 &&
    Object.keys(elements.archElements ?? {}).length > 0
  ) {
    target.archLanguage = elements.archLanguage ?? 'en';
  }
  for (const [key, incoming] of Object.entries(elements)) {
    if (!incoming || typeof incoming !== 'object') continue;
    model[key] = { ...(model[key] ?? {}), ...(incoming as Record<string, unknown>) };
  }
  if (packageNames?.length) {
    if (!target.packageNames) target.packageNames = [];
    for (const p of packageNames) {
      if (p && !target.packageNames.includes(p)) target.packageNames.push(p);
    }
  }
  target.updatedAt = Date.now();
}

export const useModelStore = create<ModelStoreState>()(
  immer((set) => ({
    model: null,

    initModel: (domainModelId) =>
      set((state) => {
        const now = Date.now();
        state.model = {
          id: domainModelId,
          name: 'Domain Model',
          version: '1.0.0',
          packages: {},
          classes: {},
          interfaces: {},
          enums: {},
          dataTypes: {},
          attributes: {},
          operations: {},
          actors: {},
          useCases: {},
          activityNodes: {},
          objectInstances: {},
          components: {},
          nodes: {},
          artifacts: {},
          lifelines: {},
          messages: {},
          activations: {},
          interactionFragments: {},
          stateInvariants: {},
          interactionUses: {},
          gates: {},
          generalOrderings: {},
          timeConstraints: {},
          coregions: {},
          continuations: {},
          relations: {},
          packageNames: [],
          createdAt: now,
          updatedAt: now,
        };
      }),

    loadModel: (model) =>
      set((state) => {
        // Migrate before normalizing: the pipeline reshapes data that is
        // present, normalize only backfills what is absent (ADR-0012).
        state.model = normalize(migrateModel(model));
      }),

    resetModel: () =>
      set((state) => {
        state.model = null;
      }),

    ...buildModelOps({
      commit: (label, apply) =>
        withUndo('model', label, 'global', (draft) => {
          if (draft.model) apply(draft.model);
        }),
      read: (): SemanticModel | null => useModelStore.getState().model,
    }),

    integrateExternalElement: (elementId) =>
      withUndo('model', 'Integrate External Element', 'global', (draft) => {
        if (!draft.model) return;
        const cls = draft.model.classes[elementId];
        const iface = draft.model.interfaces[elementId];
        const enm = draft.model.enums[elementId];
        if (cls) {
          draft.model.classes[elementId].isExternal = undefined;
        } else if (iface) {
          draft.model.interfaces[elementId].isExternal = undefined;
        } else if (enm) {
          draft.model.enums[elementId].isExternal = undefined;
        } else {
          return;
        }
        for (const rel of Object.values(draft.model.relations) as IRRelation[]) {
          if (rel.sourceId === elementId || rel.targetId === elementId) {
            draft.model.relations[rel.id].isExternal = undefined;
          }
        }
        draft.model.updatedAt = Date.now();
      }),

    untrackElement: (elementId) =>
      withUndo('model', 'Untrack Element', 'global', (draft) => {
        if (!draft.model) return;
        const cls = draft.model.classes[elementId];
        const iface = draft.model.interfaces[elementId];
        const enm = draft.model.enums[elementId];
        if (cls) {
          draft.model.classes[elementId].isExternal = true;
        } else if (iface) {
          draft.model.interfaces[elementId].isExternal = true;
        } else if (enm) {
          draft.model.enums[elementId].isExternal = true;
        } else {
          return;
        }
        draft.model.updatedAt = Date.now();
      }),

    mergeModelElements: (elements, packageNames) =>
      withUndo('model', 'Add to Project', 'global', (draft) => {
        if (draft.model) mergeElementsInto(draft.model, elements, packageNames);
      }),
  }))
);
