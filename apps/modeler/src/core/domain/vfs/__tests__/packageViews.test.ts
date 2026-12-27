import { describe, expect, it } from 'vitest';
import type { ViewNode } from '../vfs.types';
import { absolutePosition, putInPackage } from '../packageViews';

const nodes = (x: number, y: number): ViewNode[] => [
  { id: 'p', elementId: 'P', x: 100, y: 100 }, { id: 'c', elementId: 'C', x, y },
];

describe('putting something in a drawn package', () => {
  it('leaves it where it was on the canvas', () => {
    const all = nodes(300, 260);
    putInPackage(all, 'c', 'p');
    expect(all[1]).toMatchObject({ parentPackageId: 'p', x: 200, y: 160 });
    expect(absolutePosition(all[1], all)).toEqual({ x: 300, y: 260 });
  });

  it('brings in what would stick out above or to the left', () => {
    const all = nodes(20, 30);
    putInPackage(all, 'c', 'p');
    expect(all[1]).toMatchObject({ x: 16, y: 40 });
  });

  it('leaves it alone when it goes nowhere', () => {
    const all = nodes(-20, 5);
    putInPackage(all, 'c', null);
    expect(all[1]).toMatchObject({ parentPackageId: null, x: -20, y: 5 });
  });
});
