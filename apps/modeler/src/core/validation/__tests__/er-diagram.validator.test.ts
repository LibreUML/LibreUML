import { describe, it, expect } from 'vitest';
import { erDiagramValidator as v, validateErModel } from '../er-diagram.validator';
import type { DomainNode } from '../../domain/models/nodes';
import type { DomainEdge } from '../../domain/models/edges';
import type { SemanticModel } from '../../domain/vfs/vfs.types';

const node = (o: Record<string, unknown>) => ({ createdAt: 0, updatedAt: 0, ...o }) as unknown as DomainNode;
const edge = (o: Record<string, unknown>) =>
  ({ id: 'x', sourceNodeId: 'a', targetNodeId: 'b', createdAt: 0, updatedAt: 0, ...o }) as unknown as DomainEdge;

const ENT = node({ id: 'e', type: 'ER_ENTITY', name: 'Student', attributeIds: [] });
const REL = node({ id: 'r', type: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: [] });
const ATTR = (o: Record<string, unknown> = {}) => node({ id: 'a', type: 'ER_ATTRIBUTE', name: 'id', ...o });

describe('ErDiagramValidator.validateConnection', () => {
  it('accepts relationship ↔ entity in either order', () => {
    expect(v.validateConnection(REL, ENT, 'ER_PARTICIPATION').isValid).toBe(true);
    expect(v.validateConnection(ENT, REL, 'ER_PARTICIPATION').isValid).toBe(true);
  });
  it('rejects entity–entity and relationship–relationship', () => {
    expect(v.validateConnection(ENT, ENT, 'ER_PARTICIPATION').isValid).toBe(false);
    expect(v.validateConnection(REL, REL, 'ER_PARTICIPATION').isValid).toBe(false);
  });
  it('rejects unknown edge types', () => {
    expect(v.validateConnection(ENT, REL, 'ASSOCIATION').isValid).toBe(false);
  });
  it('accepts a specialization link only with a specialization', () => {
    const spec = node({ id: 's', type: 'ER_SPECIALIZATION', isDisjoint: true, isTotal: false });
    expect(v.validateConnection(spec, ENT, 'ER_ISA_SUB').isValid).toBe(true);
    expect(v.validateConnection(ENT, ENT, 'ER_ISA_SUB').isValid).toBe(false);
  });
});

describe('ErDiagramValidator.validateNode', () => {
  it('warns on empty names', () => {
    expect(v.validateNode(node({ id: 'e', type: 'ER_ENTITY', name: ' ', attributeIds: [] })).warnings).toHaveLength(1);
    expect(v.validateNode(ENT).isValid).toBe(true);
    expect(v.validateNode(ENT).warnings).toBeUndefined();
  });
  it('errors when a derived attribute is a key', () => {
    const r = v.validateNode(ATTR({ isKey: true, isDerived: true }));
    expect(r.isValid).toBe(false);
    expect(r.errors).toHaveLength(1);
    expect(v.validateNode(ATTR({ isDerived: true })).isValid).toBe(true);
  });
  it('warns when a multivalued attribute is a key', () => {
    const r = v.validateNode(ATTR({ isKey: true, isMultivalued: true }));
    expect(r.isValid).toBe(true);
    expect(r.warnings).toHaveLength(1);
  });
});

describe('ErDiagramValidator.validateEdge', () => {
  it('errors on invalid cardinality', () => {
    const bad = edge({ type: 'ER_PARTICIPATION', min: 3, max: 1 });
    expect(v.validateEdge(bad, REL, ENT).isValid).toBe(false);
    const zero = edge({ type: 'ER_PARTICIPATION', min: 0, max: 0 });
    expect(v.validateEdge(zero, REL, ENT).isValid).toBe(false);
  });
  it('accepts valid cardinality and N', () => {
    expect(v.validateEdge(edge({ type: 'ER_PARTICIPATION', min: 0, max: null }), REL, ENT).isValid).toBe(true);
  });
  it('errors when the endpoints are wrong', () => {
    expect(v.validateEdge(edge({ type: 'ER_PARTICIPATION', min: 0, max: 1 }), ENT, ENT).isValid).toBe(false);
  });
});

function model(over: Partial<SemanticModel> = {}): SemanticModel {
  return { relations: {}, erEntities: {}, erAttributes: {}, erRelationships: {}, ...over } as SemanticModel;
}
const part = (id: string, rel: string, ent: string, min: number, max: number | null) => ({
  id, kind: 'ER_PARTICIPATION' as const, sourceId: rel, targetId: ent, erParticipation: { min, max },
});
const all = (m: SemanticModel) => new Set([
  ...Object.keys(m.erEntities ?? {}), ...Object.keys(m.erRelationships ?? {}),
]);

