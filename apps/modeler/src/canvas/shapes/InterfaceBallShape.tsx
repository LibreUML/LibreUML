import { Circle, Group, Rect, Text } from 'react-konva';
import type { InterfaceBallViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import { BALL_SIZE, DP_FONT, DP_FONT_FAMILY } from '../engine/deploymentSizes';
import { measureTextWidth } from './measureText';

const FILL = '#1a1730';
const BORDER = '#c4b5fd';
const SELECTED = '#22d3ee';
const TEXT = '#ede9fe';

/** UML 2.5 §10.4: an interface as a ball, which lines provide or plug a socket around. */
export default function InterfaceBallShape({ viewModel: vm, ...props }: NodeShapeProps<InterfaceBallViewModel>) {
  const fontSize = vm.fontSizeOverride ?? DP_FONT;
  const fontFamily = vm.fontFamilyOverride ?? DP_FONT_FAMILY;
  const radius = BALL_SIZE / 2;
  const nameWidth = Math.ceil(measureTextWidth(vm.label, `${fontSize}px ${fontFamily}`)) + 4;

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      {/* A square the size of the ball, so that the whole of it can be grabbed. */}
      <Rect width={BALL_SIZE} height={BALL_SIZE} fill="transparent" />
      <Circle
        x={radius}
        y={radius}
        radius={radius}
        fill={vm.colorOverride ?? FILL}
        stroke={props.selected ? SELECTED : BORDER}
        strokeWidth={props.selected ? 2.5 : (vm.borderWidthOverride ?? 1.5)}
        dash={borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5)}
        perfectDrawEnabled={false}
      />
      <Text
        x={radius - nameWidth / 2}
        y={BALL_SIZE + 4}
        width={nameWidth}
        align="center"
        wrap="none"
        text={vm.label}
        fontSize={fontSize}
        fontFamily={fontFamily}
        fill={TEXT}
        perfectDrawEnabled={false}
      />
    </Group>
  );
}
