import { produceWithPatches } from 'immer';
import type { StoreDrafts, StoreKey, StoreMutation, StorePatchSet } from './types';
import type { UndoManager } from './UndoManager';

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

  for (const mutation of spec.mutations) {
    const store = stores[mutation.store];
    const currentState = store.getState();

    const [nextState, patches, inversePatches] = produceWithPatches(
      currentState as object,
      // `store` and `mutate` were paired by StoreMutation; immer only needs a recipe.
      mutation.mutate as (draft: object) => void,
    );

    if (patches.length === 0) continue;

    manager.pause();
    store.setState(nextState);
    manager.resume();

    patchSets.push({ store: mutation.store, patches, inversePatches });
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
