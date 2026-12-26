/**
 * The file, or the diagram in it, that a mutation of the VFS store is changing.
 * A project node may also be a folder, so ask for what you mean to change.
 */

import type { DiagramView, VFSFile } from '../core/domain/vfs/vfs.types';
import type { VFSStoreState } from './project-vfs.store';

export function draftFile(draft: VFSStoreState, fileId: string): VFSFile | undefined {
  const node = draft.project?.nodes[fileId];
  return node?.type === 'FILE' ? node : undefined;
}

export function draftView(draft: VFSStoreState, fileId: string): DiagramView | undefined {
  const content = draftFile(draft, fileId)?.content;
  return content && typeof content === 'object' && 'nodes' in content && 'edges' in content
    ? (content as DiagramView)
    : undefined;
}
