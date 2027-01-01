/** What the layers need to know to place their shapes, and how nodes react. */
import type { ComponentProps } from 'react';
import type { KonvaCanvasControllerResult } from '../hooks/useKonvaCanvasController';
import type { useConnectionDraw } from '../interactions/useConnectionDraw';
import type { NodeBounds } from '../edges/geometry';
import type PackageShape from '../shapes/PackageShape';

type Shapes = KonvaCanvasControllerResult['shapes'];
type NodeProps = ComponentProps<typeof PackageShape>;

export interface LayerGeometry {
  shapes: Shapes;
  /** The same shapes, in drawing order. */
  sortedShapes: Shapes;
  positionOverrides: ReadonlyMap<string, { x: number; y: number }>;
  visibleNodeIds: ReadonlySet<string>;
  boundsMap: Map<string, NodeBounds>;
  selectedIds: ReadonlySet<string>;
}

export interface NodeInteraction {
  connectionDraw: Pick<ReturnType<typeof useConnectionDraw>, 'candidateValidity' | 'hoveredBoundaryId'>;
  guardedDragStart: NodeProps['onDragStart'];
  handleDragMove: NodeProps['onDragMove'];
  handleDragEnd: NodeProps['onDragEnd'];
  onNodeClick: NodeProps['onNodeClick'];
  handleNodeContextMenu: NonNullable<NodeProps['onContextMenu']>;
}
