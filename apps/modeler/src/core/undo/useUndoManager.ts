import { useSyncExternalStore, useCallback, useMemo } from 'react';
import type { UndoEntry } from './types';
import type { UndoManager } from './UndoManager';

export interface UseUndoManagerResult {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  clear: () => void;
}

export function useUndoManager(manager: UndoManager, scope?: string): UseUndoManagerResult {
  const snapshot = useSyncExternalStore(
    (listener) => manager.subscribe(listener),
    () => manager.getSnapshot(),
  );

  const undo = useCallback(() => manager.undo(scope), [manager, scope]);
  const redo = useCallback(() => manager.redo(scope), [manager, scope]);
  const clear = useCallback(() => manager.clear(), [manager]);

  // The manager holds its stacks itself; the snapshot changes when they do, so
  // reading it here is what makes these recompute.
  const { canUndo, canRedo, undoStack, redoStack } = useMemo(() => {
    void snapshot;
    return {
      canUndo: manager.canUndo(scope),
      canRedo: manager.canRedo(scope),
      undoStack: manager.getUndoStack(scope),
      redoStack: manager.getRedoStack(scope),
    };
  }, [snapshot, manager, scope]);

  return { canUndo, canRedo, undo, redo, undoStack, redoStack, clear };
}
