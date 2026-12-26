import { describe, expect, it } from 'vitest';
import { computeEdgeRoute, type EdgeRouteInput } from '../edgeRoute';

const box = (x: number, y = 0) => ({ x, y, width: 100, height: 50 });
const route = (over: Partial<EdgeRouteInput> = {}) =>
  computeEdgeRoute({
    sourceBounds: box(0), targetBounds: box(300), isSelfLoop: false, routing: 'straight', retract: 0,
    anchorLocked: false, floating: false, sourceShape: 'rect', targetShape: 'rect', erGlyph: null, ...over,
  });

describe('computeEdgeRoute', () => {
  it('joins the facing sides', () => {
    expect(route().points).toEqual([100, 25, 300, 25]);
  });

  it('stops short of the target by the depth of its marker, which stays on the border', () => {
    const r = route({ retract: 16 });
    expect(r.points.slice(-2)).toEqual([284, 25]);
    expect([r.markerX, r.markerY]).toEqual([300, 25]);
  });

  it('passes through the waypoints', () => {
    const r = route({ effectiveWaypoints: [{ x: 200, y: 200 }] });
    expect(r.points).toContain(200);
    expect(r.points.length).toBeGreaterThan(4);
  });

  it('draws a self-loop as a curve', () => {
    expect(route({ isSelfLoop: true, targetBounds: box(0) }).bezier).toBe(true);
  });
});
