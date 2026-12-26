import { Group, Rect, Text, Line } from 'react-konva';
import type { StateViewModel } from '../../adapters/view-models/node.view-model';
import { measureTextWidth } from './measureText';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';

const FONT_SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
const FONT = 13;
const FILL = '#2a2110';
const BORDER = '#f59e0b';
const SELECTED = '#22d3ee';
const TEXT = '#fef3c7';
const SUBTEXT = '#fcd34d';

const PAD_X = 14;
const MIN_W = 130;
const MIN_H = 48;
const MAX_W = 320;
const TITLE_H = 30;
const LINE_H = 16;
const BODY_PAD = 6;

/** A state sizes itself to its name and behaviours unless the user gave it a size. */
export function getStateShapeSize(vm: StateViewModel): { width: number; height: number } {
  const fontSize = vm.fontSizeOverride ?? FONT;
  const fontFamily = vm.fontFamilyOverride ?? FONT_SANS;
  const widths = [
    measureTextWidth(vm.label, `bold ${fontSize}px ${fontFamily}`),
    ...vm.behaviours.map((line) => measureTextWidth(line, `${fontSize - 1}px ${fontFamily}`)),
  ];
  const width = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(Math.max(...widths)) + PAD_X * 2));
  const body = vm.behaviours.length ? vm.behaviours.length * LINE_H + BODY_PAD * 2 : 0;
  const height = Math.max(MIN_H, TITLE_H + body);
  return {
    width: Math.max(width, vm.manualWidth ?? 0),
    height: Math.max(height, vm.manualHeight ?? 0),
  };
}

/** UML 2.5 §14.2: a rounded rectangle, its name on top and its behaviours below. */
export default function StateShape({ viewModel: vm, ...props }: NodeShapeProps<StateViewModel>) {
  const { width: W, height: H } = getStateShapeSize(vm);
  const fontSize = vm.fontSizeOverride ?? FONT;
  const fontFamily = vm.fontFamilyOverride ?? FONT_SANS;
  const hasBody = vm.behaviours.length > 0;
  // A name alone sits in the middle of the box; with behaviours it heads it.
  const headed = hasBody || H > MIN_H;

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Rect
        width={W}
        height={H}
        cornerRadius={14}
        fill={vm.colorOverride ?? FILL}
        stroke={props.selected ? SELECTED : BORDER}
        strokeWidth={props.selected ? 2.5 : (vm.borderWidthOverride ?? 1.5)}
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
    </Group>
  );
}
