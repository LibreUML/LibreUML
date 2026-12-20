import { describe, it, expect } from 'vitest';
import {
  attributeSlotAngle,
  boxCenter,
  boxesOverlap,
  clearsOutline,
  placeAttributeOvals,
  placeSubAttributeOvals,
  type Box,
  type OwnerOutline,
  type Size,
} from '../erAttributeLayout';

const ENTITY: OwnerOutline = { x: 400, y: 300, width: 140, height: 56, shape: 'rect' };
const DIAMOND: OwnerOutline = { x: 400, y: 300, width: 130, height: 72, shape: 'diamond' };

const sizes = (n: number, widthOf: (i: number) => number = () => 112): Size[] =>
  Array.from({ length: n }, (_, i) => ({ width: widthOf(i), height: 40 }));

const absolute = (owner: Box, rel: { x: number; y: number }[], s: Size[]): Box[] =>
  rel.map((p, i) => ({ x: owner.x + p.x, y: owner.y + p.y, ...s[i] }));

function expectNoOverlap(owner: OwnerOutline, boxes: Box[], occupied: Box[] = []) {
  for (let i = 0; i < boxes.length; i++) {
    expect(clearsOutline(boxes[i], owner), `oval ${i} touches the owner`).toBe(true);
    for (const o of occupied) expect(boxesOverlap(boxes[i], o), `oval ${i} overlaps an occupied box`).toBe(false);
    for (let j = i + 1; j < boxes.length; j++) {
      expect(boxesOverlap(boxes[i], boxes[j]), `ovals ${i} and ${j} overlap`).toBe(false);
    }
  }
}

describe('attributeSlotAngle', () => {
  it('starts at the top and alternates right / left', () => {
    const deg = (s: number, n: number) => Math.round((attributeSlotAngle(s, n) * 180) / Math.PI);
    expect(deg(0, 4)).toBe(-90);
    expect(deg(1, 4)).toBe(0);
    expect(deg(2, 4)).toBe(-180);
    expect(deg(3, 4)).toBe(90);
  });
});

describe('placeAttributeOvals', () => {
  it('is deterministic', () => {
    const s = sizes(7, (i) => 112 + i * 13);
    expect(placeAttributeOvals(ENTITY, s)).toEqual(placeAttributeOvals(ENTITY, s));
  });

  it('returns positions relative to the owner (translation invariant)', () => {
    const s = sizes(5);
    const moved = { ...ENTITY, x: ENTITY.x + 1000, y: ENTITY.y - 700 };
    expect(placeAttributeOvals(moved, s)).toEqual(placeAttributeOvals(ENTITY, s));
  });

  it('puts the first oval straight above the owner', () => {
    const s = sizes(1);
    const [box] = absolute(ENTITY, placeAttributeOvals(ENTITY, s), s);
    expect(box.y + box.height).toBeLessThan(ENTITY.y);
    expect(Math.abs(boxCenter(box).x - boxCenter(ENTITY).x)).toBeLessThanOrEqual(1);
  });

  it('returns integer coordinates', () => {
    for (const p of placeAttributeOvals(ENTITY, sizes(6))) {
      expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
    }
  });

  for (const owner of [ENTITY, DIAMOND]) {
    for (let n = 1; n <= 12; n++) {
      it(`places ${n} ovals around a ${owner.shape} without overlap`, () => {
        const s = sizes(n);
        expectNoOverlap(owner, absolute(owner, placeAttributeOvals(owner, s), s));
      });
    }
  }

  it('handles long names (wide ovals) without overlap', () => {
    const s = sizes(12, (i) => 112 + ((i * 37) % 120));
    expectNoOverlap(ENTITY, absolute(ENTITY, placeAttributeOvals(ENTITY, s), s));
  });

  it('stays away from occupied boxes', () => {
    // Something sits right where the first oval would go.
    const blocker: Box = { x: 380, y: 180, width: 180, height: 100 };
    const s = sizes(4);
    const boxes = absolute(ENTITY, placeAttributeOvals(ENTITY, s, [blocker]), s);
    expectNoOverlap(ENTITY, boxes, [blocker]);
  });

  it('slots keep a missing oval at the angle it would have in a full layout', () => {
    const s = sizes(4);
    const full = placeAttributeOvals(ENTITY, s);
    const onlyLast = placeAttributeOvals(ENTITY, [s[3]], absolute(ENTITY, full.slice(0, 3), s), { slots: [3], total: 4 });
    expect(onlyLast).toEqual([full[3]]);
  });

  it('a diamond owner lets ovals sit closer than its bounding box would', () => {
    const s = sizes(4);
    const asRect = placeAttributeOvals({ ...DIAMOND, shape: 'rect' }, s);
    const asDiamond = placeAttributeOvals(DIAMOND, s);
    // Slot 1 is to the right (0°): it clears the rect by the gap, the diamond's tip sooner or equal.
    expect(asDiamond[1].x).toBeLessThanOrEqual(asRect[1].x);
  });
});

describe('placeSubAttributeOvals', () => {
  const parent: Box = { x: 414, y: 200, width: 112, height: 40 }; // above ENTITY
  const ownerCenter = boxCenter(ENTITY);

  it('fans the sub-attributes outward (away from the owner)', () => {
    const s = sizes(3);
    const boxes = absolute(parent, placeSubAttributeOvals(parent, ownerCenter, s, [ENTITY]), s);
    const pc = boxCenter(parent);
    for (const b of boxes) {
      // Outward = up: every sub-attribute is above the parent's center.
      expect(boxCenter(b).y).toBeLessThan(pc.y);
    }
    expectNoOverlap({ ...parent, shape: 'ellipse' }, boxes, [ENTITY]);
  });

  it('spreads them over the ±60° arc, left to right', () => {
    const s = sizes(3);
    const boxes = absolute(parent, placeSubAttributeOvals(parent, ownerCenter, s, [ENTITY]), s);
    const xs = boxes.map((b) => boxCenter(b).x);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
  });

  it('follows the outward direction for a parent to the right of the owner', () => {
    const right: Box = { x: 620, y: 308, width: 112, height: 40 };
    const s = sizes(2);
    const boxes = absolute(right, placeSubAttributeOvals(right, ownerCenter, s, [ENTITY]), s);
    for (const b of boxes) expect(boxCenter(b).x).toBeGreaterThan(boxCenter(right).x);
  });

  it('is deterministic and overlap-free for up to 6 sub-attributes', () => {
    for (let n = 1; n <= 6; n++) {
      const s = sizes(n);
      const a = placeSubAttributeOvals(parent, ownerCenter, s, [ENTITY]);
      expect(a).toEqual(placeSubAttributeOvals(parent, ownerCenter, s, [ENTITY]));
      expectNoOverlap({ ...parent, shape: 'ellipse' }, absolute(parent, a, s), [ENTITY]);
    }
  });
});
