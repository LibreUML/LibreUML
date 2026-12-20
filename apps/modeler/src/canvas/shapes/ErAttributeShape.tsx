import { useMemo } from 'react';
import { Group, Ellipse, Text, Line, Rect } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ErAttributeViewModel } from '../../adapters/view-models/node.view-model';
import { resolveErColors } from '../tokens/colors';
import { borderDash } from './borderStyle';
import { erFont, textW } from './erShared';

const BORDER_W = 1.5;
const MIN_W = 112;
const MIN_H = 40;

export interface ErAttributeLayout {
  width: number;
  height: number;
  fontFamily: string;
  font: number;
  /** Width of the rendered name, for the key underline. */
  textWidth: number;
}

export function computeErAttributeLayout(vm: ErAttributeViewModel): ErAttributeLayout {
  const { family, size, scale } = erFont(vm);
  const textWidth = textW(vm.name, size, family, vm.isKey);
  return {
    width: Math.max(MIN_W, textWidth * 1.35 + 24),
    height: MIN_H * scale,
    fontFamily: family,
    font: size,
    textWidth,
  };
}

export function getErAttributeShapeSize(vm: ErAttributeViewModel): { width: number; height: number } {
  const { width, height } = computeErAttributeLayout(vm);
  return { width, height };
}

interface Props {
  viewModel: ErAttributeViewModel;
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

/**
 * Chen attribute oval. Key = underlined name, partial key = dashed underline,
 * multivalued = double oval, derived = dashed oval.
 */
export default function ErAttributeShape({
  viewModel: vm, x, y, selected, opacity, visible = true,
  onNodeClick, onDblClick, onContextMenu, draggable, onDragStart, onDragMove, onDragEnd,
}: Props) {
  const colors = resolveErColors();
  const layout = useMemo(() => computeErAttributeLayout(vm), [vm]);
  const { width: W, height: H } = layout;
  const border = vm.colorOverride ?? colors.attrBorder;
  const borderW = vm.borderWidthOverride ?? BORDER_W;
  const dash = vm.isDerived ? [6, 4] : borderDash(vm.borderStyleOverride, borderW);
  const underlineY = H / 2 + layout.font / 2 + 1;
  const underlineX = (W - layout.textWidth) / 2;

  return (
    <Group
      id={vm.id} x={x} y={y} opacity={opacity} visible={visible} listening
      draggable={draggable} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd}
      onClick={(e) => { e.cancelBubble = true; onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey); }}
      onDblClick={(e) => { e.cancelBubble = true; onDblClick?.(e); }}
      onContextMenu={(e) => { e.evt.preventDefault(); e.cancelBubble = true; onContextMenu?.(e, vm.id); }}
    >
      <Ellipse x={W / 2} y={H / 2} radiusX={W / 2} radiusY={H / 2} fill={colors.attrBg}
        stroke={border} strokeWidth={borderW} dash={dash} perfectDrawEnabled={false} />
      {vm.isMultivalued && (
        <Ellipse x={W / 2} y={H / 2} radiusX={W / 2 - 4} radiusY={H / 2 - 4} stroke={border}
          strokeWidth={borderW} dash={dash} listening={false} perfectDrawEnabled={false} />
      )}
      <Text x={8} y={0} width={W - 16} height={H} text={vm.name} fontSize={layout.font}
        fontFamily={layout.fontFamily} fontStyle={vm.isKey ? 'bold' : 'normal'} fill={colors.text}
        align="center" verticalAlign="middle" listening={false} perfectDrawEnabled={false} />
      {(vm.isKey || vm.isPartialKey) && (
        <Line points={[underlineX, underlineY, underlineX + layout.textWidth, underlineY]}
          stroke={colors.text} strokeWidth={1} dash={vm.isPartialKey && !vm.isKey ? [4, 3] : undefined}
          listening={false} />
      )}
      {selected && (
        <Rect x={-1} y={-1} width={W + 2} height={H + 2} stroke="#3b82f6" strokeWidth={2}
          dash={[6, 3]} cornerRadius={H / 2} listening={false} perfectDrawEnabled={false} />
      )}
    </Group>
  );
}
