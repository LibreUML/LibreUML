/**
 * The same operations as the project model (see ./modelOps), applied to one
 * file's localModel. Each is one undo step of that file, with no contact with
 * useModelStore.
 *
 * Usage:
 *   const ops = standaloneModelOps(fileId);
 *   const id  = ops.createClass({ name: 'Foo', ... });
 *   ops.deleteRelation(relId);
 */
import { current, original } from 'immer';
import { useVFSStore } from './project-vfs.store';
import { withUndo } from '../core/undo/undoBridge';
import type { VFSFile, SemanticModel } from '../core/domain/vfs/vfs.types';
import { buildModelOps, type ModelOperations } from './modelOps';
import { draftFile } from './draftFile';

/** Reads the localModel for a file directly from VFSStore (no subscription). */
export function getLocalModel(fileId: string): SemanticModel | null {
  const project = useVFSStore.getState().project;
  if (!project) return null;
  const node = project.nodes[fileId];
  if (!node) return null;
  return (node as VFSFile).localModel ?? null;
}

/** Ensures a localModel is present on the file, initialising one if absent. */
export function ensureLocalModel(fileId: string): void {
  if (!getLocalModel(fileId)) {
    useVFSStore.getState().initLocalModel(fileId);
  }
}

/** The operations on `fileId`'s localModel. */
export function standaloneModelOps(fileId: string): ModelOperations {
  return buildModelOps({
    read: () => getLocalModel(fileId),
    // A change that turns out to do nothing records no step and leaves the file
    // untouched.
    commit: (label, apply) =>
      withUndo('vfs', label, fileId, (draft) => {
        const node = draftFile(draft, fileId);
        const own = node?.localModel;
        if (!node || !own || !draft.project) return;
        apply(own);
        if (current(own as never) === original(own as never)) return;
        // The autosave and the cloud sync watch these two stamps.
        node.updatedAt = Date.now();
        draft.project.updatedAt = node.updatedAt;
      }),
  });
}
