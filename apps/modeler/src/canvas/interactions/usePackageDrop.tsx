import { useState, useCallback, useEffect } from 'react';
import type { ReactNode } from 'react';
import type { KonvaEventObject } from 'konva/lib/Node';
import {
  isPackageViewModel, isSystemBoundaryViewModel, isUCModuleViewModel, isStateViewModel, isPseudostateViewModel, isDeploymentViewModel,
  isErEntityViewModel, isErRelationshipViewModel, isErAttributeViewModel, isErSpecializationViewModel,
} from '../../adapters/view-models/node.view-model';
import type { NodeBounds } from '../edges/geometry';
import type { ShapeDescriptor } from '../types/canvas.types';
import i18n from 'i18next';
import { canMovePackage, containerPathOf, joinPath, lastPart, moveToPackage } from '../../core/domain/vfs/packages';
import { putInPackage, reparentViewNode } from '../../core/domain/vfs/packageViews';
import { viewOfFile } from '../../features/diagram/services/packagePlacement';
import { editDiagram, modelOfFile } from '../../store/editDiagram';
import { useToastStore } from '../../store/toast.store';
import PackageDropPicker, { type PackageCandidate } from '../overlays/PackageDropPicker';

const AMBIGUOUS_THRESHOLD = 50;

interface PendingDrop {
  droppedNodeId: string;
  candidates: PackageCandidate[];
  screenPos: { x: number; y: number };
}

export interface UsePackageDropOptions {
  shapes: ShapeDescriptor[];
  boundsMap: Map<string, NodeBounds>;
  activeTabId: string;
}

export interface UsePackageDropReturn {
  pendingDrop: PendingDrop | null;
  onDragEndWithPackageDetection: (e: KonvaEventObject<MouseEvent>) => void;
  PackageDropPicker: ReactNode;
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

function collectDescendantIds(nodeId: string, shapes: ShapeDescriptor[]): Set<string> {
  const result = new Set<string>([nodeId]);
  const queue = [nodeId];
  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const shape of shapes) {
      if (shape.parentPackageId === parentId && !result.has(shape.id)) {
        result.add(shape.id);
        queue.push(shape.id);
      }
    }
  }
  return result;
}

function detectOverlappingPackages(
  dropPoint: { x: number; y: number },
  packageBoundsMap: Map<string, { bounds: NodeBounds; name: string; depth: number }>,
  excludeIds: Set<string>,
): PackageCandidate[] {
  const candidates: PackageCandidate[] = [];

  for (const [viewNodeId, { bounds, name, depth }] of packageBoundsMap.entries()) {
    if (excludeIds.has(viewNodeId)) continue;

    const { x, y, width, height } = bounds;
    if (
      dropPoint.x < x ||
      dropPoint.x > x + width ||
      dropPoint.y < y ||
      dropPoint.y > y + height
    ) continue;

    const distanceToBorder = Math.min(
      dropPoint.x - x,
      x + width - dropPoint.x,
      dropPoint.y - y,
      y + height - dropPoint.y,
    );

    candidates.push({ viewNodeId, packageName: name, depth, distanceToBorder });
  }

  candidates.sort((a, b) => b.depth - a.depth);
  return candidates;
}

