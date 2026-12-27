import { produceWithPatches } from 'immer';
import type { StoreDrafts, StoreKey, StoreMutation, StorePatchSet } from './types';
import type { UndoManager } from './UndoManager';
import { applyDerivedChanges, filesToSettle, settleFiles } from './derivedChanges';

export interface TransactionSpec {
  label: string;
  scope: string;
  mutations: StoreMutation[];
  affectedElementIds?: string[];
}

export function undoTransaction(
  spec: TransactionSpec,
  manager: UndoManager,
  stores: Record<StoreKey, { getState: () => unknown; setState: (s: unknown) => void }>,
): void {
  const patchSets: StorePatchSet[] = [];
  const modelBefore = stores.model.getState();

  for (const mutation of spec.mutations) {
    const store = stores[mutation.store];
    const currentState = store.getState();

    const [nextState, patches, inversePatches] = produceWithPatches(
      currentState as object,
      // `store` and `mutate` were paired by StoreMutation; immer only needs a recipe.
      mutation.mutate as (draft: object) => void,
    );

    if (patches.length === 0) continue;

    const [finalState, derived, inverseDerived] = produceWithPatches(nextState as object, (draft: object) =>
      applyDerivedChanges(mutation.store, currentState, nextState, draft));

    manager.pause();
    store.setState(finalState);
    manager.resume();

    patchSets.push({
      store: mutation.store,
      patches: [...patches, ...derived],
      // Undone in the reverse order of how they were made.
      inversePatches: [...inverseDerived, ...inversePatches],
    });
  }

  // Last, so that a command which also changes a drawing has had its say.
  const modelAfter = stores.model.getState();
  const files = stores.vfs.getState();
  const left = modelAfter === modelBefore ? [] : filesToSettle(modelBefore, modelAfter, files);
  if (left.length > 0) {
    const [settled, patches, inversePatches] = produceWithPatches(files as object, (draft: object) =>
      settleFiles(draft, left, modelAfter));
    manager.pause();
    stores.vfs.setState(settled);
    manager.resume();
    patchSets.push({ store: 'vfs', patches, inversePatches });
  }

  if (patchSets.length > 0) {
    manager.record({
      id: crypto.randomUUID(),
      label: spec.label,
      timestamp: Date.now(),
      scope: spec.scope,
      patchSets,
      affectedElementIds: spec.affectedElementIds,
    });
  }
}

export function withUndo<K extends StoreKey>(
  store: K,
  label: string,
  scope: string,
  mutate: (draft: StoreDrafts[K]) => void,
  manager: UndoManager,
  stores: Record<StoreKey, { getState: () => unknown; setState: (s: unknown) => void }>,
): void {
  undoTransaction({ label, scope, mutations: [{ store, mutate } as StoreMutation] }, manager, stores);
}
