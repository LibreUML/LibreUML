import { describe, it, expect } from 'vitest';
import type { DiagramView, SemanticModel, ViewNode } from '../../../../../core/domain/vfs/vfs.types';
import {
  applyErReconcile,
  isErReconcileEmpty,
  planErAttributeOval,
  reconcileErView,
  type ErSizeMeasurer,
} from '../erReconcile';
import { boxesOverlap, clearsOutline } from '../../../../../canvas/engine/erAttributeLayout';

// Fixed sizes: the test does not depend on text measuring.
const measure: ErSizeMeasurer = {
  entity: () => ({ width: 140, height: 56 }),
  relationship: (_r, _vn, notation) => (notation === 'CHEN' ? { width: 130, height: 72 } : { width: 100, height: 26 }),
  attribute: () => ({ width: 112, height: 40 }),
};

function counter() {
  let i = 0;
  return () => `new-${++i}`;
}

function model(): SemanticModel {
  return {
    relations: {},
    erEntities: {
      A: { id: 'A', kind: 'ER_ENTITY', name: 'Student', attributeIds: ['a1', 'a2', 'k'] },
      B: { id: 'B', kind: 'ER_ENTITY', name: 'Course', attributeIds: ['b1'] },
    },
    erRelationships: { R: { id: 'R', kind: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: ['r1'] } },
    erAttributes: {
      a1: { id: 'a1', kind: 'ER_ATTRIBUTE', name: 'name' },
      a2: { id: 'a2', kind: 'ER_ATTRIBUTE', name: 'address', attributeIds: ['s1', 's2'] },
      k: { id: 'k', kind: 'ER_ATTRIBUTE', name: 'id', isKey: true },
      s1: { id: 's1', kind: 'ER_ATTRIBUTE', name: 'street' },
      s2: { id: 's2', kind: 'ER_ATTRIBUTE', name: 'city' },
      b1: { id: 'b1', kind: 'ER_ATTRIBUTE', name: 'code' },
      r1: { id: 'r1', kind: 'ER_ATTRIBUTE', name: 'grade' },
    },
    erSpecializations: {},
  } as unknown as SemanticModel;
}

function view(nodes: ViewNode[], extra: Partial<DiagramView> = {}): DiagramView {
  return { diagramId: 'd', nodes, edges: [], ...extra };
}

const A: ViewNode = { id: 'vA', elementId: 'A', x: 0, y: 0 };
const R: ViewNode = { id: 'vR', elementId: 'R', x: 500, y: 0 };

const run = (m: SemanticModel, v: DiagramView, genId = counter()) =>
  reconcileErView(m, v, 'CHEN', { genId, measure });

/** Applies the result to a deep copy, like the undo transaction does to a draft. */
function applied(v: DiagramView, m: SemanticModel): DiagramView {
  const copy = structuredClone(v);
  applyErReconcile(copy, run(m, v));
  return copy;
}

