/**
 * Going from one view of the architecture to another stays in the same tab, as
 * turning a page does; coming from anything else opens a tab.
 */
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { archViewOf } from './architectureViews';

export function openArchView(fileId: string): void {
  const workspace = useWorkspaceStore.getState();
  const front = useVFSStore.getState().project?.nodes[workspace.activeTabId ?? ''];
  if (archViewOf(front)) workspace.showInPlace(fileId);
  else workspace.openTab(fileId);
}
