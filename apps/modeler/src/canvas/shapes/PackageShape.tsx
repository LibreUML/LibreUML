import { useMemo, useRef, useEffect } from 'react';
import { Group, Rect, Text, Shape, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { Context } from 'konva/lib/Context';
import type { Shape as KonvaShape } from 'konva/lib/Shape';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { PackageViewModel } from '../../adapters/view-models/node.view-model';
import { measureTextWidth } from './measureText';
import { borderDash } from './borderStyle';
import { computePackageSize } from '../engine/packageLayout';
import type { NodeBounds } from '../edges/geometry';

const TAB_W = 80;
const TAB_H = 24;
const BORDER_W = 2;
const TEXT_PAD = 8;
const FONT_SIZE = 12;
const FONT_FAMILY = 'Inter, ui-sans-serif, system-ui, sans-serif';
const ICON_SIZE = 10;

function getCSSVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function resolvePackageColors(customColor?: string) {
  const text = getCSSVar('--text-primary');
  const border = getCSSVar('--uml-class-border');
  const bg = customColor || getCSSVar('--surface-secondary');
  const tabBg = getCSSVar('--surface-hover');
  
  return { text, border, bg, tabBg };
}

/** The size of a package that holds `childBounds`, being drawn at `origin`. */
export function getPackageShapeSize(
  vm: Pick<PackageViewModel, 'collapsed'>,
  childBounds: readonly NodeBounds[] = [],
  origin: { x: number; y: number } = { x: 0, y: 0 },
): { width: number; height: number } {
  return computePackageSize(origin, childBounds, vm.collapsed);
}

export interface PackageShapeProps {
  viewModel: PackageViewModel;
  x: number;
  y: number;
  width?: number;
  height?: number;
  childBounds?: Array<{ x: number; y: number; width: number; height: number }>;
  selected?: boolean;
  opacity?: number;
  visible?: boolean;
  dropHighlight?: 'valid' | 'invalid' | null;
  onNodeClick?: (id: string, ctrlKey: boolean) => void;
  onDblClick?: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, nodeId: string) => void;
  onToggleCollapse?: (id: string) => void;
  draggable?: boolean;
  onDragStart?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragMove?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragEnd?: (e: KonvaEventObject<MouseEvent>) => void;
  /** Final size on release, plus the origin shift caused by left/top anchors. */
  onResizeEnd?: (id: string, width: number, height: number, dx?: number, dy?: number) => void;
}

