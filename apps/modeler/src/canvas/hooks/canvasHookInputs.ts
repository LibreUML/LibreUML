/** What the canvas hands to the hooks that act on its selection. */
import type { VFSCanvasResult } from '../../features/diagram/hooks/useVFSCanvasController';
import type { AnchorSnapshot } from '../../store/uiStore';
import type { KonvaCanvasControllerResult } from './useKonvaCanvasController';

export interface CanvasElements {
  shapes: KonvaCanvasControllerResult['shapes'];
  edges: KonvaCanvasControllerResult['edges'];
  selectedIds: ReadonlySet<string>;
  selectedEdgeId: string | null;
}

export interface CanvasHostActions {
  vfsController: VFSCanvasResult;
  openSSoTClassEditor: (elementId: string) => void;
  openVfsEdgeAction: (edgeId: string, anchors: AnchorSnapshot | null) => void;
  buildAnchorSnapshot: (edgeId: string) => AnchorSnapshot | null;
}
