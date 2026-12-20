import { Group, Circle, Text, Rect } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ErSpecializationViewModel } from '../../adapters/view-models/node.view-model';
import { resolveErColors } from '../tokens/colors';
import { ER_FONT_SANS } from './erShared';

const SIZE = 36;

export function getErSpecializationShapeSize(_vm: ErSpecializationViewModel): { width: number; height: number } {
  return { width: SIZE, height: SIZE };
}

interface Props {
  viewModel: ErSpecializationViewModel;
  x: number;
  y: number;
  selected?: boolean;
  opacity?: number;
  visible?: boolean;
  onNodeClick?: (id: string, ctrlKey: boolean) => void;
  onDblClick?: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, nodeId: string) => void;
  draggable?: boolean;
  onDragStart?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragMove?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragEnd?: (e: KonvaEventObject<MouseEvent>) => void;
}

/** EER specialization circle with `d` (disjoint) or `o` (overlapping). Provisional until the ISA phase. */
export default function ErSpecializationShape({
  viewModel: vm, x, y, selected, opacity, visible = true,
  onNodeClick, onDblClick, onContextMenu, draggable, onDragStart, onDragMove, onDragEnd,
}: Props) {
  const colors = resolveErColors();
  const border = vm.colorOverride ?? colors.border;
  return (
    <Group
      id={vm.id} x={x} y={y} opacity={opacity} visible={visible} listening
      draggable={draggable} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd}
      onClick={(e) => { e.cancelBubble = true; onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey); }}
      onDblClick={(e) => { e.cancelBubble = true; onDblClick?.(e); }}
      onContextMenu={(e) => { e.evt.preventDefault(); e.cancelBubble = true; onContextMenu?.(e, vm.id); }}
    >
      <Circle x={SIZE / 2} y={SIZE / 2} radius={SIZE / 2} fill={colors.bg} stroke={border}
        strokeWidth={vm.borderWidthOverride ?? 2} perfectDrawEnabled={false} />
      <Text x={0} y={0} width={SIZE} height={SIZE} text={vm.isDisjoint ? 'd' : 'o'} fontSize={14}
        fontFamily={ER_FONT_SANS} fontStyle="bold" fill={colors.text} align="center"
        verticalAlign="middle" listening={false} perfectDrawEnabled={false} />
      {selected && (
        <Rect x={-1} y={-1} width={SIZE + 2} height={SIZE + 2} stroke="#3b82f6" strokeWidth={2}
          dash={[6, 3]} cornerRadius={SIZE / 2} listening={false} perfectDrawEnabled={false} />
      )}
    </Group>
  );
}