describe('reconcileErView', () => {
  it('creates one oval per attribute of each owner on the view, sub-attributes included', () => {
    const r = run(model(), view([A, R]));
    const byElement = new Map(r.nodes.map((n) => [n.elementId, n]));
    expect([...byElement.keys()].sort()).toEqual(['a1', 'a2', 'k', 'r1', 's1', 's2']);
    expect(byElement.get('a1')!.parentPackageId).toBe('vA');
    expect(byElement.get('k')!.parentPackageId).toBe('vA');
    expect(byElement.get('r1')!.parentPackageId).toBe('vR');
    // Sub-attributes hang off their composite's oval.
    expect(byElement.get('s1')!.parentPackageId).toBe(byElement.get('a2')!.id);
    expect(byElement.get('s2')!.parentPackageId).toBe(byElement.get('a2')!.id);
    expect(r.relinked).toEqual([]);
    expect(r.removedIds).toEqual([]);
  });

  it('puts the key attribute first, straight above the entity', () => {
    const r = run(model(), view([A]));
    const key = r.nodes.find((n) => n.elementId === 'k')!;
    expect(key.y + 40).toBeLessThan(0);
    expect(key.x + 56).toBe(70); // centered over the 140-wide entity
  });

  it('ignores owners that are not on the view (B has no ViewNode)', () => {
    const r = run(model(), view([A]));
    expect(r.nodes.some((n) => n.elementId === 'b1')).toBe(false);
    expect(r.nodes.some((n) => n.elementId === 'r1')).toBe(false);
  });

  it('creates nothing in CROWS_FOOT', () => {
    const r = reconcileErView(model(), view([A, R]), 'CROWS_FOOT', { measure });
    expect(isErReconcileEmpty(r)).toBe(true);
  });

  it('creates nothing without a model', () => {
    expect(isErReconcileEmpty(reconcileErView(null, view([A]), 'CHEN'))).toBe(true);
  });

  it('is idempotent: reconciling the reconciled view is empty', () => {
    const m = model();
    const once = applied(view([A, R]), m);
    expect(isErReconcileEmpty(run(m, once))).toBe(true);
    expect(once.nodes.filter((n) => n.elementId === 'a1')).toHaveLength(1);
  });

  it('is deterministic for the same input and id generator', () => {
    const m = model();
    expect(run(m, view([A, R]))).toEqual(run(m, view([A, R])));
  });

  it('does not mutate its inputs', () => {
    const m = model();
    const v = view([A, R]);
    const before = JSON.stringify({ m, v });
    run(m, v);
    expect(JSON.stringify({ m, v })).toBe(before);
  });

  it('never moves ovals that are already linked; only fills the gaps', () => {
    const placedA1: ViewNode = { id: 'o1', elementId: 'a1', x: 333, y: 444, parentPackageId: 'vA' };
    const r = run(model(), view([A, placedA1]));
    expect(r.nodes.some((n) => n.elementId === 'a1')).toBe(false);
    expect(r.relinked).toEqual([]);
    const after = applied(view([A, placedA1]), model());
    expect(after.nodes.find((n) => n.id === 'o1')).toEqual(placedA1);
  });

  it('new ovals avoid existing ones and every other node', () => {
    const m = model();
    const after = applied(view([A, R, { id: 'vB', elementId: 'B', x: 0, y: -170 }]), m);
    const abs = (n: ViewNode): { x: number; y: number } => {
      const p = n.parentPackageId ? after.nodes.find((q) => q.id === n.parentPackageId)! : null;
      const pp = p ? abs(p) : { x: 0, y: 0 };
      return { x: pp.x + n.x, y: pp.y + n.y };
    };
    const boxes = after.nodes.map((n) => {
      const isAttr = !!m.erAttributes![n.elementId];
      const isRel = n.elementId === 'R';
      return { id: n.id, ...abs(n), width: isAttr ? 112 : isRel ? 130 : 140, height: isAttr ? 40 : isRel ? 72 : 56 };
    });
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(boxesOverlap(boxes[i], boxes[j]), `${boxes[i].id} / ${boxes[j].id}`).toBe(false);
      }
    }
    // Relationship ovals clear the diamond outline.
    const rel = boxes.find((b) => b.id === 'vR')!;
    for (const n of after.nodes.filter((x) => x.parentPackageId === 'vR')) {
      const b = boxes.find((x) => x.id === n.id)!;
      expect(clearsOutline(b, { ...rel, shape: 'diamond' })).toBe(true);
    }
  });

  it('does not duplicate: an owner shown twice gets the ovals only once', () => {
    const A2: ViewNode = { id: 'vA2', elementId: 'A', x: 900, y: 900 };
    const r = run(model(), view([A, A2]));
    const counts = new Map<string, number>();
    for (const n of r.nodes) counts.set(n.elementId, (counts.get(n.elementId) ?? 0) + 1);
    expect([...counts.values()].every((c) => c === 1)).toBe(true);
  });

  it('relinks a detached oval (owner removed and dropped back) instead of duplicating it', () => {
    const detached: ViewNode = { id: 'old', elementId: 'a1', x: 5, y: 5, parentPackageId: null };
    const r = run(model(), view([A, detached]));
    expect(r.nodes.some((n) => n.elementId === 'a1')).toBe(false);
    expect(r.relinked).toHaveLength(1);
    expect(r.relinked[0]).toMatchObject({ id: 'old', elementId: 'a1', parentPackageId: 'vA' });
  });

  it('removes stale ovals whose attribute is gone (and their sub-ovals)', () => {
    const m = model();
    const first = applied(view([A]), m);
    // The address composite (and its parts) is deleted from the model.
    m.erEntities!.A.attributeIds = ['a1', 'k'];
    delete m.erAttributes!.a2;
    delete m.erAttributes!.s1;
    delete m.erAttributes!.s2;
    const r = run(m, first);
    const removedElements = first.nodes.filter((n) => r.removedIds.includes(n.id)).map((n) => n.elementId).sort();
    expect(removedElements).toEqual(['a2', 's1', 's2']);
    expect(r.nodes).toEqual([]);
    const second = structuredClone(first);
    applyErReconcile(second, r);
    expect(isErReconcileEmpty(run(m, second))).toBe(true);
  });

  it('never removes notes or foreign nodes', () => {
    const note: ViewNode = { id: 'n', elementId: '', x: 0, y: 0, parentPackageId: 'vA' };
    const ghost: ViewNode = { id: 'g', elementId: 'missing', x: 0, y: 0 };
    const r = run(model(), view([A, note, ghost]));
    expect(r.removedIds).toEqual([]);
  });

  it('places sub-attributes of an existing composite oval outward from the owner', () => {
    const a2: ViewNode = { id: 'o2', elementId: 'a2', x: 14, y: -150, parentPackageId: 'vA' }; // above A
    const r = run(model(), view([A, a2]));
    const subs = r.nodes.filter((n) => n.parentPackageId === 'o2');
    expect(subs.map((n) => n.elementId).sort()).toEqual(['s1', 's2']);
    // Relative to the oval: above it (outward = up).
    for (const s of subs) expect(s.y).toBeLessThan(0);
  });
});

describe('planErAttributeOval', () => {
  it('returns the oval for one attribute at its slot', () => {
    const m = model();
    const oval = planErAttributeOval(m, view([A]), 'CHEN', 'vA', 'a1', { measure, genId: () => 'x' });
    expect(oval).toMatchObject({ id: 'x', elementId: 'a1', parentPackageId: 'vA' });
  });

  it('is null outside Chen or for unknown owners', () => {
    const m = model();
    expect(planErAttributeOval(m, view([A]), 'CROWS_FOOT', 'vA', 'a1', { measure })).toBeNull();
    expect(planErAttributeOval(m, view([A]), 'CHEN', 'nope', 'a1', { measure })).toBeNull();
  });
});
