/** Packages and the frames of architecture views, which sit behind the edges. */
import type { ComponentProps } from 'react';
import { Layer } from 'react-konva';
import PackageShape from '../shapes/PackageShape';
import { ArchFrameShape } from '../shapes/ArchFrameShape';
import ArchNodeFrameShape from '../shapes/ArchNodeFrameShape';
import { isArchFrame } from '../shapes/archNesting';
import { isInsideCollapsedPackage } from '../shapes/collapsedPackages';
import { type ArchElementViewModel, isPackageViewModel, type PackageViewModel } from '../../adapters/view-models/node.view-model';
import type { NodeBounds } from '../edges/geometry';
import type { LayerGeometry, NodeInteraction } from './layerGeometry';

interface PackageLayerProps extends LayerGeometry, NodeInteraction {
  archDecor: { frame?: ComponentProps<typeof ArchFrameShape> | null } | null;
  dragPositions: ReadonlyMap<string, { x: number; y: number }> | null;
  packageChildBoundsMap: Map<string, NodeBounds[]>;
  hoveredPackageId: string | null;
  isHoverValid: boolean;
  onRenamePackage: (id: string) => void;
  handleToggleCollapse: ComponentProps<typeof PackageShape>['onToggleCollapse'];
  handlePackageResizeEnd: ComponentProps<typeof PackageShape>['onResizeEnd'];
}

export default function PackageLayer({
  shapes, sortedShapes, positionOverrides, visibleNodeIds, boundsMap, selectedIds, connectionDraw, guardedDragStart, handleDragMove, handleDragEnd, onNodeClick, handleNodeContextMenu, archDecor, dragPositions, packageChildBoundsMap, hoveredPackageId, isHoverValid, onRenamePackage, handleToggleCollapse, handlePackageResizeEnd,
}: PackageLayerProps) {
  return (
    <Layer name="packages">
      {archDecor?.frame && <ArchFrameShape {...archDecor.frame} />}
      {sortedShapes.filter(isArchFrame).map((shape) => {
        const box = boundsMap.get(shape.id)!;
        // While it is the one being carried, Konva places it: its props must hold still.
        const at = dragPositions?.has(shape.id) ? positionOverrides.get(shape.id) ?? shape : box;
        return (
          <ArchNodeFrameShape
            key={shape.id}
            viewModel={shape.data as ArchElementViewModel}
            x={at.x}
            y={at.y}
            width={box.width}
            height={box.height}
            selected={selectedIds.has(shape.id)}
            opacity={connectionDraw.candidateValidity?.get(shape.id) === false ? 0.3 : undefined}
            visible={visibleNodeIds.has(shape.id)}
            draggable
            onDragStart={guardedDragStart}
            onDragMove={handleDragMove}
            onDragEnd={handleDragEnd}
            onNodeClick={onNodeClick}
            onDblClick={() => (shape.data as ArchElementViewModel).onOpenProps?.()}
            onContextMenu={handleNodeContextMenu}
          />
        );
      })}
      {sortedShapes
        .filter((shape) => isPackageViewModel(shape.data))
        .map((shape) => {
          const pos = positionOverrides.get(shape.id) ?? { x: shape.x, y: shape.y };
          const vm = shape.data as PackageViewModel;
          const isVisible = visibleNodeIds.has(shape.id);
          
          const isDescendantOfCollapsed = isInsideCollapsedPackage(shape, shapes);
          
          const dropHighlight = 
            hoveredPackageId === shape.id 
              ? (isHoverValid ? 'valid' : 'invalid')
              : null;
          const pkgBounds = boundsMap.get(shape.id);
          
          return (
            <PackageShape
              key={shape.id}
              viewModel={vm}
              x={pos.x}
              y={pos.y}
              width={pkgBounds?.width}
              height={pkgBounds?.height}
              childBounds={packageChildBoundsMap.get(shape.id)}
              selected={selectedIds.has(shape.id)}
              dropHighlight={dropHighlight}
              onDblClick={() => onRenamePackage(shape.id)}
              onToggleCollapse={handleToggleCollapse}
              onResizeEnd={handlePackageResizeEnd}
              draggable
              onDragStart={guardedDragStart}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
              onNodeClick={onNodeClick}
              onContextMenu={handleNodeContextMenu}
              visible={isVisible && !isDescendantOfCollapsed}
            />
          );
        })}
    </Layer>
  );
}
