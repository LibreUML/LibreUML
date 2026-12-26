import { Group, Rect, Text, Line } from 'react-konva';
import type { ArtifactViewModel } from '../../adapters/view-models/node.view-model';
import { borderDash } from './borderStyle';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';
import {
  ARTIFACT_ICON_W, DP_FONT, DP_FONT_FAMILY, DP_LINE_H, DP_PAD_X, DP_PAD_Y, DP_SMALL_FONT, artifactSize,
} from '../engine/deploymentSizes';

const FILL = '#111c2e';
const BORDER = '#a5b4fc';
const SELECTED = '#22d3ee';
const TEXT = '#e0e7ff';
const SUBTEXT = '#a5b4fc';
const ICON_H = 18;
const FOLD = 5;

/** UML 2.5 §19.3: a rectangle with «artifact», its name and the mark of a document. */
export default function ArtifactShape({ viewModel: vm, ...props }: NodeShapeProps<ArtifactViewModel>) {
  const { width: W, height: H } = artifactSize(vm);
  const fontSize = vm.fontSizeOverride ?? DP_FONT;
  const fontFamily = vm.fontFamilyOverride ?? DP_FONT_FAMILY;
  const stroke = props.selected ? SELECTED : BORDER;
  const text = {
    x: DP_PAD_X, width: W - DP_PAD_X * 2 - ARTIFACT_ICON_W, align: 'center', ellipsis: true, wrap: 'none', fontFamily,
    listening: false, perfectDrawEnabled: false,
  };
  const iconX = W - ARTIFACT_ICON_W - 8;

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      <Rect
        width={W}
        height={H}
        fill={vm.colorOverride ?? FILL}
        stroke={stroke}
        strokeWidth={props.selected ? 2.5 : (vm.borderWidthOverride ?? 1.5)}
        dash={borderDash(vm.borderStyleOverride, vm.borderWidthOverride ?? 1.5)}
        perfectDrawEnabled={false}
      />
      <Text {...text} y={DP_PAD_Y} text="«artifact»" fontSize={DP_SMALL_FONT} fill={SUBTEXT} />
      <Text {...text} y={DP_PAD_Y + DP_LINE_H} text={vm.label} fontSize={fontSize} fontStyle="bold" fill={TEXT} />
      {vm.fileName && <Text {...text} y={DP_PAD_Y + DP_LINE_H * 2 + 2} text={vm.fileName} fontSize={DP_SMALL_FONT} fill={SUBTEXT} />}
      <Line
        points={[
          iconX, 6, iconX + ARTIFACT_ICON_W - FOLD - 2, 6, iconX + ARTIFACT_ICON_W - 2, 6 + FOLD,
          iconX + ARTIFACT_ICON_W - 2, 6 + ICON_H, iconX, 6 + ICON_H,
        ]}
        closed
        stroke={stroke}
        strokeWidth={1}
        listening={false}
        perfectDrawEnabled={false}
      />
    </Group>
  );
}
