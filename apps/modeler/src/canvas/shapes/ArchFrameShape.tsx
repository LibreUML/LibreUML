import { Group, Rect, Text } from 'react-konva';
import type { Box } from './archFrame';

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
/** A grey that reads on the dark canvas and on a white export. */
const INK = '#8a93a6';

export function ArchFrameShape({ x, y, width, height, name, kind }: Box & { name: string; kind: string }) {
  return (
    <Group id="arch-frame" x={x} y={y} listening={false}>
      <Rect width={width} height={height} stroke={INK} strokeWidth={1.5} dash={[8, 6]} cornerRadius={8} />
      <Text x={10} y={height - 34} text={name} fontFamily={FONT} fontSize={13} fontStyle="bold" fill={INK} />
      <Text x={10} y={height - 17} text={`[${kind}]`} fontFamily={FONT} fontSize={11} fill={INK} />
    </Group>
  );
}
