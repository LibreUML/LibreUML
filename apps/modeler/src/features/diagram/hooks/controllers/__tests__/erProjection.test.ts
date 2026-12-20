import { describe, it, expect } from 'vitest';
import { buildErRows, decorateErEdges, buildErAttributeLinks, notationOf } from '../erProjection';
import type { DiagramView, SemanticModel } from '../../../../../core/domain/vfs/vfs.types';
import type { VFSCanvasEdge } from '../../useVFSCanvasController';

const part = (id: string, ent: string, min: number, max: number | null, role?: string) => ({
  id, kind: 'ER_PARTICIPATION' as const, sourceId: 'r', targetId: ent,
  erParticipation: { min, max, ...(role ? { role } : {}) },
});

function model(over: Partial<SemanticModel> = {}): SemanticModel {
  return {
    erEntities: {
      a: { id: 'a', kind: 'ER_ENTITY', name: 'A', attributeIds: [] },
      b: { id: 'b', kind: 'ER_ENTITY', name: 'B', attributeIds: [] },
    },
    erAttributes: {},
    erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'R', attributeIds: [] } },
    relations: { pa: part('pa', 'a', 0, null), pb: part('pb', 'b', 1, 1) },
    ...over,
  } as unknown as SemanticModel;
}

const edge = (relId: string): VFSCanvasEdge => ({
  id: `e-${relId}`, source: 'vr', target: 'v', type: 'vfsUmlEdge',
  data: { domainId: relId, kind: 'ER_PARTICIPATION', isHovered: false },
});

const view = (over: Partial<DiagramView> = {}): DiagramView =>
  ({ diagramId: 'd', nodes: [], edges: [], ...over }) as DiagramView;

describe('notationOf', () => {
  it('defaults to Chen', () => {
    expect(notationOf(view())).toBe('CHEN');
    expect(notationOf(view({ erNotation: 'CROWS_FOOT' }))).toBe('CROWS_FOOT');
  });
});

describe('buildErRows', () => {
  it('flattens composites with depth and skips unknown ids', () => {
    const m = model({
      erAttributes: {
        k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true, dataType: 'INT' },
        c: { id: 'c', kind: 'ER_ATTRIBUTE', name: 'address', attributeIds: ['s'] },
        s: { id: 's', kind: 'ER_ATTRIBUTE', name: 'street' },
      },
    });
    const rows = buildErRows(m, ['k', 'c', 'ghost']);
    expect(rows.map((r) => [r.label, r.depth])).toEqual([['id', 0], ['address', 0], ['street', 1]]);
    expect(rows[0]).toMatchObject({ isKey: true, dataType: 'INT' });
  });

  it('survives a cycle between composites', () => {
    const m = model({
      erAttributes: {
        x: { id: 'x', kind: 'ER_ATTRIBUTE', name: 'x', attributeIds: ['y'] },
        y: { id: 'y', kind: 'ER_ATTRIBUTE', name: 'y', attributeIds: ['x'] },
      },
    });
    expect(buildErRows(m, ['x']).map((r) => r.label)).toEqual(['x', 'y']);
  });
});

describe('decorateErEdges — crow\'s foot', () => {
  const v = view({ erNotation: 'CROWS_FOOT' });
  it('draws at each entity the glyph of the OTHER participant: A ||—R—o< B', () => {
    const [atA, atB] = decorateErEdges([edge('pa'), edge('pb')], v, model());
    expect(atA.data.er).toEqual({ notation: 'CROWS_FOOT', targetGlyph: 'EXACTLY_ONE' }); // B is (1,1)
    expect(atB.data.er).toEqual({ notation: 'CROWS_FOOT', targetGlyph: 'ZERO_OR_MANY' }); // A is (0,N)
    expect(atA.data.targetMultiplicity).toBeUndefined();
  });

  it('adds text for non-standard cardinalities', () => {
    const m = model({ relations: { pa: part('pa', 'a', 0, null), pb: part('pb', 'b', 2, 5) } });
    const [atA] = decorateErEdges([edge('pa')], v, m);
    expect(atA.data.er?.targetGlyph).toBe('ONE_OR_MANY');
    expect(atA.data.targetMultiplicity).toBe('(2,5)');
  });

  it('uses no glyph and (min,max) text for n-ary relationships', () => {
    const m = model({
      relations: { pa: part('pa', 'a', 0, null), pb: part('pb', 'b', 1, 1), pc: part('pc', 'a', 0, 1) },
    });
    const [e] = decorateErEdges([edge('pa')], v, m);
    expect(e.data.er?.targetGlyph).toBeNull();
    expect(e.data.targetMultiplicity).toBe('(0,N)');
  });

  it('passes roles through and leaves non-ER edges alone', () => {
    const m = model({ relations: { pa: part('pa', 'a', 0, null, 'boss'), pb: part('pb', 'b', 1, 1) } });
    const [withRole] = decorateErEdges([edge('pa')], v, m);
    expect(withRole.data.targetRole).toBe('boss');
    const other: VFSCanvasEdge = { ...edge('x'), data: { domainId: 'x', kind: 'ASSOCIATION', isHovered: false } };
    expect(decorateErEdges([other], v, m)[0]).toBe(other);
  });
});

