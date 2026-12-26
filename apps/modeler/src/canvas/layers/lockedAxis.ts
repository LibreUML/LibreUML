import type Konva from 'konva';

type Point = { x: number; y: number };

/**
 * A drag bound that holds one coordinate at a world position. Konva calls it in
 * screen space with the node as `this`, so the pan and zoom come from its stage;
 * holding the world number instead snaps the glyph on a panned or zoomed canvas.
 */
export function lockedAxis(axis: keyof Point, world: number) {
  return function (this: Konva.Node, position: Point): Point {
    const stage = this.getStage();
    const scale = stage?.scaleX() ?? 1;
    const offset = (axis === 'x' ? stage?.x() : stage?.y()) ?? 0;
    return { ...position, [axis]: world * scale + offset };
  };
}
