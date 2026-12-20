import { describe, it, expect, vi } from 'vitest';

vi.mock('../../shapes/measureText', () => ({
  measureTextWidth: (t: string) => t.length * 7,
}));

import { diagramToSvg } from '../diagramToSvg';
import { svgCrowsFoot } from '../erSvg';
import { crowsFootPrimitives, type CrowsFootGlyph } from '../../edges/crowsFoot';
import { getErAttributeShapeSize } from '../../shapes/ErAttributeShape';
import { getErEntityShapeSize } from '../../shapes/ErEntityShape';
import { resolveErColors } from '../../tokens/colors';
import type { ShapeDescriptor, EdgeDescriptor } from '../../types/canvas.types';
import type {
  ErAttributeViewModel,
  ErEntityViewModel,
  ErRelationshipViewModel,
  ErRowVM,
  ErSpecializationViewModel,
} from '../../../adapters/view-models/node.view-model';

const OPTS = { backgroundColor: '#ffffff', transparent: false };

const row = (over: Partial<ErRowVM> = {}): ErRowVM => ({
  id: 'r', label: 'name', isKey: false, isPartialKey: false, isMultivalued: false, isDerived: false, depth: 0, ...over,
});
const entity = (over: Partial<ErEntityViewModel> = {}): ErEntityViewModel => ({
  __brand: 'erEntity', id: 'E', domainId: 'e', name: 'Student', notation: 'CROWS_FOOT',
  isWeak: false, rows: [], ...over,
});
const rel = (over: Partial<ErRelationshipViewModel> = {}): ErRelationshipViewModel => ({
  __brand: 'erRelationship', id: 'R', domainId: 'r', name: 'enrolls', notation: 'CHEN',
  isIdentifying: false, rows: [], participantCount: 2, ...over,
});
const attr = (over: Partial<ErAttributeViewModel> = {}): ErAttributeViewModel => ({
  __brand: 'erAttribute', id: 'A', domainId: 'a', name: 'id',
  isKey: false, isPartialKey: false, isMultivalued: false, isDerived: false, ...over,
});
const spec = (over: Partial<ErSpecializationViewModel> = {}): ErSpecializationViewModel => ({
  __brand: 'erSpecialization', id: 'S', domainId: 's', isDisjoint: true, isTotal: false, ...over,
});

const shape = (vm: ShapeDescriptor['data'], x: number, y: number): ShapeDescriptor => ({
  id: vm.id, type: 'class', x, y, data: vm,
});

function erEdge(over: Partial<EdgeDescriptor> = {}): EdgeDescriptor {
  return {
    id: 'ed', sourceId: 'R', targetId: 'E', kind: 'ER_PARTICIPATION',
    routingMode: 'straight', er: { notation: 'CROWS_FOOT' }, ...over,
  } as EdgeDescriptor;
}

