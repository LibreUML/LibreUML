import { Group, Line, Rect, Text } from 'react-konva';
import type { ObjectInstanceViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import {
  OB_FONT, OB_FONT_FAMILY, OB_HEADER_H, OB_LINE_H, OB_PAD_X, OB_SLOT_FONT, objectHeading, objectSize, slotLine,
} from '../engine/objectSizes';

const FILL = '#1c1917';
const BORDER = '#fbbf24';
const SELECTED = '#22d3ee';
const TEXT = '#fef3c7';
const SUBTEXT = '#fde68a';

/** UML 2.5 §9.8: an instance is a box with «name : Class» underlined, and its slots under it. */
export default function ObjectInstanceShape({ viewModel: vm, ...props }: NodeShapeProps<ObjectInstanceViewModel>) {
  const { width: W, height: H } = objectSize(vm);
  const fontFamily = vm.fontFamilyOverride ?? OB_FONT_FAMILY;
  const stroke = props.selected ? SELECTED : BORDER;
  const strokeWidth = props.selected ? 2.5 : (vm.borderWidthOverride ?? 1.5);
  const text = {
    x: OB_PAD_X, width: W - OB_PAD_X * 2, ellipsis: true, wrap: 'none', fontFamily,
    listening: false, perfectDrawEnabled: false,
  };

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Rect
        width={W}
        height={H}
        fill={vm.colorOverride ?? FILL}
        stroke={stroke}
        strokeWidth={strokeWidth}
        dash={borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5)}
        perfectDrawEnabled={false}
      />
      <Text
        {...text}
        y={(OB_HEADER_H - (vm.fontSizeOverride ?? OB_FONT)) / 2}
        align="center"
        text={objectHeading(vm)}
        fontSize={vm.fontSizeOverride ?? OB_FONT}
        fontStyle="bold"
        textDecoration="underline"
        fill={TEXT}
      />
      {vm.slots.length > 0 && (
        <Line points={[0, OB_HEADER_H, W, OB_HEADER_H]} stroke={stroke} strokeWidth={1} listening={false} perfectDrawEnabled={false} />
      )}
      {vm.slots.map((slot, index) => (
        <Text
          key={slot.name}
          {...text}
          y={OB_HEADER_H + 6 + index * OB_LINE_H}
          text={slotLine(slot)}
          fontSize={OB_SLOT_FONT}
          fill={SUBTEXT}
        />
      ))}
    </Group>
  );
}
