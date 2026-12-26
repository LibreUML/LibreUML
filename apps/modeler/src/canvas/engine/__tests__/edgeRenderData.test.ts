import { describe, expect, it } from 'vitest';
import { buildEdgeRenderData, type EdgeRenderInput } from '../edgeRenderData';

const shape = (id: string, data: object = {}, parentPackageId?: string) =>
  ({ id, type: 'class', x: 0, y: 0, data, parentPackageId });
const pkg = (id: string, collapsed: boolean, parent?: string) =>
  ({ ...shape(id, { __brand: 'package', collapsed }, parent), type: 'package' });
const box = { x: 0, y: 0, width: 10, height: 10 };

function build(shapes: ReturnType<typeof shape>[], edges: object[], visible = shapes.map((s) => s.id)) {
  return buildEdgeRenderData({
    shapes,
    edges,
    boundsMap: new Map(shapes.map((s) => [s.id, box])),
    visibleNodeIds: new Set(visible),
    diagramType: 'CLASS_DIAGRAM',
  } as unknown as EdgeRenderInput);
}

describe('buildEdgeRenderData', () => {
  it('leaves out an edge whose end has no box', () => {
    expect(build([shape('a')], [{ id: 'e', sourceId: 'a', targetId: 'gone' }])).toEqual([]);
  });

  it('hides an edge that ends inside a collapsed package, at any depth', () => {
    const shapes = [pkg('outer', true), pkg('inner', false, 'outer'), shape('a', {}, 'inner'), shape('b')];
    const [edge] = build(shapes, [{ id: 'e', sourceId: 'b', targetId: 'a' }]);
    expect(edge.shouldHideEdge).toBe(true);
  });

  it('routes around the other shapes but not around packages', () => {
    const shapes = [shape('a'), shape('b'), shape('c'), pkg('p', false)];
    const [edge] = build(shapes, [{ id: 'e', sourceId: 'a', targetId: 'b' }]);
    expect(edge.shouldHideEdge).toBe(false);
    expect(edge.obstacles).toHaveLength(1);
  });

  it('draws an edge while either end is on screen', () => {
    const shapes = [shape('a'), shape('b')];
    const edges = [{ id: 'e', sourceId: 'a', targetId: 'b' }];
    expect(build(shapes, edges, ['b'])[0].isVisible).toBe(true);
    expect(build(shapes, edges, [])[0].isVisible).toBe(false);
  });
});
