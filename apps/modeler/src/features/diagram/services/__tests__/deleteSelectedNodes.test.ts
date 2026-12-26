import { describe, expect, it, vi } from 'vitest';
import { deleteSelectedNodes } from '../deleteSelectedNodes';

type Input = Parameters<typeof deleteSelectedNodes>[0];
const shape = (id: string, data: object = {}) => ({ id, type: 'class', x: 0, y: 0, data });

function run(shapes: object[], nodeIds: string[]) {
  const removeFromDiagram = vi.fn();
  deleteSelectedNodes({
    nodeIds, shapes, diagramView: null, diagramType: 'CLASS_DIAGRAM', removeFromDiagram,
  } as unknown as Input);
  return removeFromDiagram;
}

describe('deleteSelectedNodes', () => {
  it('takes plain nodes off the diagram in one change', () => {
    const removed = run([shape('a'), shape('b')], ['a', 'b']);
    expect(removed).toHaveBeenCalledOnce();
    expect(removed).toHaveBeenCalledWith([{ type: 'remove', id: 'a' }, { type: 'remove', id: 'b' }]);
  });

  it('leaves a lane to delete itself', () => {
    const onDelete = vi.fn();
    const lane = shape('lane', { __brand: 'activityPartition', onDelete });
    const removed = run([lane, shape('a')], ['lane', 'a']);
    expect(onDelete).toHaveBeenCalledOnce();
    expect(removed).toHaveBeenCalledWith([{ type: 'remove', id: 'a' }]);
  });
});