export default function PackageShape({
  viewModel: vm,
  x,
  y,
  width: providedWidth,
  height: providedHeight,
  childBounds,
  selected,
  opacity,
  visible = true,
  dropHighlight,
  onNodeClick,
  onDblClick,
  onContextMenu,
  onToggleCollapse,
  draggable,
  onDragStart,
  onDragMove,
  onDragEnd,
  onResizeEnd,
}: PackageShapeProps) {
  const colors = resolvePackageColors(vm.color);
  // Per-node border width / line style override.
  const borderW = vm.borderWidth ?? BORDER_W;
  const borderDashArr = borderDash(vm.borderStyle, borderW);

  const { width: W, height: H } = useMemo(() => {
    if (providedWidth !== undefined && providedHeight !== undefined) {
      return { width: providedWidth, height: providedHeight };
    }
    return getPackageShapeSize(vm, childBounds, { x, y });
  }, [vm, providedWidth, providedHeight, childBounds, x, y]);

  // Minimum dimensions enforced during resize (child bounds + padding, ignoring stored user size)
  const { width: minW, height: minH } = useMemo(
    () => getPackageShapeSize(vm, childBounds, { x, y }),
    [vm, childBounds, x, y],
  );

  const groupRef = useRef<Konva.Group>(null);
  const trRef = useRef<Konva.Transformer>(null);

  const showTransformer = selected && !vm.collapsed && !!onResizeEnd;

  useEffect(() => {
    if (!showTransformer) return;
    const tr = trRef.current;
    const group = groupRef.current;
    if (!tr || !group) return;
    tr.nodes([group]);
    tr.getLayer()?.batchDraw();
    return () => { tr.nodes([]); };
  }, [showTransformer]);

  // Re-sync anchor positions when the package's own size changes (e.g. after
  // onResizeEnd commits a new width/height) — the Transformer only tracks the
  // Group node's own transform, not its children's dimensions.
  useEffect(() => {
    if (!showTransformer) return;
    trRef.current?.forceUpdate();
    trRef.current?.getLayer()?.batchDraw();
  }, [showTransformer, W, H]);

  const tabW = useMemo(() => {
    const textW = measureTextWidth(vm.name, `${FONT_SIZE}px ${FONT_FAMILY}`);
    return Math.max(TAB_W, textW + 2 * TEXT_PAD + ICON_SIZE + 4);
  }, [vm.name]);

  const dropStroke = dropHighlight === 'valid' ? '#22c55e' : dropHighlight === 'invalid' ? '#ef4444' : null;
  const dropStrokeWidth = dropHighlight ? 3 : 0;

  return (
    <>
    <Group
      ref={groupRef}
      id={vm.id}
      x={x}
      y={y}
      opacity={opacity}
      visible={visible}
      listening={true}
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
        onDblClick?.(e);
      }}
      onContextMenu={(e) => {
        e.evt.preventDefault();
        e.cancelBubble = true;
        onContextMenu?.(e, vm.id);
      }}
    >
      <Rect
        x={0}
        y={0}
        width={tabW}
        height={TAB_H}
        fill={colors.tabBg}
        stroke={colors.border}
        strokeWidth={borderW}
        dash={borderDashArr}
        cornerRadius={[2, 2, 0, 0]}
        perfectDrawEnabled={false}
      />

      <Text
        x={TEXT_PAD}
        y={TAB_H / 2 - FONT_SIZE / 2}
        text={vm.name}
        fontSize={FONT_SIZE}
        fontFamily={FONT_FAMILY}
        fontStyle="bold"
        fill={colors.text}
        listening={false}
        perfectDrawEnabled={false}
      />

      <Shape
        sceneFunc={(ctx: Context, shape: KonvaShape) => {
          ctx.beginPath();
          const left = tabW - TEXT_PAD - ICON_SIZE;
          const middle = TAB_H / 2;
          if (vm.collapsed) {
            ctx.moveTo(left, middle - 4);
            ctx.lineTo(left + 6, middle);
            ctx.lineTo(left, middle + 4);
          } else {
            ctx.moveTo(left, middle - 3);
            ctx.lineTo(left + 8, middle - 3);
            ctx.lineTo(left + 4, middle + 3);
          }
          ctx.closePath();
          ctx.fillStrokeShape(shape);
        }}
        fill={colors.text}
        listening={true}
        onClick={(e) => {
          e.cancelBubble = true;
          onToggleCollapse?.(vm.id);
        }}
        hitFunc={(ctx: Context, shape: KonvaShape) => {
          ctx.beginPath();
          ctx.rect(
            tabW - TEXT_PAD - ICON_SIZE - 4,
            TAB_H / 2 - 8,
            ICON_SIZE + 8,
            16
          );
          ctx.closePath();
          ctx.fillStrokeShape(shape);
        }}
        perfectDrawEnabled={false}
      />

      {!vm.collapsed && (
        <Rect
          x={0}
          y={TAB_H}
          width={W}
          height={H - TAB_H}
          fill={colors.bg}
          stroke={colors.border}
          strokeWidth={borderW}
          dash={borderDashArr}
          perfectDrawEnabled={false}
        />
      )}

      {vm.collapsed && vm.childCount > 0 && (
        <Text
          x={tabW + 8}
          y={TAB_H / 2 - FONT_SIZE / 2}
          text={`(${vm.childCount})`}
          fontSize={FONT_SIZE - 2}
          fontFamily={FONT_FAMILY}
          fill={colors.text}
          opacity={0.6}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {dropStroke && (
        <Rect
          x={-dropStrokeWidth / 2}
          y={-dropStrokeWidth / 2}
          width={W + dropStrokeWidth}
          height={H + dropStrokeWidth}
          stroke={dropStroke}
          strokeWidth={dropStrokeWidth}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {selected && (
        <Rect
          x={-1}
          y={-1}
          width={W + 2}
          height={H + 2}
          stroke="#22d3ee"
          strokeWidth={2}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}
    </Group>

    {showTransformer && (
      <Transformer
        ref={trRef}
        rotateEnabled={false}
        keepRatio={false}
        borderEnabled={false}
        anchorSize={8}
        onMouseDown={(e) => { e.cancelBubble = true; }}
        boundBoxFunc={(oldBox, newBox) => {
          const stageScale = groupRef.current?.getStage()?.scaleX() ?? 1;
          if (newBox.width < minW * stageScale || newBox.height < minH * stageScale) {
            return oldBox;
          }
          return newBox;
        }}
        onTransformEnd={() => {
          const node = groupRef.current;
          if (!node) return;
          const sx = node.scaleX();
          const sy = node.scaleY();
          node.scaleX(1);
          node.scaleY(1);
          // A left/top anchor also moves the group's origin. react-konva never
          // re-applies an x/y prop that didn't change, so put the node back and
          // report the delta — the store commit is what actually moves it.
          const dx = node.x() - x;
          const dy = node.y() - y;
          node.x(x);
          node.y(y);
          onResizeEnd?.(vm.id, Math.max(minW, W * sx), Math.max(minH, H * sy), dx, dy);
        }}
      />
    )}
    </>
  );
}
