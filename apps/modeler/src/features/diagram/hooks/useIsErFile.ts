import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';

/** True while the active tab is an ER diagram (the only one with a guide so far). */
export function useIsErFile(): boolean {
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  return useVFSStore((s) => {
    const node = activeTabId ? s.project?.nodes[activeTabId] : undefined;
    return node?.type === 'FILE' && (node as VFSFile).diagramType === 'ER_DIAGRAM';
  });
}
