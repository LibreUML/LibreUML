import { useMemo } from 'react';
import { Group, Rect, Text, Line } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ErRelationshipViewModel } from '../../adapters/view-models/node.view-model';
import { resolveErColors } from '../tokens/colors';
import { borderDash } from './borderStyle';
import { erFont, textW, erRowLabel } from './erShared';

const BORDER_W = 2;
const CHEN_MIN_W = 130;
const CHEN_MIN_H = 72;
const PILL_H = 26;
const ROW_H = 18;
const H_PAD = 12;

export interface ErRelationshipLayout {
  width: number;
  height: number;
  fontFamily: string;
  nameFont: number;
  rowFont: number;
  rowH: number;
  /** Crow's foot with attributes: the compact table's header height. */
  headerH: number;
  /** Crow's foot, plain binary relationship: just its name on the line. */
  inline: boolean;
}

export function computeErRelationshipLayout(vm: ErRelationshipViewModel): ErRelationshipLayout {
  const { family, size, scale } = erFont(vm);
  const nameFont = size;
  const rowFont = size - 2;
  const nameW = textW(vm.name, nameFont, family, true);

  if (vm.notation === 'CHEN') {
    // A diamond needs ~1.8x the text width to contain it.
    const width = Math.max(CHEN_MIN_W, nameW * 1.8 + 24 + (vm.isIdentifying ? 16 : 0));
    return { width, height: CHEN_MIN_H * scale, fontFamily: family, nameFont, rowFont, rowH: 0, headerH: 0, inline: false };
  }

  const headerH = PILL_H * scale;
  if (vm.rows.length === 0) {
    // Information Engineering draws a relationship as a line with a label. A box
    // remains only where a line cannot say it (attributes, or not two ends).
    // Same width either way, so connecting the second end never moves the label.
    const inline = vm.participantCount === 2;
    const width = Math.max(56, nameW + 2 * H_PAD);
    return { width, height: headerH, fontFamily: family, nameFont, rowFont, rowH: 0, headerH, inline };
  }
  const rowH = ROW_H * scale;
  const rowWidths = vm.rows.map((r) => textW(erRowLabel(r), rowFont, family) + 2 * H_PAD);
  return {
    width: Math.max(120, nameW + 2 * H_PAD, ...rowWidths),
    height: headerH + vm.rows.length * rowH + 4,
    fontFamily: family, nameFont, rowFont, rowH, headerH, inline: false,
  };
}

export function getErRelationshipShapeSize(vm: ErRelationshipViewModel): { width: number; height: number } {
  const { width, height } = computeErRelationshipLayout(vm);
  return { width, height };
}

interface Props {
  viewModel: ErRelationshipViewModel;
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

export default function ErRelationshipShape({
  viewModel: vm, x, y, selected, opacity, visible = true,
  onNodeClick, onDblClick, onContextMenu, draggable, onDragStart, onDragMove, onDragEnd,
}: Props) {
  const colors = resolveErColors();
  const layout = useMemo(() => computeErRelationshipLayout(vm), [vm]);
  const { width: W, height: H } = layout;
  const border = vm.colorOverride ?? colors.relBorder;
  const borderW = vm.borderWidthOverride ?? BORDER_W;
  const dash = borderDash(vm.borderStyleOverride, borderW);
  const chen = vm.notation === 'CHEN';
  const diamond = [W / 2, 0, W, H / 2, W / 2, H, 0, H / 2];
  const inset = 7;
  const innerW = W - inset * 2 * (W / H);
  const innerDiamond = [W / 2, inset, W - inset * (W / H) * 1.0, H / 2, W / 2, H - inset, inset * (W / H), H / 2];
  void innerW;

  return (
    <Group
      id={vm.id} x={x} y={y} opacity={opacity} visible={visible} listening
      draggable={draggable} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd}
      onClick={(e) => { e.cancelBubble = true; onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey); }}
      onDblClick={(e) => { e.cancelBubble = true; onDblClick?.(e); }}
      onContextMenu={(e) => { e.evt.preventDefault(); e.cancelBubble = true; onContextMenu?.(e, vm.id); }}
    >
      {chen ? (
        <>
          <Line points={diamond} closed fill={colors.relBg} stroke={border} strokeWidth={borderW}
            dash={dash} perfectDrawEnabled={false} />
          {vm.isIdentifying && (
            <Line points={innerDiamond} closed stroke={border} strokeWidth={borderW}
              listening={false} perfectDrawEnabled={false} />
          )}
          <Text x={W * 0.2} y={0} width={W * 0.6} height={H} text={vm.name}
            fontSize={layout.nameFont} fontFamily={layout.fontFamily} fontStyle="bold"
            fill={colors.text} align="center" verticalAlign="middle"
            listening={false} perfectDrawEnabled={false} />
        </>
      ) : layout.inline ? (
        <>
          {/* Invisible, but it keeps the label clickable and draggable; an unnamed one
              gets a faint outline so it can still be found. */}
          <Rect width={W} height={H} fill="transparent" perfectDrawEnabled={false}
            cornerRadius={H / 2} stroke={vm.name ? undefined : border}
            strokeWidth={vm.name ? 0 : 1} dash={[4, 3]} opacity={1} />
          <Text x={0} y={0} width={W} height={H} text={vm.name}
            fontSize={layout.nameFont} fontFamily={layout.fontFamily} fontStyle="bold"
            fill={colors.text} align="center" verticalAlign="middle"
            listening={false} perfectDrawEnabled={false} />
        </>
      ) : (
        <>
          <Rect width={W} height={H} fill={colors.relBg} stroke={border} strokeWidth={borderW}
            dash={dash} cornerRadius={layout.rowH === 0 ? H / 2 : 6} perfectDrawEnabled={false} />
          <Text x={H_PAD / 2} y={0} width={W - H_PAD} height={layout.headerH} text={vm.name}
            fontSize={layout.nameFont} fontFamily={layout.fontFamily} fontStyle="bold"
            fill={colors.text} align="center" verticalAlign="middle"
            listening={false} perfectDrawEnabled={false} />
          {vm.rows.length > 0 && (
            <>
              <Line points={[0, layout.headerH, W, layout.headerH]} stroke={border}
                strokeWidth={borderW} listening={false} />
              {vm.rows.map((row, i) => (
                <Text key={row.id} x={H_PAD} y={layout.headerH + 2 + i * layout.rowH}
                  width={W - 2 * H_PAD} text={erRowLabel(row)} fontSize={layout.rowFont}
                  fontFamily={layout.fontFamily} fill={colors.textMuted}
                  listening={false} perfectDrawEnabled={false} />
              ))}
            </>
          )}
        </>
      )}

      {selected && (
        <Rect x={-1} y={-1} width={W + 2} height={H + 2} stroke="#3b82f6" strokeWidth={2}
          dash={[6, 3]} listening={false} perfectDrawEnabled={false} />
      )}
    </Group>
  );
}
