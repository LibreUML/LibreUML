import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import {
  crowsFootPrimitives,
  crowsFootDepth,
  FOOT,
  SPREAD,
  BAR,
  R,
  type CrowsFootGlyph,
} from '../crowsFoot';
import CrowsFootMarker from '../CrowsFootMarker';

vi.mock('react-konva');

const ALL: CrowsFootGlyph[] = ['ONE', 'MANY', 'EXACTLY_ONE', 'ZERO_OR_ONE', 'ONE_OR_MANY', 'ZERO_OR_MANY'];

describe('crowsFootPrimitives', () => {
  it('usa las constantes del plan', () => {
    expect({ FOOT, SPREAD, BAR, R }).toEqual({ FOOT: 14, SPREAD: 8, BAR: 8, R: 5 });
  });

  it('MANY: dos líneas desde el vértice (-14,0) al borde', () => {
    expect(crowsFootPrimitives('MANY')).toEqual({
      lines: [[-14, 0, 0, -8], [-14, 0, 0, 8]],
      circles: [],
    });
  });

  it('ONE: una barra en x=-8', () => {
    expect(crowsFootPrimitives('ONE')).toEqual({ lines: [[-8, -8, -8, 8]], circles: [] });
  });

  it('EXACTLY_ONE: barras en x=-8 y x=-14', () => {
    expect(crowsFootPrimitives('EXACTLY_ONE')).toEqual({
      lines: [[-8, -8, -8, 8], [-14, -8, -14, 8]],
      circles: [],
    });
  });

  it('ZERO_OR_ONE: barra en x=-8 y círculo en cx=-19', () => {
    expect(crowsFootPrimitives('ZERO_OR_ONE')).toEqual({
      lines: [[-8, -8, -8, 8]],
      circles: [{ cx: -19, cy: 0, r: 5 }],
    });
  });

  it('ONE_OR_MANY: pata más barra en x=-20', () => {
    expect(crowsFootPrimitives('ONE_OR_MANY')).toEqual({
      lines: [[-14, 0, 0, -8], [-14, 0, 0, 8], [-20, -8, -20, 8]],
      circles: [],
    });
  });

  it('ZERO_OR_MANY: pata más círculo en cx=-25', () => {
    expect(crowsFootPrimitives('ZERO_OR_MANY')).toEqual({
      lines: [[-14, 0, 0, -8], [-14, 0, 0, 8]],
      circles: [{ cx: -25, cy: 0, r: 5 }],
    });
  });

  it('nada se sale del lado de la entidad (x <= 0)', () => {
    for (const g of ALL) {
      const { lines, circles } = crowsFootPrimitives(g);
      for (const [x1, , x2] of lines) expect(Math.max(x1, x2)).toBeLessThanOrEqual(0);
      for (const c of circles) expect(c.cx + c.r).toBeLessThanOrEqual(0);
    }
  });

  it('devuelve objetos nuevos en cada llamada (no se comparte estado mutable)', () => {
    const a = crowsFootPrimitives('ONE_OR_MANY');
    a.lines[0][0] = 999;
    expect(crowsFootPrimitives('ONE_OR_MANY').lines[0][0]).toBe(-14);
  });
});

describe('crowsFootDepth', () => {
  it.each([
    ['MANY', 14],
    ['ONE', 8],
    ['EXACTLY_ONE', 14],
    ['ZERO_OR_ONE', 24],
    ['ONE_OR_MANY', 20],
    ['ZERO_OR_MANY', 30],
  ] as const)('%s → %i px', (g, depth) => {
    expect(crowsFootDepth(g)).toBe(depth);
  });
});

describe('CrowsFootMarker', () => {
  it.each(ALL)('dibuja %s rotado según la cara', (g) => {
    const { container } = render(
      <CrowsFootMarker glyph={g} x={100} y={50} face="Left" stroke="#333" />,
    );
    expect(container.firstChild).toMatchSnapshot();
  });

  it('angleOverride gana a la cara y dibuja una Line por línea y un Circle por círculo', () => {
    const { container } = render(
      <CrowsFootMarker glyph="ZERO_OR_MANY" x={0} y={0} face="Top" stroke="#333" angleOverride={33} />,
    );
    const group = container.firstChild as HTMLElement;
    expect(JSON.parse(group.getAttribute('data-props')!).rotation).toBe(33);
    expect(container.querySelectorAll('[data-konva="Line"]')).toHaveLength(2);
    const circle = container.querySelector('[data-konva="Circle"]')!;
    expect(JSON.parse(circle.getAttribute('data-props')!)).toMatchObject({ x: -25, y: 0, radius: 5, fill: '#f8fafc' });
  });
});
