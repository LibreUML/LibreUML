import { describe, expect, it } from 'vitest';
import { frameArchHolders, isArchFrame } from '../archNesting';
import { FRAME_PAD, NODE_SIZE } from '../../../core/architecture';
import type { ShapeDescriptor } from '../../types/canvas.types';
import type { NodeBounds } from '../../edges/geometry';

const shape = (id: string, x: number, y: number, frame: boolean, parentPackageId: string | null = null) =>
  ({ id, type: 'class', x, y, parentPackageId, data: { __brand: 'archElement', id, frame } }) as unknown as ShapeDescriptor;

const shapes = [shape('node', 60, 60, true), shape('copy', 100, 100, false, 'node'), shape('other', 900, 100, false)];

const bounds = () =>
  new Map<string, NodeBounds>(shapes.map((s) => [s.id, { x: s.x, y: s.y, ...(isArchFrame(s) ? NODE_SIZE : { width: 100, height: 50 }) }]));

const rest = (s: ShapeDescriptor) => ({ x: s.x, y: s.y });

describe('frames on the canvas', () => {
  it('surround what they hold', () => {
    const map = bounds();
    frameArchHolders(map, shapes, rest, null);
    expect(map.get('node')).toMatchObject({ x: 100 - FRAME_PAD, y: 100 - FRAME_PAD, width: 100 + 2 * FRAME_PAD });
    expect(map.get('other')).toMatchObject({ x: 900, y: 100 });
  });

  it('hold still while something is dragged out of them', () => {
    const map = bounds();
    frameArchHolders(map, shapes, rest, new Map([['copy', { x: 700, y: 100 }]]));
    expect(map.get('node')).toMatchObject({ x: 100 - FRAME_PAD, width: 100 + 2 * FRAME_PAD });
  });

  it('follow their contents when they are what is dragged', () => {
    const map = bounds();
    frameArchHolders(map, shapes, rest, new Map([['node', { x: 160, y: 60 }], ['copy', { x: 200, y: 100 }]]));
    expect(map.get('node')).toMatchObject({ x: 200 - FRAME_PAD });
  });

  it('leave a diagram without frames alone', () => {
    const map = bounds();
    const before = new Map(map);
    frameArchHolders(map, [shapes[2]], rest, null);
    expect(map).toEqual(before);
  });
});
