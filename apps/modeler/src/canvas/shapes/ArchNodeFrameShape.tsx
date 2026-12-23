import { Group, Rect, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ArchElementViewModel } from '../../adapters/view-models/node.view-model';
import { archTag } from './ArchElementShape';
import { borderDash } from './borderStyle';

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** A grey that reads on the dark canvas and on a white export. */
const INK = '#8a93a6';
/** Barely there, so lines and contents read through, but the inside can be grabbed. */
const WASH = 'rgba(138, 147, 166, 0.07)';
const PAD = 10;

interface ArchNodeFrameShapeProps {
  viewModel: ArchElementViewModel;
  x: number;
  y: number;
  width: number;
  height: number;
  selected?: boolean;
  opacity?: number;
  visible?: boolean;
  draggable?: boolean;
  onNodeClick?: (id: string, ctrlKey: boolean) => void;
  onDblClick?: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, nodeId: string) => void;
  onDragStart?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragMove?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragEnd?: (e: KonvaEventObject<MouseEvent>) => void;
}

/** A deployment node: a frame that names what it is at the bottom, and how many of it run. */
export default function ArchNodeFrameShape({
  viewModel: vm, x, y, width, height, selected, opacity, visible = true, draggable,
  onNodeClick, onDblClick, onContextMenu, onDragStart, onDragMove, onDragEnd,
}: ArchNodeFrameShapeProps) {
  const family = vm.fontFamilyOverride ?? FONT;
  const ink = vm.colorOverride ?? INK;
  const strokeW = vm.borderWidthOverride ?? (selected ? 2.5 : 1.5);
  const times = vm.replicas && vm.replicas > 1 ? `×${vm.replicas}` : '';

  return (
    <Group
      id={vm.id}
      x={x}
      y={y}
      opacity={opacity}
      visible={visible}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onClick={(e) => {
        e.cancelBubble = true;
        onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey);
      }}
      onDblClick={(e) => {
        e.cancelBubble = true;
        // Two quick right-clicks count as a double click too.
        if (e.evt.button !== 2) onDblClick?.(e);
      }}
      onContextMenu={(e) => {
        e.evt.preventDefault();
        e.cancelBubble = true;
        onContextMenu?.(e, vm.id);
      }}
    >
      <Rect
        width={width}
        height={height}
        cornerRadius={8}
        fill={WASH}
        stroke={selected ? '#f59e0b' : ink}
        strokeWidth={strokeW}
        dash={borderDash(vm.borderStyleOverride, strokeW)}
        perfectDrawEnabled={false}
      />
      <Text x={PAD} y={height - 34} width={width - PAD * 2 - (times ? 40 : 0)} text={vm.name} wrap="none" ellipsis fontFamily={family} fontSize={13} fontStyle="bold" fill={ink} listening={false} />
      <Text x={PAD} y={height - 17} width={width - PAD * 2} text={archTag(vm)} wrap="none" ellipsis fontFamily={family} fontSize={11} fill={ink} listening={false} />
      {times && <Text x={width - PAD - 40} y={height - 34} width={40} align="right" text={times} fontFamily={family} fontSize={13} fontStyle="bold" fill={ink} listening={false} />}
    </Group>
  );
}
