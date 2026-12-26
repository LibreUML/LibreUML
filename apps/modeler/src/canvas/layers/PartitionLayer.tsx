/** Activity swimlanes: the backmost layer. */
import type { ComponentProps } from 'react';
import { Layer } from 'react-konva';
import PartitionShape from '../shapes/PartitionShape';
import { isActivityPartitionViewModel, type ActivityPartitionViewModel } from '../../adapters/view-models/node.view-model';
import type { LayerGeometry } from './layerGeometry';

interface PartitionLayerProps extends Omit<LayerGeometry, 'shapes'> {
  hoveredPartitionId: string | null;
  handlePartitionDblClick: (shapeId: string) => void;
  handleNodeContextMenu: ComponentProps<typeof PartitionShape>['onContextMenu'];
  handlePartitionResizeEnd: ComponentProps<typeof PartitionShape>['onResizeEnd'];
}

export default function PartitionLayer({
  sortedShapes, positionOverrides, visibleNodeIds, boundsMap, selectedIds, hoveredPartitionId, handlePartitionDblClick, handleNodeContextMenu, handlePartitionResizeEnd,
}: PartitionLayerProps) {
  return (
    <Layer name="partitions">
      {sortedShapes
        .filter((shape) => isActivityPartitionViewModel(shape.data))
        .map((shape) => {
          const pos = positionOverrides.get(shape.id) ?? { x: shape.x, y: shape.y };
          const vm = shape.data as ActivityPartitionViewModel;
          const isVisible = visibleNodeIds.has(shape.id);
          const bounds = boundsMap.get(shape.id);
          const dropHighlight = hoveredPartitionId === shape.id ? 'valid' : null;

          return (
            <PartitionShape
              key={shape.id}
              viewModel={vm}
              x={pos.x}
              y={pos.y}
              width={bounds?.width ?? vm.width}
              height={bounds?.height ?? 200}
              selected={selectedIds.has(shape.id)}
              dropHighlight={dropHighlight}
              onDblClick={() => handlePartitionDblClick(shape.id)}
              onContextMenu={handleNodeContextMenu}
              onResizeEnd={handlePartitionResizeEnd}
              visible={isVisible}
            />
          );
        })}
    </Layer>
  );
}
