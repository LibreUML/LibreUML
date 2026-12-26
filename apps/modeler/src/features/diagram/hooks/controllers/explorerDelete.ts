/**
 * Deleting from the project explorer. A folder is a place, not an owner: removing
 * it keeps what it holds unless that is asked for too, and never takes what it did
 * not show. Either way it is one step, so one undo brings everything back.
 */
import { undoTransaction } from '../../../../core/undo/instance';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import type { VFSFile, VFSFolder } from '../../../../core/domain/vfs/vfs.types';
import { archViewOf } from './architectureViews';

type Node = VFSFolder | VFSFile;
type Nodes = Record<string, Node>;

/** Whether a folder lists this node: model, loose and architecture files are listed elsewhere. */
export function shownInFolder(node: Node): boolean {
  if (node.type === 'FILE' && ((node as VFSFile).extension === '.model' || (node as VFSFile).standalone === true)) return false;
  return !archViewOf(node);
}

/** Everything the explorer shows inside a folder, at any depth. */
export function folderContents(nodes: Nodes, folderId: string): Node[] {
  return Object.values(nodes)
    .filter((node) => node.parentId === folderId && shownInFolder(node))
    .flatMap((node) => [node, ...(node.type === 'FOLDER' ? folderContents(nodes, node.id) : [])]);
}

export function deleteFromExplorer(nodeId: string, { withContents = false } = {}): void {
  const nodes = useVFSStore.getState().project?.nodes;
  const target = nodes?.[nodeId];
  if (!nodes || !target) return;

  const doomed = [nodeId, ...(target.type === 'FOLDER' && withContents ? folderContents(nodes, nodeId).map((n) => n.id) : [])];
  const gone = new Set(doomed);
  // What outlives its folder goes up a level, or to the root when the rest went too.
  const moved = Object.values(nodes)
    .filter((n) => !gone.has(n.id) && !!n.parentId && gone.has(n.parentId))
    .map((n) => n.id);
  const home = withContents ? null : target.parentId;

  undoTransaction({
    label: `Delete: ${target.name}`,
    // Not one diagram's history: it is undone from wherever one is.
    scope: 'global',
    mutations: [{
      store: 'vfs',
      mutate: (draft) => {
        if (!draft.project) return;
        const now = Date.now();
        for (const id of moved) Object.assign(draft.project.nodes[id], { parentId: home, updatedAt: now });
        for (const id of doomed) delete draft.project.nodes[id];
        draft.project.updatedAt = now;
      },
    }],
  });

  for (const id of doomed) {
    if (useWorkspaceStore.getState().openTabs.includes(id)) useWorkspaceStore.getState().closeTab(id);
  }
}
