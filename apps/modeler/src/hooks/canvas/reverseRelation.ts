/** Turns a relation round, and places again every line that draws it. */
import { useModelStore } from '../../store/model.store';
import { useVFSStore, type VFSStoreState } from '../../store/project-vfs.store';
import { getLocalModel } from '../../store/standaloneModelOps';
import { draftFile, draftView } from '../../store/draftFile';
import { undoTransaction, withUndo } from '../../core/undo/undoBridge';
import type { IRRelation, ViewEdge } from '../../core/domain/vfs/vfs.types';

const swapEnds = (relation: IRRelation) => {
  [relation.sourceId, relation.targetId] = [relation.targetId, relation.sourceId];
};

/**
 * Each anchor follows its node to the other end. Those the user did not place go,
 * so the line finds its best points again; a locked line keeps all of them.
 */
function turnLine(edge: ViewEdge): void {
  edge.waypoints?.reverse();
  [edge.sourceAnchor, edge.targetAnchor] = [edge.targetAnchor, edge.sourceAnchor];
  if (edge.anchorLocked) {
    [edge.sourceHandle, edge.targetHandle] = [edge.targetHandle, edge.sourceHandle];
    return;
  }
  if (!edge.sourceAnchor?.pinned) delete edge.sourceAnchor;
  if (!edge.targetAnchor?.pinned) delete edge.targetAnchor;
}

function turnLines(draft: VFSStoreState, fileIds: string[], relationId: string): void {
  for (const fileId of fileIds) {
    for (const edge of draftView(draft, fileId)?.edges ?? []) {
      if (edge.relationId === relationId) turnLine(edge);
    }
  }
}

export function reverseRelation(fileId: string, relationId: string, isStandalone: boolean): void {
  if (isStandalone) {
    if (!getLocalModel(fileId)?.relations[relationId]) return;
    withUndo('vfs', 'Reverse Relation', fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      const relation = own?.relations[relationId];
      if (!own || !relation) return;
      swapEnds(relation);
      own.updatedAt = Date.now();
      turnLines(draft, [fileId], relationId);
    });
    return;
  }

  if (!useModelStore.getState().model?.relations[relationId]) return;
  // Every diagram of the shared model draws the same relation.
  const shared = Object.values(useVFSStore.getState().project?.nodes ?? {})
    .filter((node) => node.type === 'FILE' && !node.standalone)
    .map((node) => node.id);
  undoTransaction({
    label: 'Reverse Relation',
    scope: 'global',
    mutations: [
      {
        store: 'model',
        mutate: (draft) => {
          const relation = draft.model?.relations[relationId];
          if (!draft.model || !relation) return;
          swapEnds(relation);
          draft.model.updatedAt = Date.now();
        },
      },
      { store: 'vfs', mutate: (draft) => turnLines(draft, shared, relationId) },
    ],
  });
}
