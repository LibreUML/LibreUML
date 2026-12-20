/**
 * CrowsFootMarker — grupo Konva que dibuja un glifo de pata de gallo en el
 * extremo de una arista ER (plan §3.1).
 *
 * Solo recorre `crowsFootPrimitives`; no decide el glifo ni toca EdgeMarker.tsx,
 * así que el render UML no cambia. Misma convención que EdgeMarker: punta en
 * (0,0), cuerpo hacia −x, grupo rotado por `angleOverride ?? faceToMarkerAngle(face)`.
 */
import { Group, Line, Circle } from 'react-konva';
import { faceToMarkerAngle, type AnchorFace } from './geometry';
import { crowsFootPrimitives, type CrowsFootGlyph } from './crowsFoot';

function getCanvasBg(): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--canvas-base').trim() || '#f8fafc'
  );
}

interface CrowsFootMarkerProps {
  glyph: CrowsFootGlyph;
  x: number;
  y: number;
  face: AnchorFace;
  stroke: string;
  /** Rotación explícita (grados); gana a faceToMarkerAngle(face). */
  angleOverride?: number;
  strokeWidth?: number;
}

export default function CrowsFootMarker({
  glyph,
  x,
  y,
  face,
  stroke,
  angleOverride,
  strokeWidth = 2,
}: CrowsFootMarkerProps) {
  const rotation = angleOverride ?? faceToMarkerAngle(face);
  const { lines, circles } = crowsFootPrimitives(glyph);
  const bg = getCanvasBg();

  return (
    <Group x={x} y={y} rotation={rotation} listening={false}>
      {lines.map((pts, i) => (
        <Line
          key={`l${i}`}
          points={pts}
          stroke={stroke}
          strokeWidth={strokeWidth}
          lineCap="round"
          perfectDrawEnabled={false}
        />
      ))}
      {circles.map((c, i) => (
        <Circle
          key={`c${i}`}
          x={c.cx}
          y={c.cy}
          radius={c.r}
          fill={bg}
          stroke={stroke}
          strokeWidth={strokeWidth}
          perfectDrawEnabled={false}
        />
      ))}
    </Group>
  );
}
