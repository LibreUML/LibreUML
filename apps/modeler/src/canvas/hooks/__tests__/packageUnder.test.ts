import { describe, expect, it } from 'vitest';
import type { DiagramView, SemanticModel } from '../../../core/domain/vfs/vfs.types';
import { emptyModel } from '../../../store/emptyModel';
import { packageUnder } from '../dropPlacement';

const model = {
  ...emptyModel(),
  packages: {
    p: { id: 'p', kind: 'PACKAGE', name: 'shop' }, q: { id: 'q', kind: 'PACKAGE', name: 'shop.sales' },
  },
} as unknown as SemanticModel;
const view = (collapsed = false) => ({
  diagramId: 'd', edges: [],
  nodes: [
    { id: 'vp', elementId: 'p', x: 100, y: 100 },
    { id: 'vq', elementId: 'q', x: 40, y: 64, parentPackageId: 'vp', collapsed },
  ],
}) as unknown as DiagramView;
const at = (x: number, y: number, collapsed = false) => packageUnder({ x, y }, 'PACKAGE_DIAGRAM', view(collapsed), model)?.path;

describe('the package under the pointer', () => {
  it('is the innermost one drawn there', () => {
    expect(at(200, 250)).toBe('shop.sales');
    expect(at(110, 130)).toBe('shop');
    expect(at(50, 50)).toBeUndefined();
  });

  it('reaches as far as what it holds makes it', () => {
    // The outer one is 200 wide when empty; the inner one stretches it.
    expect(at(355, 150)).toBe('shop');
  });

  it('is not one that is closed', () => {
    expect(at(150, 170, true)).toBe('shop');
  });
});
