import { describe, it, expect } from 'vitest';
import { edgeIntersection } from '../geometry';

// Caja 130×72 (tamaño base del rombo Chen), no centrada en el origen.
const B = { x: 100, y: 50, width: 130, height: 72 };
const C = { x: B.x + B.width / 2, y: B.y + B.height / 2 };
const HW = B.width / 2;
const HH = B.height / 2;

// Cara dominante = la de geometry.ts (relativa al aspecto): con hw > hh las
// diagonales a 45° salen por arriba/abajo.
const DIRS: Array<[string, number, number, string]> = [
  ['E', 1, 0, 'Right'],
  ['NE', 1, -1, 'Top'],
  ['N', 0, -1, 'Top'],
  ['NW', -1, -1, 'Top'],
  ['W', -1, 0, 'Left'],
  ['SW', -1, 1, 'Bottom'],
  ['S', 0, 1, 'Bottom'],
  ['SE', 1, 1, 'Bottom'],
];

describe('edgeIntersection — rombo', () => {
  it.each(DIRS)('dirección %s cae sobre el borde del rombo', (_name, dx, dy, face) => {
    const to = { x: C.x + dx * 500, y: C.y + dy * 500 };
    const p = edgeIntersection(B, C, to, 'diamond');
    const lx = p.x - C.x;
    const ly = p.y - C.y;
    expect(Math.abs(lx) / HW + Math.abs(ly) / HH).toBeCloseTo(1, 10);
    // El punto está en el rayo pedido (mismo sentido).
    expect(Math.sign(lx)).toBe(Math.sign(dx));
    expect(Math.sign(ly)).toBe(Math.sign(dy));
    expect(p.face).toBe(face);
  });

  it('los ejes caen en los vértices', () => {
    expect(edgeIntersection(B, C, { x: C.x + 10, y: C.y }, 'diamond')).toMatchObject({ x: B.x + B.width, y: C.y });
    expect(edgeIntersection(B, C, { x: C.x, y: C.y - 10 }, 'diamond')).toMatchObject({ x: C.x, y: B.y });
  });

  it('la diagonal queda dentro de la caja, más cerca del centro que el rectángulo', () => {
    const to = { x: C.x + 100, y: C.y + 100 };
    const d = edgeIntersection(B, C, to, 'diamond');
    const r = edgeIntersection(B, C, to, 'rect');
    expect(Math.hypot(d.x - C.x, d.y - C.y)).toBeLessThan(Math.hypot(r.x - C.x, r.y - C.y));
  });

  it('from === to degenera al vértice derecho', () => {
    expect(edgeIntersection(B, C, C, 'diamond')).toMatchObject({ x: B.x + B.width, y: C.y, face: 'Right' });
  });

  it('no cambia rect ni elipse (sin regresión)', () => {
    const to = { x: C.x + 100, y: C.y + 30 };
    const rect = edgeIntersection(B, C, to, 'rect');
    expect(rect.x).toBeCloseTo(B.x + B.width, 10);
    const ell = edgeIntersection(B, C, to, 'ellipse');
    const ex = (ell.x - C.x) / HW;
    const ey = (ell.y - C.y) / HH;
    expect(ex * ex + ey * ey).toBeCloseTo(1, 10);
  });
});
