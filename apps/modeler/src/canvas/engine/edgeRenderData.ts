/** Everything an edge needs to be drawn, derived from the shapes it joins. */
import type { KonvaCanvasControllerResult } from '../hooks/useKonvaCanvasController';
import { shouldFloat, type NodeBounds, type NodeShape } from '../edges/geometry';
import { nodeOutlineOf } from '../edges/nodeOutline';
import { isArchFrame } from '../shapes/archNesting';
import { isInsideCollapsedPackage } from '../shapes/collapsedPackages';
import { isSystemBoundaryViewModel } from '../../adapters/view-models/node.view-model';

export interface EdgeRenderInput {
  shapes: KonvaCanvasControllerResult['shapes'];
  edges: KonvaCanvasControllerResult['edges'];
  boundsMap: ReadonlyMap<string, NodeBounds>;
  visibleNodeIds: ReadonlySet<string>;
  diagramType: string | undefined;
}

export function buildEdgeRenderData({ shapes, edges, boundsMap, visibleNodeIds, diagramType }: EdgeRenderInput) {
  // Floating anchors: default routing for UseCase diagrams so actor–usecase
  // associations enter radially instead of snapping to 8 fixed handles.
  const isUseCaseDiagram = diagramType === 'USE_CASE_DIAGRAM';
  // Outline for floating intersection: UseCase ovals and ER ovals → ellipse,
  // Chen relationships → diamond, everything else → rect (see nodeOutlineOf).
  const shapeOutlineOf = (nodeId: string): NodeShape =>
    nodeOutlineOf(shapes.find((sh) => sh.id === nodeId)?.data);

  // Packages and SystemBoundaries are containers — exclude them from obstacle avoidance
  // so edges route freely through their interiors.
  const nonPackageIds = new Set(
    shapes
      .filter((s) => s.type !== 'package' && !isSystemBoundaryViewModel(s.data) && !isArchFrame(s))
      .map((s) => s.id),
  );

  const isNodeInCollapsedPackage = (nodeId: string): boolean => {
    const shape = shapes.find((s) => s.id === nodeId);
    return !!shape && isInsideCollapsedPackage(shape, shapes);
  };

  return edges
    .map((edge) => {
      const isSelfLoop = edge.sourceId === edge.targetId;
      const sourceBounds = boundsMap.get(edge.sourceId);
      const targetBounds = isSelfLoop ? sourceBounds : boundsMap.get(edge.targetId);
      if (!sourceBounds || !targetBounds) return null;
      const isVisible =
        visibleNodeIds.has(edge.sourceId) || visibleNodeIds.has(edge.targetId);
      const shouldHideEdge =
        isNodeInCollapsedPackage(edge.sourceId) ||
        isNodeInCollapsedPackage(edge.targetId);
      const obstacles = isSelfLoop
        ? []
        : [...boundsMap.entries()]
            .filter(
              ([id]) =>
                id !== edge.sourceId && id !== edge.targetId && nonPackageIds.has(id),
            )
            .map(([, b]) => b);
      const floating = shouldFloat({
        isUseCaseDiagram,
        isSelfLoop,
        anchorLocked: edge.anchorLocked,
        routingMode: edge.routingMode,
      });
      const sourceShape = shapeOutlineOf(edge.sourceId);
      const targetShape = shapeOutlineOf(edge.targetId);
      return { edge, isSelfLoop, sourceBounds, targetBounds, isVisible, shouldHideEdge, obstacles, floating, sourceShape, targetShape };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null);
}

export type EdgeRenderData = ReturnType<typeof buildEdgeRenderData>[number];