/** Extrae los atributos numéricos de todos los <line> de un fragmento. */
function linesIn(svg: string): number[][] {
  return [...svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
    .map((m) => m.slice(1, 5).map(Number));
}

describe('diagramToSvg — ER shapes (Chen)', () => {
  it('entidad Chen: rect con nombre centrado; débil añade un segundo rect', () => {
    const strong = diagramToSvg([shape(entity({ notation: 'CHEN' }), 0, 0)], [], OPTS);
    const weak = diagramToSvg([shape(entity({ notation: 'CHEN', isWeak: true }), 0, 0)], [], OPTS);
    expect(strong).toContain('>Student</text>');
    expect(strong).not.toContain('Class');
    // Fondo + rect de entidad vs. fondo + rect + rect interior.
    expect((weak.match(/<rect /g) ?? []).length).toBe((strong.match(/<rect /g) ?? []).length + 1);
  });

  it('relación Chen: rombo; identificante añade rombo interior', () => {
    const plain = diagramToSvg([shape(rel(), 0, 0)], [], OPTS);
    const ident = diagramToSvg([shape(rel({ isIdentifying: true }), 0, 0)], [], OPTS);
    expect((plain.match(/<polygon /g) ?? []).length).toBe(1);
    expect((ident.match(/<polygon /g) ?? []).length).toBe(2);
    expect(plain).toContain('>enrolls</text>');
  });

  it('atributo: óvalo; multivaluado doble; derivado discontinuo; clave subrayada', () => {
    const base = diagramToSvg([shape(attr(), 0, 0)], [], OPTS);
    const multi = diagramToSvg([shape(attr({ isMultivalued: true }), 0, 0)], [], OPTS);
    const derived = diagramToSvg([shape(attr({ isDerived: true }), 0, 0)], [], OPTS);
    const key = diagramToSvg([shape(attr({ isKey: true }), 0, 0)], [], OPTS);
    const partial = diagramToSvg([shape(attr({ isPartialKey: true }), 0, 0)], [], OPTS);

    expect((base.match(/<ellipse /g) ?? []).length).toBe(1);
    expect((multi.match(/<ellipse /g) ?? []).length).toBe(2);
    expect(derived).toContain('stroke-dasharray="6 4"');
    expect(base).not.toContain('stroke-dasharray');
    // Clave: línea de subrayado continua en negrita; clave parcial: discontinua.
    expect(key).toContain('font-weight="bold"');
    expect(linesIn(key)).toHaveLength(1);
    expect(key).not.toContain('stroke-dasharray');
    expect(linesIn(partial)).toHaveLength(1);
    expect(partial).toContain('stroke-dasharray="4 3"');
  });

  it('círculo de especialización con d / o', () => {
    const d = diagramToSvg([shape(spec(), 0, 0)], [], OPTS);
    const o = diagramToSvg([shape(spec({ isDisjoint: false }), 0, 0)], [], OPTS);
    expect(d).toContain('<circle');
    expect(d).toContain('>d</text>');
    expect(o).toContain('>o</text>');
  });

  it('usa los colores de resolveErColors', () => {
    const c = resolveErColors();
    const svg = diagramToSvg([shape(entity({ notation: 'CHEN' }), 0, 0), shape(attr({ id: 'A' }), 300, 0)], [], OPTS);
    expect(svg).toContain(`fill="${c.bg}"`);
    expect(svg).toContain(`stroke="${c.border}"`);
    expect(svg).toContain(`fill="${c.attrBg}"`);
    expect(svg).toContain(`stroke="${c.attrBorder}"`);
  });

  it('escapa XML en nombres', () => {
    const svg = diagramToSvg([shape(entity({ notation: 'CHEN', name: 'A<B>&"C"' }), 0, 0)], [], OPTS);
    expect(svg).toContain('A&lt;B&gt;&amp;&quot;C&quot;');
    expect(svg).not.toContain('A<B>');
  });
});

describe('diagramToSvg — ER shapes (pata de gallo)', () => {
  const rows = [
    row({ id: '1', label: 'id', isKey: true }),
    row({ id: '2', label: 'part', isPartialKey: true }),
    row({ id: '3', label: 'tel', isMultivalued: true }),
    row({ id: '4', label: 'age', isDerived: true, dataType: 'INT' }),
  ];

  it('tabla con cabecera, filas PK/PPK, {multivaluado} y /derivado', () => {
    const svg = diagramToSvg([shape(entity({ rows }), 0, 0)], [], OPTS);
    expect(svg).toContain('>PK</text>');
    expect(svg).toContain('>PPK</text>');
    expect(svg).toContain('>{tel}</text>');
    expect(svg).toContain('>/age: INT</text>');
    expect(svg).toContain('text-decoration="underline"');
    // Separador de cabecera.
    expect(linesIn(svg)).toHaveLength(1);
  });

  it('entidad débil: esquinas redondeadas (rx=10) frente a 4', () => {
    const weak = diagramToSvg([shape(entity({ rows, isWeak: true }), 0, 0)], [], OPTS);
    const strong = diagramToSvg([shape(entity({ rows }), 0, 0)], [], OPTS);
    expect(weak).toContain('rx="10"');
    expect(strong).toContain('rx="4"');
    expect(strong).not.toContain('rx="10"');
  });

  it('relación binaria: solo el nombre; con atributos, caja; con 1 o 3+ extremos, píldora', () => {
    const inline = diagramToSvg([shape(rel({ notation: 'CROWS_FOOT' }), 0, 0)], [], OPTS);
    const pill = diagramToSvg([shape(rel({ notation: 'CROWS_FOOT', participantCount: 3 }), 0, 0)], [], OPTS);
    const table = diagramToSvg(
      [shape(rel({ notation: 'CROWS_FOOT', rows: [row({ label: 'grade' })] }), 0, 0)], [], OPTS,
    );
    expect(inline).not.toContain('<polygon');
    expect(inline).not.toMatch(/rx="(13|6)"/);
    expect(pill).toMatch(/rx="13"/); // H/2 con PILL_H = 26
    expect(table).toContain('>grade</text>');
    expect(table).toMatch(/rx="6"/);
  });
});

describe('diagramToSvg — bounds ER', () => {
  it('el viewBox incluye óvalos y entidades con su tamaño real', () => {
    const e = entity({ notation: 'CHEN' });
    const a = attr({ name: 'a-very-long-attribute-name' });
    const { width: aw, height: ah } = getErAttributeShapeSize(a);
    const { width: ew } = getErEntityShapeSize(e);
    const ax = 500;
    const ay = 400;
    const svg = diagramToSvg([shape(e, 0, 0), shape(a, ax, ay)], [], OPTS);
    const [vx, vy, vw, vh] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as [number, number, number, number];
    // Margen 80 por lado.
    expect(vx).toBe(-80);
    expect(vy).toBe(-80);
    expect(vx + vw).toBe(ax + aw + 80);
    expect(vy + vh).toBe(ay + ah + 80);
    expect(ax + aw).toBeGreaterThan(ew);
  });
});

describe('svgCrowsFoot ≡ crowsFootPrimitives', () => {
  const GLYPHS: CrowsFootGlyph[] = ['ONE', 'MANY', 'EXACTLY_ONE', 'ZERO_OR_ONE', 'ONE_OR_MANY', 'ZERO_OR_MANY'];

  it.each(GLYPHS)('%s: mismas líneas y círculos que las primitivas', (g) => {
    const svg = svgCrowsFoot(g, 10, 20, 90, '#123456', '#fafafa');
    const prim = crowsFootPrimitives(g);
    expect(svg).toContain('translate(10, 20) rotate(90)');
    expect(linesIn(svg)).toEqual(prim.lines);
    const circles = [...svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)" fill="([^"]+)"/g)]
      .map((m) => ({ cx: Number(m[1]), cy: Number(m[2]), r: Number(m[3]), fill: m[4] }));
    expect(circles.map(({ cx, cy, r }) => ({ cx, cy, r }))).toEqual(prim.circles);
    for (const c of circles) expect(c.fill).toBe('#fafafa');
  });
});

describe('diagramToSvg — aristas ER', () => {
  const E = entity({ id: 'E' });
  const R = rel({ id: 'R', notation: 'CROWS_FOOT' });
  const shapes = [shape(R, 0, 0), shape(E, 600, 0)];

  it('pata de gallo: dibuja el glifo del extremo destino con las primitivas', () => {
    const svg = diagramToSvg(shapes, [erEdge({ er: { notation: 'CROWS_FOOT', targetGlyph: 'ZERO_OR_MANY' } })], OPTS);
    const prim = crowsFootPrimitives('ZERO_OR_MANY');
    const edgesPart = svg.slice(svg.indexOf('<g id="edges">'), svg.indexOf('<g id="nodes">'));
    expect(linesIn(edgesPart)).toEqual(prim.lines);
    expect(edgesPart).toContain(`<circle cx="${prim.circles[0]!.cx}"`);
    expect(edgesPart).toContain('rotate(');
    // El glifo cuelga del borde izquierdo de la entidad (x=600) y llega casi horizontal (ángulo flotante).
    const m = /translate\(600, [\d.-]+\) rotate\((-?[\d.]+)\)/.exec(edgesPart);
    expect(m).not.toBeNull();
    expect(Math.abs(Number(m![1]))).toBeLessThan(5);
  });

  it('sin glifo (n-aria): solo la línea y el texto de cardinalidad', () => {
    const svg = diagramToSvg(
      shapes,
      [erEdge({ er: { notation: 'CROWS_FOOT', targetGlyph: null }, targetMultiplicity: '(2,5)' })],
      OPTS,
    );
    const edgesPart = svg.slice(svg.indexOf('<g id="edges">'), svg.indexOf('<g id="nodes">'));
    expect(linesIn(edgesPart)).toHaveLength(0);
    expect(edgesPart).not.toContain('<circle');
    expect(edgesPart).toContain('>(2,5)</text>');
  });

  it('Chen: participación total → línea doble (trazo triple + trazo de fondo)', () => {
    const single = diagramToSvg(shapes, [erEdge({ er: { notation: 'CHEN' } })], OPTS);
    const dbl = diagramToSvg(shapes, [erEdge({ er: { notation: 'CHEN', doubleLine: true } })], OPTS);
    const count = (s: string) => (s.match(/<polyline /g) ?? []).length;
    expect(count(single)).toBe(1);
    expect(count(dbl)).toBe(2);
    expect(dbl).toContain('stroke-width="6"');
    // El segundo trazo usa el color del lienzo (fallback del test).
    expect(dbl).toContain('stroke="#f8fafc" stroke-width="2"');
    expect(dbl).not.toContain('<circle');
  });

  it('etiquetas de cardinalidad y rol', () => {
    const svg = diagramToSvg(
      shapes,
      [erEdge({ er: { notation: 'CHEN' }, targetMultiplicity: '(1,N)', targetRole: 'student' })],
      OPTS,
    );
    expect(svg).toContain('>(1,N)</text>');
    expect(svg).toContain('>student</text>');
  });

  it('arista derivada: línea simple sin glifo, doble línea ni etiquetas', () => {
    const A = attr({ id: 'A' });
    const svg = diagramToSvg(
      [shape(entity({ id: 'E', notation: 'CHEN' }), 0, 0), shape(A, 300, 0)],
      [erEdge({
        id: 'erlink:A', kind: 'ER_ATTRIBUTE_LINK', sourceId: 'E', targetId: 'A',
        er: { notation: 'CHEN', derived: true, doubleLine: true, targetGlyph: 'MANY' },
        targetMultiplicity: 'x',
      })],
      OPTS,
    );
    const edgesPart = svg.slice(svg.indexOf('<g id="edges">'), svg.indexOf('<g id="nodes">'));
    expect((edgesPart.match(/<polyline /g) ?? []).length).toBe(1);
    expect(edgesPart).not.toContain('<line ');
    expect(edgesPart).not.toContain('<text');
  });

  it('ancla flotante sobre el contorno: elipse del atributo y rombo de la relación', () => {
    const E2 = entity({ id: 'E', notation: 'CHEN' });
    const A = attr({ id: 'A' });
    const { width: aw, height: ah } = getErAttributeShapeSize(A);
    const svg = diagramToSvg(
      [shape(E2, 0, 0), shape(A, 400, 0)],
      [erEdge({ id: 'erlink:A', kind: 'ER_ATTRIBUTE_LINK', sourceId: 'E', targetId: 'A', er: { notation: 'CHEN', derived: true } })],
      OPTS,
    );
    const pts = /<polyline points="([^"]+)"/.exec(svg)![1]!.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
    const end = pts[pts.length - 1]!;
    // La arista termina en el borde izquierdo del óvalo (x ≈ 400), no en su caja.
    const cy = ah / 2;
    const { height: eh } = getErEntityShapeSize(E2);
    const aimY = eh / 2;
    // Punto de la elipse en dirección a la entidad: debe estar dentro de la caja y sobre el óvalo.
    const nx = (end[0] - (400 + aw / 2)) / (aw / 2);
    const ny = (end[1] - cy) / (ah / 2);
    expect(nx * nx + ny * ny).toBeCloseTo(1, 1);
    expect(Math.abs(end[1] - aimY)).toBeLessThan(ah);
  });

  it('la ruta UML no cambia: arista sin `er` no genera glifos ER', () => {
    const svg = diagramToSvg(shapes, [{ id: 'u', sourceId: 'R', targetId: 'E', kind: 'ASSOCIATION' }], OPTS);
    expect(svg).not.toContain('rotate(');
  });

  it('respeta los waypoints', () => {
    const svg = diagramToSvg(
      shapes,
      [erEdge({ er: { notation: 'CHEN' }, waypoints: [{ x: 300, y: 200 }] })],
      OPTS,
    );
    expect(svg).toContain('300,200');
  });
});
