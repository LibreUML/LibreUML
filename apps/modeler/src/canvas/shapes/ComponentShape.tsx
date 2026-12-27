import { useState } from 'react';
import { Group, Rect, Text } from 'react-konva';
import ResizeHandles from './ResizeHandles';
import type { ComponentViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import {
  ARTIFACT_ICON_W, DP_FONT, DP_FONT_FAMILY, DP_LINE_H, DP_PAD_X, DP_PAD_Y, DP_SMALL_FONT, componentSize,
} from '../engine/deploymentSizes';

const FILL = '#1a1730';
const BORDER = '#c4b5fd';
const SELECTED = '#22d3ee';
const TEXT = '#ede9fe';
const SUBTEXT = '#c4b5fd';

interface ComponentShapeProps extends NodeShapeProps<ComponentViewModel> {
  /** Something being dragged would end up inside it. */
  isDropTarget?: boolean;
  onResizeEnd?: (id: string, width: number, height: number) => void;
}

/** UML 2.5 §11.6: a rectangle with «component», its name and the component mark. */
export default function ComponentShape({ viewModel: vm, isDropTarget, onResizeEnd, ...props }: ComponentShapeProps) {
  // The size being pulled, until it is saved.
  const [pulled, setPulled] = useState<{ width: number; height: number } | null>(null);
  const { width: W, height: H } = pulled ?? componentSize(vm);
  const fontSize = vm.fontSizeOverride ?? DP_FONT;
  const fontFamily = vm.fontFamilyOverride ?? DP_FONT_FAMILY;
  const lit = props.selected || isDropTarget;
  const stroke = lit ? SELECTED : BORDER;
  const fill = vm.colorOverride ?? FILL;
  const text = {
    x: DP_PAD_X, width: W - DP_PAD_X * 2 - ARTIFACT_ICON_W, align: 'center', ellipsis: true, wrap: 'none', fontFamily,
    listening: false, perfectDrawEnabled: false,
  };
  const iconX = W - ARTIFACT_ICON_W - 4;
  const mark = { fill, stroke, strokeWidth: 1, listening: false, perfectDrawEnabled: false };

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Rect
        width={W}
        height={H}
        fill={fill}
        stroke={stroke}
        strokeWidth={lit ? 2.5 : (vm.borderWidthOverride ?? 1.5)}
        dash={borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5)}
        perfectDrawEnabled={false}
      />
      <Text {...text} y={DP_PAD_Y} text="«component»" fontSize={DP_SMALL_FONT} fill={SUBTEXT} />
      <Text {...text} y={DP_PAD_Y + DP_LINE_H} text={vm.label} fontSize={fontSize} fontStyle="bold" fill={TEXT} />
      <Rect x={iconX} y={6} width={ARTIFACT_ICON_W - 4} height={16} {...mark} />
      <Rect x={iconX - 4} y={9} width={8} height={4} {...mark} />
      <Rect x={iconX - 4} y={15} width={8} height={4} {...mark} />
      {props.selected && onResizeEnd && (
        <ResizeHandles
          w={W}
          h={H}
          minW={vm.minWidth}
          minH={vm.minHeight}
          onResize={(width, height) => setPulled({ width, height })}
          onCommit={(width, height) => {
            setPulled(null);
            onResizeEnd(vm.id, width, height);
          }}
        />
      )}
    </Group>
  );
}
