import type { Patch } from 'immer';
import type { ModelStoreState } from '../../store/model.store';
import type { VFSStoreState } from '../../store/project-vfs.store';

/** What a mutation of each store may change. */
export interface StoreDrafts {
  model: ModelStoreState;
  vfs: VFSStoreState;
}

export type StoreKey = keyof StoreDrafts;

/** One store's part of a transaction: the draft's type follows from `store`. */
export type StoreMutation = {
  [K in StoreKey]: { store: K; mutate: (draft: StoreDrafts[K]) => void };
}[StoreKey];

export interface StorePatchSet {
  store: StoreKey;
  patches: Patch[];
  inversePatches: Patch[];
}

export interface UndoEntry {
  id: string;
  label: string;
  timestamp: number;
  scope: string;
  patchSets: StorePatchSet[];
  affectedElementIds?: string[];
  /**
   * Monotonic sequence number assigned by the UndoManager at record time.
   * Used to order entries chronologically *across* independent timelines
   * (per-file view timelines + the shared model timeline). Internal field.
   */
  seq?: number;
}

export interface UndoManagerConfig {
  limit: number;
  stores: Record<StoreKey, {
    getState: () => unknown;
    setState: (state: unknown) => void;
  }>;
}

export interface UndoSnapshot {
  canUndo: boolean;
  canRedo: boolean;
  cursor: number;
  length: number;
}
