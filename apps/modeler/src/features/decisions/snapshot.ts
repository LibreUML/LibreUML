import { stageToSvg } from '../../canvas/export/stageToSvg';
import { useStageStore } from '../../canvas/store/stageStore';
import { useVFSStore } from '../../store/project-vfs.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import type { DecisionSnapshot } from '../../core/decisions';
import type { VFSFile } from '../../core/domain/vfs/vfs.types';

/** The project keeps a copy in local storage, so a picture has to stay small. */
export const MAX_SNAPSHOT_CHARS = 400_000;

export type CaptureResult =
  | { ok: true; snapshot: DecisionSnapshot }
  | { ok: false; reason: 'noDiagram' | 'tooLarge' };

/** The open project diagram, or null when there is nothing to take a picture of. */
export function openDiagramFile(): VFSFile | null {
  const id = useWorkspaceStore.getState().activeTabId;
  const node = id ? useVFSStore.getState().project?.nodes[id] : undefined;
  if (!node || node.type !== 'FILE') return null;
  const file = node as VFSFile;
  return file.standalone || file.diagramType === 'UNSPECIFIED' ? null : file;
}

/** The open diagram exactly as the canvas shows it, as SVG. */
export function captureOpenDiagram(): CaptureResult {
  const file = openDiagramFile();
  const stage = useStageStore.getState().stage;
  if (!file || !stage) return { ok: false, reason: 'noDiagram' };
  const backgroundColor =
    getComputedStyle(document.documentElement).getPropertyValue('--canvas-base').trim() || '#f8fafc';
  const svg = stageToSvg(stage, { backgroundColor, transparent: false });
  if (svg.length > MAX_SNAPSHOT_CHARS) return { ok: false, reason: 'tooLarge' };
  return { ok: true, snapshot: { diagramId: file.id, name: file.name, svg, takenAt: Date.now() } };
}
