/** The specification summary that appears when resting on a use case. */
import { useCallback, useRef, useState, type RefObject } from 'react';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { DiagramView } from '../../core/domain/vfs/vfs.types';
import { isUseCaseViewModel } from '../../adapters/view-models/node.view-model';
import { getShapeSize } from '../ShapeRouter';
import type { KonvaCanvasControllerResult } from './useKonvaCanvasController';

interface UseCaseHoverInput {
  shapes: KonvaCanvasControllerResult['shapes'];
  diagramView: DiagramView | null | undefined;
  stageRef: RefObject<Konva.Stage | null>;
  positionOverrides: Map<string, { x: number; y: number }>;
}

export function useUseCaseHover({ shapes, diagramView, stageRef, positionOverrides }: UseCaseHoverInput) {
  const [ucHover, setUcHover] = useState<{
    elementId: string;
    screenX: number;
    screenY: number;
  } | null>(null);
  const ucHoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ucHoverHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleUseCaseMouseEnter = useCallback(
    (e: KonvaEventObject<MouseEvent>, shapeId: string) => {
      // Don't show hover while mouse button is held (connection drawing or drag)
      if (e.evt.buttons !== 0) return;

      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape || !isUseCaseViewModel(shape.data)) return;
      const vm = shape.data;
      const viewNode = diagramView?.nodes.find((vn) => vn.id === shapeId);
      if (!viewNode?.elementId) return;

      // Cancel any pending hide
      if (ucHoverHideTimer.current) { clearTimeout(ucHoverHideTimer.current); ucHoverHideTimer.current = null; }
      if (ucHoverTimer.current) clearTimeout(ucHoverTimer.current);
      ucHoverTimer.current = setTimeout(() => {
        const stage = stageRef.current;
        if (!stage) return;
        const pos = positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y };
        const { width, height } = getShapeSize(vm);
        const transform = stage.getAbsoluteTransform().copy();
        const stageRect = stage.container().getBoundingClientRect();
        // Anchor to right-center of shape so popover never appears under the cursor.
        // Add stageRect offset to convert canvas-relative coords to viewport coords for position:fixed.
        const canvasPt = transform.point({ x: pos.x + width, y: pos.y + height / 2 });
        setUcHover({ elementId: viewNode.elementId, screenX: stageRect.left + canvasPt.x, screenY: stageRect.top + canvasPt.y });
      }, 400);
    },
    [shapes, diagramView, stageRef, positionOverrides],
  );

  const handleUseCaseMouseLeave = useCallback(() => {
    if (ucHoverTimer.current) { clearTimeout(ucHoverTimer.current); ucHoverTimer.current = null; }
    // Hide after a generous delay so the user can move mouse onto the popover
    ucHoverHideTimer.current = setTimeout(() => setUcHover(null), 500);
  }, []);

  const cancelPopoverHide = useCallback(() => {
    if (ucHoverHideTimer.current) { clearTimeout(ucHoverHideTimer.current); ucHoverHideTimer.current = null; }
  }, []);

  const closeUcHover = useCallback(() => setUcHover(null), []);
  /** Leaving the popover itself: hide later, without cancelling a pending show. */
  const scheduleUcHoverHide = useCallback(() => {
    ucHoverHideTimer.current = setTimeout(() => setUcHover(null), 500);
  }, []);

  /** Closes it and drops one about to open, for when a menu takes its place. */
  const dismissUcHover = useCallback(() => {
    setUcHover(null);
    if (ucHoverTimer.current) { clearTimeout(ucHoverTimer.current); ucHoverTimer.current = null; }
  }, []);

  return {
    ucHover, closeUcHover, dismissUcHover, scheduleUcHoverHide, cancelPopoverHide,
    handleUseCaseMouseEnter, handleUseCaseMouseLeave,
  };
}