describe('decorateErEdges — Chen', () => {
  it('labels per style; only the ratio style doubles the line for total participation', () => {
    const [atA, atB] = decorateErEdges([edge('pa'), edge('pb')], view(), model());
    expect(atA.data.targetMultiplicity).toBe('(0,N)');
    expect(atA.data.er).toEqual({ notation: 'CHEN', doubleLine: false });
    expect(atB.data.targetMultiplicity).toBe('(1,1)');
    expect(atB.data.er?.doubleLine).toBe(false); // (min,max) already says it

    const [ratioTotal] = decorateErEdges([edge('pb')], view({ erChenCardinalityStyle: 'RATIO' }), model());
    expect(ratioTotal.data.er?.doubleLine).toBe(true);

    const ratio = decorateErEdges([edge('pa')], view({ erChenCardinalityStyle: 'RATIO' }), model());
    expect(ratio[0].data.targetMultiplicity).toBe('1'); // look-across: B side is "1"
  });
});

describe('buildErAttributeLinks', () => {
  const m = model({ erAttributes: { at: { id: 'at', kind: 'ER_ATTRIBUTE', name: 'n' } } });
  const nodes = [
    { id: 'va', elementId: 'a', x: 0, y: 0 },
    { id: 'vat', elementId: 'at', x: 10, y: 10, parentPackageId: 'va' },
    { id: 'vorphan', elementId: 'at', x: 10, y: 10, parentPackageId: 'gone' },
  ];

  it('derives a non-interactive link per attached oval, in Chen only', () => {
    const links = buildErAttributeLinks(view({ nodes: nodes as never }), m);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      id: 'erlink:vat', source: 'va', target: 'vat',
      data: { kind: 'ER_ATTRIBUTE_LINK', er: { notation: 'CHEN', derived: true } },
    });
    expect(buildErAttributeLinks(view({ nodes: nodes as never, erNotation: 'CROWS_FOOT' }), m)).toEqual([]);
  });
});

describe('decorateErEdges — inheritance', () => {
  const m = {
    erSpecializations: { x: { id: 'x', kind: 'ER_SPECIALIZATION', name: 'ISA', isDisjoint: true, isTotal: true } },
    relations: {
      a: { id: 'a', kind: 'ER_ISA_SUPER', sourceId: 'x', targetId: 'p' },
      b: { id: 'b', kind: 'ER_ISA_SUB', sourceId: 'x', targetId: 's' },
    },
  } as never;
  const edges = [
    { id: 'va', source: 'vx', target: 'vp', data: { domainId: 'a', kind: 'ER_ISA_SUPER' } },
    { id: 'vb', source: 'vx', target: 'vs', data: { domainId: 'b', kind: 'ER_ISA_SUB' } },
  ] as never;

  it('doubles the supertype line when total and marks subtypes in Chen only', () => {
    const chen = decorateErEdges(edges, { nodes: [], edges: [] } as never, m);
    expect(chen[0].data.er).toEqual({ notation: 'CHEN', doubleLine: true });
    expect(chen[1].data).toMatchObject({ label: '⊂', er: { notation: 'CHEN', doubleLine: false } });
    const crows = decorateErEdges(edges, { nodes: [], edges: [], erNotation: 'CROWS_FOOT' } as never, m);
    expect(crows[1].data.label).toBeUndefined();
  });
});

