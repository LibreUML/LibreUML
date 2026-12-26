/** Every shape that is neither a container behind the edges nor a swimlane. */
import type { ComponentProps, RefObject } from 'react';
import { Layer } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { renderShape, type NodeShapeRenderProps } from '../ShapeRouter';
import { NODE_KIND_DESCRIPTORS, type NodeDragEnd, type NodeEditor, type NodeResize } from '../nodeKindDescriptors';
import { getNodeKind } from '../../adapters/view-models/node-kind';
import { ArchLegendShape } from '../shapes/ArchLegendShape';
import { isArchFrame } from '../shapes/archNesting';
import { isInsideCollapsedPackage } from '../shapes/collapsedPackages';
import { isActivityPartitionViewModel, isPackageViewModel, isStateViewModel, isUseCaseViewModel, type AnyNodeViewModel } from '../../adapters/view-models/node.view-model';
import type { LayerGeometry, NodeInteraction } from './layerGeometry';

interface NodeLayerProps extends LayerGeometry, Omit<NodeInteraction, 'handleDragEnd'> {
  archDecor: { legend: ComponentProps<typeof ArchLegendShape> } | null;
  stageRef: RefObject<Konva.Stage | null>;
  editorHandlers: Record<NodeEditor, ((shapeId: string, vm: AnyNodeViewModel, e: KonvaEventObject<MouseEvent>) => void) | undefined>;
  dragEndHandlers: Record<NodeDragEnd, NodeShapeRenderProps['onDragEnd']>;
  resizeHandlers: Record<NodeResize, NodeShapeRenderProps['onResizeEnd']>;
  dismissUcHover: () => void;
  handleUseCaseMouseEnter: NodeShapeRenderProps['onMouseEnter'];
  handleUseCaseMouseLeave: NodeShapeRenderProps['onMouseLeave'];
  handleLifelineTimelineReset: NodeShapeRenderProps['onResetTimeline'];
  hoveredPackageId: string | null;
  hoveredStructuredId: string | null;
  /** Draw the composite states, which sit behind the transitions between what they hold. */
  composites?: boolean;
}

export default function NodeLayer({
  shapes, sortedShapes, positionOverrides, visibleNodeIds, selectedIds, connectionDraw, guardedDragStart, handleDragMove, onNodeClick, handleNodeContextMenu, archDecor, stageRef, editorHandlers, dragEndHandlers, resizeHandlers, dismissUcHover, handleUseCaseMouseEnter, handleUseCaseMouseLeave, handleLifelineTimelineReset, hoveredPackageId, hoveredStructuredId, composites = false,
}: NodeLayerProps) {
  return (
    <Layer name={composites ? 'composites' : 'nodes'}>
      {sortedShapes
        .filter((shape) => !isPackageViewModel(shape.data) && !isActivityPartitionViewModel(shape.data) && !isArchFrame(shape))
        .filter((shape) => (isStateViewModel(shape.data) && !!shape.data.composite) === composites)
        .map((shape) => {
          const pos = positionOverrides.get(shape.id) ?? { x: shape.x, y: shape.y };
          const vm = shape.data;
          const isVisible = visibleNodeIds.has(shape.id);
          
          const isDescendantOfCollapsed = isInsideCollapsedPackage(shape, shapes);
          
          // A0 (ADR-0009): what this kind can do is read from its
          // descriptor; only the closures still live here.
          const descriptor = NODE_KIND_DESCRIPTORS[getNodeKind(vm) ?? 'class'];

          const editor = editorHandlers[descriptor.editor];
          const onDblClick = editor
            ? (e: KonvaEventObject<MouseEvent>) => {
                // Konva also counts two quick right-clicks as a double click,
                // which would open the editor instead of the context menu.
                if (e.evt.button === 2) return;
                editor(shape.id, vm, e);
              }
            : undefined;

          const onContextMenu = isUseCaseViewModel(vm)
            ? (e: KonvaEventObject<PointerEvent>, nodeId: string) => {
                dismissUcHover();
                handleNodeContextMenu(e, nodeId);
              }
            : handleNodeContextMenu;

          // Vertical-only, store-backed drag: messages, the slot-anchored
          // derived elements, and movable fragment containers lock X and
          // persist Y. The lifeline is the mirror case, locking Y.
          const isVerticalDrag = descriptor.dragAxis === 'vertical';
          // Strong highlight: while connecting, dim nodes that are illegal
          // targets for the active relation so legal ones stand out.
          const connectDimmed = connectionDraw.candidateValidity?.get(shape.id) === false;
          return renderShape(vm, {
            key: shape.id,
            x: pos.x,
            y: pos.y,
            selected: selectedIds.has(shape.id),
            opacity: connectDimmed ? 0.3 : undefined,
            draggable: descriptor.draggable,
            visible: isVisible && !isDescendantOfCollapsed,
            onDragStart: isVerticalDrag ? undefined : guardedDragStart,
            onDragMove: isVerticalDrag ? undefined : handleDragMove,
            onDragEnd: dragEndHandlers[descriptor.dragEnd],
            dragBoundFunc: isVerticalDrag
              ? (p: { x: number; y: number }) => {
                  // Pin X in screen space (dragBoundFunc is absolute), else
                  // a panned/zoomed canvas snaps the glyph on the click.
                  const stage = stageRef.current;
                  const scale = stage?.scaleX() ?? 1;
                  const stageOffX = stage?.x() ?? 0;
                  return { x: pos.x * scale + stageOffX, y: p.y };
                }
              : descriptor.dragAxis === 'horizontal'
              ? (p: { x: number; y: number }) => {
                  const stage = stageRef.current;
                  const scale = stage?.scaleX() ?? 1;
                  const stageOffY = stage?.y() ?? 0;
                  return { x: p.x, y: pos.y * scale + stageOffY };
                }
              : undefined,
            onNodeClick,
            onDblClick,
            onContextMenu,
            onMouseEnter: handleUseCaseMouseEnter,
            onMouseLeave: handleUseCaseMouseLeave,
            onResizeEnd: resizeHandlers[descriptor.resize],
            onResetTimeline: descriptor.resetTimeline
              ? handleLifelineTimelineReset
              : undefined,
            isDropTarget: hoveredPackageId === shape.id || hoveredStructuredId === shape.id,
          });
        })}
      {!composites && archDecor && <ArchLegendShape {...archDecor.legend} />}
    </Layer>
  );
}
