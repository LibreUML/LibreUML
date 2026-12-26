/** What happens when an element is resized on the canvas, by kind of element. */
import { useCallback, useMemo } from 'react';
import { withUndo } from '../../core/undo/undoBridge';
import { useModelStore } from '../../store/model.store';
import { standaloneModelOps } from '../../store/standaloneModelOps';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import {
  isFragmentViewModel,
  isInteractionUseViewModel,
  isLifelineViewModel,
  isPackageViewModel,
  isStateInvariantViewModel,
} from '../../adapters/view-models/node.view-model';
import { SB_MIN_W, SB_MIN_H } from '../shapes/SystemBoundaryShape';
import { SN_MIN_W, SN_MIN_H } from '../shapes/StructuredNodeShape';
import { UCM_MIN_W, UCM_MIN_H } from '../shapes/UCModuleShape';
import type { NodeShapeRenderProps } from '../ShapeRouter';
import type { NodeResize } from '../nodeKindDescriptors';
import { commitContainerResize } from '../interactions/containerResize';
import { relayoutPartitionViewNodes } from '../engine/partitionLayout';
import type { KonvaCanvasControllerResult } from './useKonvaCanvasController';

interface ResizeHandlersInput {
  shapes: KonvaCanvasControllerResult['shapes'];
  activeTabId: string | null;
  activeModel: SemanticModel | null | undefined;
  isStandalone: boolean;
}

