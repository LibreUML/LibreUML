import { useMemo } from 'react';
import { Group, Rect, Text, Line } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ErEntityViewModel } from '../../adapters/view-models/node.view-model';
import { resolveErColors } from '../tokens/colors';
import { borderDash } from './borderStyle';
import { erFont, textW, erRowLabel } from './erShared';

const BORDER_W = 2;
const H_PAD = 12;
const HEADER_H = 28;
const ROW_H = 20;
const MIN_ROWS_H = 12;
const INDENT = 14;
const CHEN_MIN_W = 140;
const CHEN_MIN_H = 56;
const CROWS_MIN_W = 160;

export interface ErEntityLayout {
  width: number;
  height: number;
  /** Crow's foot only. */
  headerH: number;
  rowH: number;
  rowsY: number;
  fontFamily: string;
  nameFont: number;
  rowFont: number;
}

export function computeErEntityLayout(vm: ErEntityViewModel): ErEntityLayout {
  const { family, size, scale } = erFont(vm);
  const nameFont = size + 1;
  const rowFont = size - 1;
  const nameW = textW(vm.name, nameFont, family, true);

  if (vm.notation === 'CHEN') {
    const width = Math.max(CHEN_MIN_W, nameW + 2 * H_PAD + (vm.isWeak ? 16 : 8)) ;
    const height = Math.max(CHEN_MIN_H * scale, CHEN_MIN_H);
    return { width, height, headerH: height, rowH: 0, rowsY: height, fontFamily: family, nameFont, rowFont };
  }

  const headerH = HEADER_H * scale;
  const rowH = ROW_H * scale;
  const rowWidths = vm.rows.map(
    (r) => textW(erRowLabel(r), rowFont, family) + 2 * H_PAD + r.depth * INDENT + (r.isKey || r.isPartialKey ? 28 : 0),
  );
  const width = Math.max(CROWS_MIN_W, nameW + 2 * H_PAD, ...rowWidths);
  const rowsH = vm.rows.length > 0 ? vm.rows.length * rowH : MIN_ROWS_H;
  return { width, height: headerH + rowsH + 6, headerH, rowH, rowsY: headerH + 3, fontFamily: family, nameFont, rowFont };
}

export function getErEntityShapeSize(vm: ErEntityViewModel): { width: number; height: number } {
  const { width, height } = computeErEntityLayout(vm);
  return { width, height };
}

interface Props {
  viewModel: ErEntityViewModel;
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

export default function ErEntityShape({
  viewModel: vm, x, y, selected, opacity, visible = true,
  onNodeClick, onDblClick, onContextMenu, draggable, onDragStart, onDragMove, onDragEnd,
}: Props) {
  const colors = resolveErColors();
  const layout = useMemo(() => computeErEntityLayout(vm), [vm]);
  const { width: W, height: H } = layout;
  const border = vm.colorOverride ?? colors.border;
  const borderW = vm.borderWidthOverride ?? BORDER_W;
  const dash = borderDash(vm.borderStyleOverride, borderW);
  const chen = vm.notation === 'CHEN';
  // Weak entity: double rectangle in Chen, rounded corners in crow's foot (IDEF1X dependent).
  const radius = !chen && vm.isWeak ? 10 : chen ? 0 : 4;

  return (
    <Group
      id={vm.id} x={x} y={y} opacity={opacity} visible={visible} listening
      draggable={draggable} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd}
      onClick={(e) => { e.cancelBubble = true; onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey); }}
      onDblClick={(e) => { e.cancelBubble = true; onDblClick?.(e); }}
      onContextMenu={(e) => { e.evt.preventDefault(); e.cancelBubble = true; onContextMenu?.(e, vm.id); }}
    >
      <Rect width={W} height={H} fill={colors.bg} stroke={border} strokeWidth={borderW}
        dash={dash} cornerRadius={radius} perfectDrawEnabled={false} />

      {chen && vm.isWeak && (
        <Rect x={4} y={4} width={W - 8} height={H - 8} stroke={border} strokeWidth={borderW}
          listening={false} perfectDrawEnabled={false} />
      )}

      {chen ? (
        <Text x={H_PAD} y={0} width={W - 2 * H_PAD} height={H} text={vm.name}
          fontSize={layout.nameFont} fontFamily={layout.fontFamily} fontStyle="bold"
          fill={colors.text} align="center" verticalAlign="middle"
          listening={false} perfectDrawEnabled={false} />
      ) : (
        <>
          <Rect width={W} height={layout.headerH} fill={vm.colorOverride ?? colors.headerBg}
            cornerRadius={[radius, radius, 0, 0]} listening={false} perfectDrawEnabled={false} />
          <Text x={H_PAD} y={0} width={W - 2 * H_PAD} height={layout.headerH} text={vm.name}
            fontSize={layout.nameFont} fontFamily={layout.fontFamily} fontStyle="bold"
            fill={colors.text} align="center" verticalAlign="middle"
            listening={false} perfectDrawEnabled={false} />
          <Line points={[0, layout.headerH, W, layout.headerH]} stroke={border}
            strokeWidth={borderW} listening={false} />
          {vm.rows.map((row, i) => {
            const rowY = layout.rowsY + i * layout.rowH;
            const text = erRowLabel(row);
            const tag = row.isKey ? 'PK' : row.isPartialKey ? 'PPK' : '';
            return (
              <Group key={row.id} listening={false}>
                {tag && (
                  <Text x={H_PAD - 4} y={rowY + 2} text={tag} fontSize={layout.rowFont - 2}
                    fontFamily={layout.fontFamily} fontStyle="bold" fill={colors.border}
                    perfectDrawEnabled={false} />
                )}
                <Text x={H_PAD + (tag ? 24 : 0) + row.depth * INDENT} y={rowY + 2}
                  width={W - 2 * H_PAD - (tag ? 24 : 0) - row.depth * INDENT} text={text}
                  fontSize={layout.rowFont} fontFamily={layout.fontFamily}
                  fontStyle={row.isKey ? 'bold' : 'normal'} fill={colors.textMuted}
                  textDecoration={row.isKey ? 'underline' : undefined}
                  perfectDrawEnabled={false} />
              </Group>
            );
          })}
        </>
      )}

      {selected && (
        <Rect x={-1} y={-1} width={W + 2} height={H + 2} stroke="#3b82f6" strokeWidth={2}
          dash={[6, 3]} cornerRadius={radius} listening={false} perfectDrawEnabled={false} />
      )}
    </Group>
  );
}
