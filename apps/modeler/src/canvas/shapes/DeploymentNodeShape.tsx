import { useState } from 'react';
import { Group, Rect, Text, Line } from 'react-konva';
import type { DeploymentNodeViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import ResizeHandles from './ResizeHandles';
import {
  DP_FONT, DP_FONT_FAMILY, DP_LINE_H, DP_PAD_X, DP_PAD_Y, DP_SMALL_FONT, NODE_KEYWORD, deploymentNodeSize,
} from '../engine/deploymentSizes';

const FILL = '#0c1d2b';
const SIDE = '#123049';
const BORDER = '#38bdf8';
const SELECTED = '#22d3ee';
const TEXT = '#e0f2fe';
const SUBTEXT = '#7dd3fc';
/** How deep the box looks. Drawn outside its bounds, so lines meet the front face. */
const DEPTH = 10;

interface DeploymentNodeShapeProps extends NodeShapeProps<DeploymentNodeViewModel> {
  /** Something being dragged would end up inside it. */
  isDropTarget?: boolean;
  onResizeEnd?: (id: string, width: number, height: number) => void;
}

/** UML 2.5 §19.4: a node is a box seen in perspective, with its keyword and name on top. */
export default function DeploymentNodeShape({ viewModel: vm, isDropTarget, onResizeEnd, ...props }: DeploymentNodeShapeProps) {
  const committed = deploymentNodeSize(vm);
  // The size being pulled, until it is saved.
  const [pulled, setPulled] = useState<{ width: number; height: number } | null>(null);
  const { width: W, height: H } = pulled ?? committed;
  const fontSize = vm.fontSizeOverride ?? DP_FONT;
  const fontFamily = vm.fontFamilyOverride ?? DP_FONT_FAMILY;
  const keyword = NODE_KEYWORD[vm.nodeType];
  const lit = props.selected || isDropTarget;
  const stroke = lit ? SELECTED : BORDER;
  const strokeWidth = lit ? 2.5 : (vm.borderWidthOverride ?? 1.5);
  const dash = borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5);
  const face = { closed: true, fill: SIDE, stroke, strokeWidth, dash, perfectDrawEnabled: false, listening: false };
  const centred = {
    x: DP_PAD_X, width: W - DP_PAD_X * 2, align: 'center', ellipsis: true, wrap: 'none', fontFamily,
    listening: false, perfectDrawEnabled: false,
  };

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Line points={[0, 0, DEPTH, -DEPTH, W + DEPTH, -DEPTH, W, 0]} {...face} />
      <Line points={[W, 0, W + DEPTH, -DEPTH, W + DEPTH, H - DEPTH, W, H]} {...face} />
      <Rect width={W} height={H} fill={vm.colorOverride ?? FILL} stroke={stroke} strokeWidth={strokeWidth} dash={dash} perfectDrawEnabled={false} />
      {keyword && <Text {...centred} y={DP_PAD_Y} text={keyword} fontSize={DP_SMALL_FONT} fill={SUBTEXT} />}
      <Text {...centred} y={DP_PAD_Y + (keyword ? DP_LINE_H : 0)} text={vm.label} fontSize={fontSize} fontStyle="bold" fill={TEXT} />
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
