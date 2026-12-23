import { Group, Line, Rect, Text } from 'react-konva';
import type { ArchLegendRow } from './archLegend';
import { measureTextWidth } from './measureText';

const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
const PAD = 10;
const ROW = 20;
const SWATCH = 22;
const SIZE = 12;

/**
 * Drawn on the canvas, not over it, so the PNG, the SVG and a decision's
 * picture carry it. It brings its own paper to read on any background.
 */
export function ArchLegendShape({ x, y, title, keyLabel, rows }: { x: number; y: number; title: string; keyLabel: string; rows: ArchLegendRow[] }) {
  if (rows.length === 0) return null;
  const widest = Math.max(...rows.map((r) => measureTextWidth(r.label, `${SIZE}px ${FONT}`)));
  const titleWidth = measureTextWidth(title, `bold ${SIZE + 1}px ${FONT}`);
  const width = Math.ceil(PAD * 2 + Math.max(SWATCH + 8 + widest, titleWidth) + 4);
  const height = PAD * 2 + ROW * (rows.length + 2);

  return (
    <Group x={x} y={y} listening={false}>
      <Rect width={width} height={height} fill="#ffffff" stroke="#9ca3af" strokeWidth={1} cornerRadius={6} />
      <Text x={PAD} y={PAD} text={title} fontFamily={FONT} fontSize={SIZE + 1} fontStyle="bold" fill="#111827" />
      <Text x={PAD} y={PAD + ROW} text={keyLabel} fontFamily={FONT} fontSize={SIZE} fontStyle="bold" fill="#6b7280" />
      {rows.map((row, i) => {
        const top = PAD + ROW * (i + 2);
        return (
          <Group key={row.label} y={top}>
            {row.fill ? (
              <Rect x={PAD} width={SWATCH} height={13} fill={row.fill} cornerRadius={3} />
            ) : (
              <Line points={[PAD, 6, PAD + SWATCH, 6]} stroke="#4b5563" strokeWidth={1.5} dash={row.dashed ? [5, 4] : undefined} />
            )}
            <Text x={PAD + SWATCH + 8} y={1} text={row.label} fontFamily={FONT} fontSize={SIZE} fill="#111827" />
          </Group>
        );
      })}
    </Group>
  );
}
