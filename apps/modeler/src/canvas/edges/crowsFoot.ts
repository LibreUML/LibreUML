/**
 * crowsFoot.ts — geometría pura de los glifos de pata de gallo (plan ER §3.1).
 *
 * Sin React ni Konva: la misma lista de primitivas la dibujan el lienzo
 * (`CrowsFootMarker.tsx`) y, más adelante, la exportación SVG (`svgCrowsFoot`),
 * así que la geometría se define una sola vez.
 *
 * Convención (igual que EdgeMarker.tsx): la punta está en (0,0) sobre el borde
 * de la entidad, el cuerpo del glifo se extiende hacia −x y el llamador rota el
 * grupo con `faceToMarkerAngle(face)` o con el ángulo de llegada flotante.
 *
 * El glifo describe la cardinalidad leída en el extremo de la entidad; la
 * elección (min,max) → glifo vive en el dominio (`crowsFootGlyphFor`).
 */
import type { CrowsFootGlyph } from '../../core/domain/er/erCardinality';

export type { CrowsFootGlyph };

/** Largo de la pata, desde el borde hasta el vértice. */
export const FOOT = 14;
/** Media abertura de la pata en el borde de la entidad. */
export const SPREAD = 8;
/** Media altura de una barra. */
export const BAR = 8;
/** Radio del círculo ("cero"). */
export const R = 5;

export type CrowsFootLine = [x1: number, y1: number, x2: number, y2: number];

export interface CrowsFootPrimitives {
  lines: CrowsFootLine[];
  /** Se rellenan con el fondo del lienzo para tapar la línea de la arista. */
  circles: Array<{ cx: number; cy: number; r: number }>;
}

/** Barra perpendicular a la línea en `x`. */
const bar = (x: number): CrowsFootLine => [x, -BAR, x, BAR];

/** Pata: dos líneas desde el vértice (−FOOT,0) hasta el borde; la púa central es la propia arista. */
const foot = (): CrowsFootLine[] => [
  [-FOOT, 0, 0, -SPREAD],
  [-FOOT, 0, 0, SPREAD],
];

/** Primitivas en coordenadas locales (punta en (0,0), cuerpo hacia −x). */
export function crowsFootPrimitives(g: CrowsFootGlyph): CrowsFootPrimitives {
  switch (g) {
    case 'MANY':
      return { lines: foot(), circles: [] };
    case 'ONE':
      return { lines: [bar(-8)], circles: [] };
    case 'EXACTLY_ONE':
      return { lines: [bar(-8), bar(-14)], circles: [] };
    case 'ZERO_OR_ONE':
      return { lines: [bar(-8)], circles: [{ cx: -19, cy: 0, r: R }] };
    case 'ONE_OR_MANY':
      return { lines: [...foot(), bar(-20)], circles: [] };
    case 'ZERO_OR_MANY':
      return { lines: foot(), circles: [{ cx: -25, cy: 0, r: R }] };
  }
}

/**
 * Píxeles que ocupa el glifo a lo largo de la línea, medidos desde la punta:
 * el punto más alejado de (0,0) en −x. Sirve para separar las etiquetas.
 */
export function crowsFootDepth(g: CrowsFootGlyph): number {
  const { lines, circles } = crowsFootPrimitives(g);
  let depth = 0;
  for (const [x1, , x2] of lines) depth = Math.max(depth, -x1, -x2);
  for (const c of circles) depth = Math.max(depth, -(c.cx - c.r));
  return depth;
}
