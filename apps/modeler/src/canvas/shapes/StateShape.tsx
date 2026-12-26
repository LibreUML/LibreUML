import { useState } from 'react';
import { Group, Rect, Text, Line } from 'react-konva';
import type { StateViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import ResizeHandles from './ResizeHandles';
import {
  STATE_BODY_PAD as BODY_PAD, STATE_FONT as FONT, STATE_FONT_FAMILY as FONT_SANS, STATE_LINE_H as LINE_H,
  STATE_MIN_H as MIN_H, STATE_PAD_X as PAD_X, STATE_TITLE_H as TITLE_H, stateSize,
} from '../engine/stateSizes';

const FILL = '#2a2110';
const BORDER = '#f59e0b';
const SELECTED = '#22d3ee';
const TEXT = '#fef3c7';
const SUBTEXT = '#fcd34d';

interface StateShapeProps extends NodeShapeProps<StateViewModel> {
  /** Something being dragged would end up inside it. */
  isDropTarget?: boolean;
  onResizeEnd?: (id: string, width: number, height: number) => void;
}

/** UML 2.5 §14.2: a rounded rectangle, its name on top, its behaviours below and, when composite, its states. */
export default function StateShape({ viewModel: vm, isDropTarget, onResizeEnd, ...props }: StateShapeProps) {
  const committed = stateSize(vm);
  // The size being pulled, until it is saved.
  const [pulled, setPulled] = useState<{ width: number; height: number } | null>(null);
  const { width: W, height: H } = pulled ?? committed;
  const fontSize = vm.fontSizeOverride ?? FONT;
  const fontFamily = vm.fontFamilyOverride ?? FONT_SANS;
  const hasBody = vm.behaviours.length > 0;
  // A name alone sits in the middle of the box; with behaviours or states inside, it heads it.
  const headed = hasBody || H > MIN_H;

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Rect
        width={W}
        height={H}
        cornerRadius={14}
        fill={vm.colorOverride ?? FILL}
        stroke={props.selected || isDropTarget ? SELECTED : BORDER}
        strokeWidth={props.selected || isDropTarget ? 2.5 : (vm.borderWidthOverride ?? 1.5)}
        dash={borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5)}
        perfectDrawEnabled={false}
      />
      <Text
        x={PAD_X}
        y={headed ? (TITLE_H - fontSize) / 2 : (H - fontSize) / 2}
        width={W - PAD_X * 2}
        height={fontSize}
        text={vm.label}
        fontSize={fontSize}
        fontFamily={fontFamily}
        fontStyle="bold"
        fill={TEXT}
        align="center"
        ellipsis
        wrap="none"
        listening={false}
        perfectDrawEnabled={false}
      />
      {hasBody && (
        <>
          <Line points={[0, TITLE_H, W, TITLE_H]} stroke={BORDER} strokeWidth={1} listening={false} />
          {vm.behaviours.map((line, i) => (
            <Text
              key={i}
              x={PAD_X}
              y={TITLE_H + BODY_PAD + i * LINE_H}
              width={W - PAD_X * 2}
              text={line}
              fontSize={fontSize - 1}
              fontFamily={fontFamily}
              fill={SUBTEXT}
              ellipsis
              wrap="none"
              listening={false}
              perfectDrawEnabled={false}
            />
          ))}
        </>
      )}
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
