/** Arrowheads line up with the line that carries them, and sit on the outline of the node. */
import { describe, expect, it } from 'vitest';
import { computeEdgeRoute, type EdgeRouteInput } from '../edgeRoute';

const box = (x: number, y = 0) => ({ x, y, width: 100, height: 50 });
const diagonal = (over: Partial<EdgeRouteInput> = {}) =>
  computeEdgeRoute({
    sourceBounds: box(0), targetBounds: box(300, 200), isSelfLoop: false, routing: 'straight', retract: 0,
    anchorLocked: false, floating: true, sourceShape: 'rect', targetShape: 'rect', erGlyph: null,
    sourceAnchor: { nx: 1, ny: 0.5 }, targetAnchor: { nx: 0, ny: 0.5 }, ...over,
  });
const onEllipse = (x: number, y: number, b: ReturnType<typeof box>) =>
  ((x - b.x - b.width / 2) / (b.width / 2)) ** 2 + ((y - b.y - b.height / 2) / (b.height / 2)) ** 2;

describe('arrowheads', () => {
  it('point along the line when the ends are anchored', () => {
    const r = diagonal();
    expect(r.points).toEqual([100, 25, 300, 225]);
    expect(r.markerAngle).toBeCloseTo(45);
    expect(r.srcMarkerAngle).toBeCloseTo(-135);
  });

  it('keep a triangle on the line that reaches it', () => {
    const [x, y] = diagonal({ retract: 16 }).points.slice(-2);
    expect(x).toBeCloseTo(300 - 16 * Math.SQRT1_2);
    expect(y).toBeCloseTo(225 - 16 * Math.SQRT1_2);
  });

  it('keep it there on a straight edge that does not float', () => {
    const r = diagonal({ floating: false, retract: 16 });
    const [x, y] = r.points.slice(-2);
    expect(Math.atan2(r.markerY - y, r.markerX - x)).toBeCloseTo(Math.PI / 4);
  });

  it('touch an ellipse on its outline, not on its box', () => {
    const r = diagonal({ targetShape: 'ellipse', sourceShape: 'ellipse', sourceAnchor: { nx: 1, ny: 0.9 }, targetAnchor: { nx: 0, ny: 0.1 } });
    expect(onEllipse(r.markerX, r.markerY, box(300, 200))).toBeCloseTo(1);
    expect(onEllipse(r.srcX, r.srcY, box(0))).toBeCloseTo(1);
  });
});
