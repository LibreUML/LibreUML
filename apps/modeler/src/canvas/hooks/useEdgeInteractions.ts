/**
 * Opening what an edge has to say: its context menu and its double click lead to
 * the editor that fits the relation and the diagram.
 */
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useUiStore } from '../../store/uiStore';
import { useModelStore } from '../../store/model.store';
import { INLINE_PANEL_KINDS } from '../inlinePanelKinds';
import type { CanvasElements, CanvasHostActions } from './canvasHookInputs';

interface EdgeInteractionInputs
  extends Pick<CanvasElements, 'edges' | 'selectedEdgeId'>,
    Pick<CanvasHostActions, 'vfsController' | 'openVfsEdgeAction' | 'buildAnchorSnapshot'> {
  stageRef: RefObject<Konva.Stage | null>;
  /** The stage mounts once it has a size; the native listener waits for it. */
  stageWidth: number;
  openExtendProps: (relationId: string) => void;
  openControlFlowProps: (relationId: string) => void;
  openDomainAssociationProps: (relationId: string) => void;
}

export function useEdgeInteractions({
  edges, vfsController, selectedEdgeId, stageRef, stageWidth,
  openExtendProps, openControlFlowProps, openDomainAssociationProps, openVfsEdgeAction, buildAnchorSnapshot,
}: EdgeInteractionInputs) {
  /** ER lines have their own modals; returns false for any other edge. */
  const openErEdgeProps = useCallback((edgeId: string): boolean => {
    const relationId = vfsController.edges.find((ve) => ve.id === edgeId)?.data.domainId;
    const kind = edges.find((ed) => ed.id === edgeId)?.kind;
    if (!relationId) return false;
    if (kind === 'ER_PARTICIPATION') {
      useUiStore.getState().openErParticipationProps(relationId);
      return true;
    }
    if (kind === 'ER_ISA_SUPER' || kind === 'ER_ISA_SUB') {
      const m = vfsController.isStandalone ? vfsController.localModel : useModelStore.getState().model;
      const specId = m?.relations[relationId]?.sourceId;
      if (specId) useUiStore.getState().openErSpecializationProps(specId);
      return true;
    }
    return false;
  }, [vfsController, edges]);

  /** The protocol of a communication path, or the name of a «deploy» or dependency. */
  const openDeploymentLine = useCallback((edgeId: string): boolean => {
    if (vfsController.vfsFile?.diagramType !== 'DEPLOYMENT_DIAGRAM') return false;
    const relationId = vfsController.edges.find((ve) => ve.id === edgeId)?.data.domainId;
    if (relationId) useUiStore.getState().openDeploymentLineProps(relationId);
    return true;
  }, [vfsController.vfsFile?.diagramType, vfsController.edges]);

  const handleEdgeContextMenu = useCallback(
    (e: KonvaEventObject<PointerEvent>, edgeId: string) => {
      e.evt.preventDefault();
      // The generic edge modal can change the relation kind — meaningless (and
      // destructive) for an ER participation, which has its own modal.
      if (vfsController.vfsFile?.diagramType === 'ER_DIAGRAM') {
        openErEdgeProps(edgeId);
        return;
      }
      if (vfsController.vfsFile?.diagramType === 'ARCHITECTURE_DIAGRAM') {
        const relationId = vfsController.edges.find((ve) => ve.id === edgeId)?.data.domainId;
        if (relationId) useUiStore.getState().openArchRelationProps(relationId);
        return;
      }
      if (vfsController.vfsFile?.diagramType === 'DOMAIN_MODEL_DIAGRAM') {
        // Association-family edges (association / aggregation / composition) open the
        // verb·multiplicity·navigability modal; generalization falls through to the
        // standard edge action modal (anchor / delete).
        const edge = edges.find((ed) => ed.id === edgeId);
        if (edge && INLINE_PANEL_KINDS.has(edge.kind)) {
          const relationId = vfsController.edges.find((ve) => ve.id === edgeId)?.data.domainId;
          if (relationId) { openDomainAssociationProps(relationId); return; }
        }
      }
      openVfsEdgeAction(edgeId, buildAnchorSnapshot(edgeId));
    },
    [openVfsEdgeAction, buildAnchorSnapshot, openDomainAssociationProps, vfsController.vfsFile?.diagramType, vfsController.edges, edges, openErEdgeProps],
  );

  const handleEdgeDblClick = useCallback(
    (edgeId: string) => {
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge) return;
      // Double-click on an *already-selected* edge: Konva's own dblclick
      // synthesis never fires there (the waypoint overlay mounted on
      // selection steals the second click's hit-test), so the stage-level
      // native listener below (`useEffect` after this callback) calls this
      // handler directly. See PLAN-activity-diagram.md §8.8.
      //
      // The sibling bug (`edgeId` here is the ViewEdge id, but both modals
      // key their lookup by relation id — production mints two separate
      // UUIDs) is fixed below: resolve the real domainId first, same as the
      // DOMAIN_MODEL branch further down already does via `vfsController.edges`.
      const relationId = vfsController.edges.find((ve) => ve.id === edgeId)?.data.domainId;
      if (edge.kind === 'EXTEND') {
        if (relationId) openExtendProps(relationId);
        return;
      }
      if (openDeploymentLine(edgeId)) return;
      if (edge.kind === 'TRANSITION') {
        if (relationId) useUiStore.getState().openTransitionProps(relationId);
        return;
      }
      if (edge.kind === 'CONTROL_FLOW' || edge.kind === 'OBJECT_FLOW') {
        if (relationId) openControlFlowProps(relationId);
        return;
      }
      if (edge.kind === 'ARCH_RELATION') {
        if (relationId) useUiStore.getState().openArchRelationProps(relationId);
        return;
      }
      if (openErEdgeProps(edgeId)) return;
      // TODO: route through a ShapeRouter
      if (vfsController.vfsFile?.diagramType === 'DOMAIN_MODEL_DIAGRAM') {
        // Association-family edges have the verb·multiplicity·navigability modal;
        // a generalization opens the standard edge action modal instead.
        if (INLINE_PANEL_KINDS.has(edge.kind)) {
          const relationId = vfsController.edges.find((e) => e.id === edgeId)?.data.domainId;
          if (relationId) { openDomainAssociationProps(relationId); return; }
        }
        openVfsEdgeAction(edgeId, buildAnchorSnapshot(edgeId));
      }
    },
    [edges, openExtendProps, openControlFlowProps, openDomainAssociationProps, openVfsEdgeAction, buildAnchorSnapshot, vfsController.vfsFile?.diagramType, vfsController.edges, openErEdgeProps, openDeploymentLine],
  );

  // Native dblclick fires whenever both clicks land on the same <canvas>,
  // regardless of which Konva shape each one hit — so it covers the selected
  // edge case Konva's per-shape synthesis misses. We hit-test the selected
  // edge's own line (ignoring overlays on top of it) and de-dupe against the
  // Konva path, which fires first when it does work.
  const lastEdgeDblRef = useRef<{ id: string; at: number } | null>(null);
  const fireEdgeDblClick = useCallback(
    (edgeId: string) => {
      const last = lastEdgeDblRef.current;
      const now = Date.now();
      if (last && last.id === edgeId && now - last.at < 400) return;
      lastEdgeDblRef.current = { id: edgeId, at: now };
      handleEdgeDblClick(edgeId);
    },
    [handleEdgeDblClick],
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !selectedEdgeId) return;
    const container = stage.container();
    const onNativeDblClick = (ev: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const pos = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
      const line = stage.findOne<Konva.Shape>(`#edge-line-${selectedEdgeId}`);
      if (line && line.intersects(pos)) fireEdgeDblClick(selectedEdgeId);
    };
    container.addEventListener('dblclick', onNativeDblClick);
    return () => container.removeEventListener('dblclick', onNativeDblClick);
  }, [selectedEdgeId, fireEdgeDblClick, stageRef, stageWidth]);

  return { openErEdgeProps, handleEdgeContextMenu, fireEdgeDblClick };
}
