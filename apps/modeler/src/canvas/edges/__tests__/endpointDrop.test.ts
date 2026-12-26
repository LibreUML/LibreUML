import { describe, expect, it } from 'vitest';
import { resolveEndpointDrop } from '../endpointDrop';

const boxes = new Map([
  ['pkg', { x: 0, y: 0, width: 400, height: 400 }],
  ['inner', { x: 100, y: 100, width: 100, height: 50 }],
  ['other', { x: 600, y: 0, width: 100, height: 50 }],
]);

describe('resolveEndpointDrop', () => {
  it('does nothing over empty canvas', () => {
    expect(resolveEndpointDrop(boxes, 'other', { x: 900, y: 900 })).toBeNull();
  });

  it('relinks to the smallest node under the pointer', () => {
    expect(resolveEndpointDrop(boxes, 'other', { x: 150, y: 125 })).toEqual({ kind: 'relink', nodeId: 'inner' });
  });

  it('moves the anchor when released on its own node, snapping to a corner', () => {
    expect(resolveEndpointDrop(boxes, 'other', { x: 697, y: 4 })).toEqual({
      kind: 'anchor', anchor: { nx: 1, ny: 0 },
    });
  });

  it('counts a drop just outside the border', () => {
    expect(resolveEndpointDrop(boxes, 'inner', { x: 705, y: 25 })).toEqual({ kind: 'relink', nodeId: 'other' });
  });
});