describe('validateErModel', () => {
  it('warns about a strong entity without a key, and not about one with a key', () => {
    const m = model({
      erEntities: {
        e1: { id: 'e1', kind: 'ER_ENTITY', name: 'A', attributeIds: ['k'] },
        e2: { id: 'e2', kind: 'ER_ENTITY', name: 'B', attributeIds: [] },
      },
      erAttributes: { k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true } },
    });
    const f = validateErModel(m, all(m), 'CHEN');
    expect(f.warnings.filter((w) => w.includes('no key'))).toEqual(['Entity "B" has no key attribute']);
  });

  it('warns about a partial key on a non-weak entity', () => {
    const m = model({
      erEntities: { e1: { id: 'e1', kind: 'ER_ENTITY', name: 'A', attributeIds: ['p'] } },
      erAttributes: { p: { id: 'p', kind: 'ER_ATTRIBUTE', name: 'n', isPartialKey: true } },
    });
    expect(validateErModel(m, all(m), 'CHEN').warnings.some((w) => w.includes('partial key'))).toBe(true);
  });

  it('flags a relationship with fewer than 2 participants', () => {
    const m = model({
      erEntities: { e1: { id: 'e1', kind: 'ER_ENTITY', name: 'A', attributeIds: [] } },
      erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'R', attributeIds: [] } },
      relations: { p1: part('p1', 'r', 'e1', 0, null) },
    });
    expect(validateErModel(m, all(m), 'CHEN').warnings.some((w) => w.includes('needs at least 2'))).toBe(true);
  });

  it('accepts a weak entity identified by a total, max-1 participation', () => {
    const m = model({
      erEntities: {
        s: { id: 's', kind: 'ER_ENTITY', name: 'Strong', attributeIds: [] },
        w: { id: 'w', kind: 'ER_ENTITY', name: 'Weak', isWeak: true, attributeIds: [] },
      },
      erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'has', isIdentifying: true, attributeIds: [] } },
      relations: { p1: part('p1', 'r', 's', 0, null), p2: part('p2', 'r', 'w', 1, 1) },
    });
    const f = validateErModel(m, all(m), 'CHEN');
    expect(f.warnings.some((w) => w.includes('weak but'))).toBe(false);
    expect(f.warnings.some((w) => w.includes('identifying but'))).toBe(false);
  });

  it('flags a weak entity without an identifying relationship, and identifying without weak', () => {
    const m1 = model({
      erEntities: { w: { id: 'w', kind: 'ER_ENTITY', name: 'Weak', isWeak: true, attributeIds: [] } },
    });
    expect(validateErModel(m1, all(m1), 'CHEN').warnings.some((w) => w.includes('weak but'))).toBe(true);

    const m2 = model({
      erEntities: { s: { id: 's', kind: 'ER_ENTITY', name: 'S', attributeIds: [] } },
      erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'R', isIdentifying: true, attributeIds: [] } },
      relations: { p1: part('p1', 'r', 's', 1, 1) },
    });
    expect(validateErModel(m2, all(m2), 'CHEN').warnings.some((w) => w.includes('identifying but'))).toBe(true);
  });

  it('adds an info for n-ary relationships only in crow\'s foot', () => {
    const ents = Object.fromEntries(['a', 'b', 'c'].map((i) => [i, { id: i, kind: 'ER_ENTITY' as const, name: i, attributeIds: [] }]));
    const m = model({
      erEntities: ents,
      erRelationships: { r: { id: 'r', kind: 'ER_RELATIONSHIP', name: 'R', attributeIds: [] } },
      relations: { p1: part('p1', 'r', 'a', 0, 1), p2: part('p2', 'r', 'b', 0, 1), p3: part('p3', 'r', 'c', 0, 1) },
    });
    expect(validateErModel(m, all(m), 'CROWS_FOOT').infos).toHaveLength(1);
    expect(validateErModel(m, all(m), 'CHEN').infos).toHaveLength(0);
  });

  it('ignores elements that are not in the diagram', () => {
    const m = model({ erEntities: { e: { id: 'e', kind: 'ER_ENTITY', name: 'A', attributeIds: [] } } });
    const f = validateErModel(m, new Set(), 'CHEN');
    expect(f.warnings).toHaveLength(0);
  });
});