export function useResizeHandlers({ shapes, activeTabId, activeModel, isStandalone }: ResizeHandlersInput) {
  // The model the diagram edits: the project's, or this file's own.
  // Activation bars have no entry here: their geometry is derived.
  const modelOps = useCallback(() =>
    isStandalone && activeTabId
      ? standaloneModelOps(activeTabId)
      : useModelStore.getState(),
    [isStandalone, activeTabId],
  );

  // ── Lifeline timeline: manual vertical length (G-c) ───────────────────────
  // Dragging the foot handle pins manualTimelineLength; double-clicking it clears
  // the override so the timeline goes back to its derived length.
  const handleLifelineTimelineResizeEnd = useCallback(
    (id: string, _width: number, newLength: number) => {
      const shapeEntry = shapes.find((s) => s.id === id);
      if (!shapeEntry || !isLifelineViewModel(shapeEntry.data)) return;
      modelOps().updateLifeline(shapeEntry.data.domainId, {
        manualTimelineLength: Math.max(20, Math.round(newLength)),
      });
    },
    [shapes, modelOps],
  );

  const handleLifelineTimelineReset = useCallback(
    (id: string) => {
      const shapeEntry = shapes.find((s) => s.id === id);
      if (!shapeEntry || !isLifelineViewModel(shapeEntry.data)) return;
      if (!shapeEntry.data.isManualTimeline) return;
      modelOps().updateLifeline(shapeEntry.data.domainId, {
        manualTimelineLength: undefined,
      });
    },
    [shapes, modelOps],
  );

  // ── Interaction-use (ref): manual width/height (G-d) ──────────────────────
  const handleInteractionUseResizeEnd = useCallback(
    (id: string, newWidth: number, newHeight: number) => {
      const shapeEntry = shapes.find((s) => s.id === id);
      if (!shapeEntry || !isInteractionUseViewModel(shapeEntry.data)) return;
      modelOps().updateInteractionUse(shapeEntry.data.domainId, {
        manualWidth: Math.max(40, Math.round(newWidth)),
        manualHeight: Math.max(24, Math.round(newHeight)),
      });
    },
    [shapes, modelOps],
  );

  // ── Note: manual width/height persisted on the ViewNode (G-d) ─────────────
  const handleNoteResizeEnd = useCallback(
    (shapeId: string, newWidth: number, newHeight: number) => {
      if (!activeTabId) return;
      const w = Math.max(120, Math.round(newWidth));
      const h = Math.max(60, Math.round(newHeight));
      withUndo('vfs', 'Resize Note', activeTabId, (draft: any) => {
        const file = draft.project?.nodes[activeTabId];
        if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return;
        const viewNode = file.content.nodes.find((vn: any) => vn.id === shapeId);
        if (viewNode) {
          viewNode.width = w;
          viewNode.height = h;
        }
      });
    },
    [activeTabId],
  );

  // ── State invariant: manual width/height (G-d) ────────────────────────────
  const handleStateInvariantResizeEnd = useCallback(
    (id: string, newWidth: number, newHeight: number) => {
      const shapeEntry = shapes.find((s) => s.id === id);
      if (!shapeEntry || !isStateInvariantViewModel(shapeEntry.data)) return;
      modelOps().updateStateInvariant(shapeEntry.data.domainId, {
        manualWidth: Math.max(40, Math.round(newWidth)),
        manualHeight: Math.max(18, Math.round(newHeight)),
      });
    },
    [shapes, modelOps],
  );

  const handleFragmentResizeEnd = useCallback(
    (id: string, newWidth: number, newHeight: number) => {
      const shapeEntry = shapes.find((s) => s.id === id);
      if (!shapeEntry || !isFragmentViewModel(shapeEntry.data)) return;
      const vm = shapeEntry.data;
      const ops = isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState();
      ops.updateFragment(vm.domainId, {
        manualLeft: Math.round(shapeEntry.x),
        manualTop: Math.round(shapeEntry.y),
        manualWidth: Math.max(60, Math.round(newWidth)),
        manualHeight: Math.max(36, Math.round(newHeight)),
      });
    },
    [shapes, isStandalone, activeTabId],
  );

  const handlePackageResizeEnd = useCallback(
    (packageId: string, newWidth: number, newHeight: number, dx = 0, dy = 0) => {
      const shape = shapes.find((s) => s.id === packageId);
      if (!shape || !isPackageViewModel(shape.data)) return;
      const packageName = shape.data.name;
      withUndo('vfs', `Resize: ${packageName}`, activeTabId ?? '', (draft: any) => {
        commitContainerResize(
          draft, activeTabId!, packageId,
          newWidth, newHeight, Math.round(dx), Math.round(dy),
        );
      });
    },
    [shapes, activeTabId],
  );

  const handleSystemBoundaryResizeEnd = useCallback(
    (shapeId: string, newWidth: number, newHeight: number, dx = 0, dy = 0) => {
      if (!activeTabId) return;
      // Enforce minimum size here too, as a safety net
      const w = Math.max(SB_MIN_W, Math.round(newWidth));
      const h = Math.max(SB_MIN_H, Math.round(newHeight));
      withUndo('vfs', 'Resize System Boundary', activeTabId, (draft: any) => {
        commitContainerResize(draft, activeTabId, shapeId, w, h, Math.round(dx), Math.round(dy));
      });
    },
    [activeTabId],
  );

  const handleStateResizeEnd = useCallback(
    (shapeId: string, newWidth: number, newHeight: number) => {
      if (!activeTabId) return;
      withUndo('vfs', 'Resize State', activeTabId, (draft: any) => {
        commitContainerResize(draft, activeTabId, shapeId, Math.round(newWidth), Math.round(newHeight), 0, 0);
      });
    },
    [activeTabId],
  );

  const handleUCModuleResizeEnd = useCallback(
    (shapeId: string, newWidth: number, newHeight: number, dx = 0, dy = 0) => {
      if (!activeTabId) return;
      const w = Math.max(UCM_MIN_W, Math.round(newWidth));
      const h = Math.max(UCM_MIN_H, Math.round(newHeight));
      withUndo('vfs', 'Resize Module', activeTabId, (draft: any) => {
        commitContainerResize(draft, activeTabId, shapeId, w, h, Math.round(dx), Math.round(dy));
      });
    },
    [activeTabId],
  );

  const handleStructuredNodeResizeEnd = useCallback(
    (shapeId: string, newWidth: number, newHeight: number, dx = 0, dy = 0) => {
      if (!activeTabId) return;
      const w = Math.max(SN_MIN_W, Math.round(newWidth));
      const h = Math.max(SN_MIN_H, Math.round(newHeight));
      withUndo('vfs', 'Resize Structured Node', activeTabId, (draft: any) => {
        commitContainerResize(draft, activeTabId, shapeId, w, h, Math.round(dx), Math.round(dy));
      });
    },
    [activeTabId],
  );

  const handlePartitionResizeEnd = useCallback(
    (partitionId: string, newWidth: number) => {
      if (!activeTabId) return;
      // Width is the only thing a lane resize changes on the model side — index
      // (and therefore order) is untouched, so this is a single 'vfs' mutation.
      const partitionsById: Record<string, { index: number }> = {};
      for (const p of Object.values(activeModel?.activityPartitions ?? {})) {
        partitionsById[p.id] = { index: p.index };
      }
      withUndo('vfs', 'Resize Lane', activeTabId, (draft: any) => {
        const file = draft.project?.nodes[activeTabId];
        if (!file || !isDiagramView(file.content)) return;
        const vn = file.content.nodes.find((n: any) => n.id === partitionId);
        if (!vn) return;
        vn.width = newWidth;
        relayoutPartitionViewNodes(file.content.nodes, partitionsById);
      });
    },
    [activeTabId, activeModel],
  );

  const resizeHandlers = useMemo<Record<NodeResize, NodeShapeRenderProps['onResizeEnd']>>(
    () => ({
      fragment: handleFragmentResizeEnd,
      lifelineTimeline: handleLifelineTimelineResizeEnd,
      interactionUse: handleInteractionUseResizeEnd,
      stateInvariant: handleStateInvariantResizeEnd,
      note: handleNoteResizeEnd,
      ucModule: handleUCModuleResizeEnd,
      package: handlePackageResizeEnd,
      activityPartition: handlePartitionResizeEnd,
      activityStructured: handleStructuredNodeResizeEnd,
      systemBoundary: handleSystemBoundaryResizeEnd,
      state: handleStateResizeEnd,
    }),
    [
      handleFragmentResizeEnd,
      handleLifelineTimelineResizeEnd,
      handleInteractionUseResizeEnd,
      handleStateInvariantResizeEnd,
      handleNoteResizeEnd,
      handleUCModuleResizeEnd,
      handlePackageResizeEnd,
      handlePartitionResizeEnd,
      handleStructuredNodeResizeEnd,
      handleSystemBoundaryResizeEnd,
      handleStateResizeEnd,
    ],
  );

  return { resizeHandlers, handlePackageResizeEnd, handlePartitionResizeEnd, handleLifelineTimelineReset };
}