export function usePackageDrop({
  shapes,
  boundsMap,
  activeTabId,
}: UsePackageDropOptions): UsePackageDropReturn {
  const [pendingDrop, setPendingDrop] = useState<PendingDrop | null>(null);

  const commitAssignment = useCallback(
    (droppedNodeId: string, targetPackageId: string | null, packageName?: string) => {
      const droppedShape = shapes.find((s) => s.id === droppedNodeId);
      const currentParentId = droppedShape?.parentPackageId ?? null;
      if (currentParentId === targetPackageId) return;

      // Containers can't be nested inside other things
      if (droppedShape && (isSystemBoundaryViewModel(droppedShape.data) || isUCModuleViewModel(droppedShape.data))) return;

      const target = shapes.find((s) => s.id === targetPackageId);
      const model = modelOfFile(activeTabId);
      const nodes = viewOfFile(activeTabId)?.nodes ?? [];
      const elementId = nodes.find((n) => n.id === droppedNodeId)?.elementId;
      const held = nodes.find((n) => n.id === currentParentId)?.elementId;
      const holder = nodes.find((n) => n.id === targetPackageId)?.elementId;
      // Only a package says where something is in the model.
      const path = holder ? model?.packages[holder]?.name : '';
      const changesPackage = !!model && !!elementId && path !== undefined
        && (!!path || !!(held && model.packages[held]))
        && containerPathOf(model, elementId) !== undefined && containerPathOf(model, elementId) !== path;

      const own = model?.packages[elementId ?? ''];
      if (changesPackage && own && !canMovePackage(model, own.id, joinPath(path, lastPart(own.name)))) {
        useToastStore.getState().show(i18n.t('toast.packageExists', { name: joinPath(path, lastPart(own.name)) }));
        return;
      }

      const name = packageName ?? targetPackageId;
      const label = !target ? 'Remove from container'
        : isSystemBoundaryViewModel(target.data) ? `Move into boundary: ${name}`
        : isUCModuleViewModel(target.data) ? `Move into module: ${name}`
        : `Move into package: ${name}`;
      editDiagram({
        fileId: activeTabId,
        label,
        model: changesPackage ? (draft) => { moveToPackage(draft, elementId, path); } : undefined,
        view: (view) => (path ? putInPackage : reparentViewNode)(view.nodes, droppedNodeId, targetPackageId),
        affectedElementIds: [droppedNodeId],
      });
    },
    [shapes, activeTabId],
  );

  const onDragEndWithPackageDetection = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      const nodeId = e.target.id();
      if (!nodeId) return;

      // ER nodes never belong to a package. An attribute oval's `parentPackageId`
      // is its OWNER entity: letting the "dropped on empty canvas" path run
      // `commitAssignment(id, null)` would unlink it from that owner.
      const dragged = shapes.find((s) => s.id === nodeId)?.data;
      if (
        dragged &&
        (isErEntityViewModel(dragged) || isErRelationshipViewModel(dragged) ||
          isErAttributeViewModel(dragged) || isErSpecializationViewModel(dragged) ||
          // Boxes inside boxes are settled where the move is saved (moveNested).
          isStateViewModel(dragged) || isPseudostateViewModel(dragged) ||
          isDeploymentViewModel(dragged))
      ) return;

      const packageBoundsMap = new Map<
        string,
        { bounds: NodeBounds; name: string; depth: number }
      >();
      for (const shape of shapes) {
        const bounds = boundsMap.get(shape.id);
        if (!bounds) continue;
        if (shape.type === 'package' && isPackageViewModel(shape.data)) {
          packageBoundsMap.set(shape.id, {
            bounds,
            name: shape.data.name,
            depth: shape.data.depth,
          });
        } else if (isSystemBoundaryViewModel(shape.data)) {
          // System boundaries act as containers with depth 0 (below packages)
          packageBoundsMap.set(shape.id, {
            bounds,
            name: shape.data.name,
            depth: 0,
          });
        } else if (isUCModuleViewModel(shape.data)) {
          // UC modules act as containers with depth 0
          packageBoundsMap.set(shape.id, {
            bounds,
            name: shape.data.name,
            depth: 0,
          });
        }
      }

      const nodeBounds = boundsMap.get(nodeId);
      const dropPoint = {
        x: e.target.x() + (nodeBounds ? nodeBounds.width / 2 : 0),
        y: e.target.y() + (nodeBounds ? nodeBounds.height / 2 : 0),
      };

      const excludeIds = collectDescendantIds(nodeId, shapes);
      const candidates = detectOverlappingPackages(dropPoint, packageBoundsMap, excludeIds);

      if (candidates.length === 0) {
        commitAssignment(nodeId, null);
        return;
      }

      if (candidates.length === 1) {
        commitAssignment(nodeId, candidates[0].viewNodeId, candidates[0].packageName);
        return;
      }

      const innermost = candidates[0];
      if (innermost.distanceToBorder >= AMBIGUOUS_THRESHOLD) {
        commitAssignment(nodeId, innermost.viewNodeId, innermost.packageName);
        return;
      }

      setPendingDrop({
        droppedNodeId: nodeId,
        candidates,
        screenPos: { x: e.evt.clientX, y: e.evt.clientY },
      });
    },
    [shapes, boundsMap, commitAssignment],
  );

  const handleSelect = useCallback(
    (viewNodeId: string | null) => {
      if (!pendingDrop) return;
      const candidate = pendingDrop.candidates.find((c) => c.viewNodeId === viewNodeId);
      commitAssignment(pendingDrop.droppedNodeId, viewNodeId, candidate?.packageName);
      setPendingDrop(null);
    },
    [pendingDrop, commitAssignment],
  );

  const handleCancel = useCallback(() => {
    if (!pendingDrop) return;
    commitAssignment(pendingDrop.droppedNodeId, null);
    setPendingDrop(null);
  }, [pendingDrop, commitAssignment]);

  useEffect(() => {
    if (!pendingDrop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDrop, handleCancel]);

  const PickerComponent = pendingDrop ? (
    <PackageDropPicker
      candidates={pendingDrop.candidates}
      screenPos={pendingDrop.screenPos}
      onSelect={handleSelect}
      onCancel={handleCancel}
    />
  ) : null;

  return { pendingDrop, onDragEndWithPackageDetection, PackageDropPicker: PickerComponent };
}
