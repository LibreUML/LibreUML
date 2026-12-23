/**
 * Geometry of a diagram whose elements sit inside one another. Only the things
 * that hold nothing have a position of their own that matters: a holder's box
 * goes around what it holds, however deep. One holding nothing is a box at its
 * own position, like any other.
 */

export interface Box { x: number; y: number; width: number; height: number }
export interface Size { width: number; height: number }

/** What a box that holds nothing takes, when the caller cannot measure it. */
export const NODE_SIZE: Size = { width: 240, height: 140 };
export const FRAME_PAD = 40;
/** Room under the contents for the holder's name. */
export const FRAME_LABEL = 48;

export interface NestedItem {
  id: string;
  parentId?: string | null;
  x: number;
  y: number;
}

/** The box of a holder around the boxes it holds. */
export function frameOf(inside: readonly Box[]): Box {
  const left = Math.min(...inside.map((b) => b.x));
  const top = Math.min(...inside.map((b) => b.y));
  const right = Math.max(...inside.map((b) => b.x + b.width));
  const bottom = Math.max(...inside.map((b) => b.y + b.height));
  return { x: left - FRAME_PAD, y: top - FRAME_PAD, width: right - left + FRAME_PAD * 2, height: bottom - top + FRAME_PAD + FRAME_LABEL };
}

/** The box of every item. A loop of holders is cut where it closes. */
export function nestedBoxes(
  items: readonly NestedItem[],
  sizeOf: (id: string) => Size = () => NODE_SIZE,
): Map<string, Box> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const held = new Map<string, string[]>();
  for (const i of items) {
    if (!i.parentId || !byId.has(i.parentId)) continue;
    const siblings = held.get(i.parentId);
    if (siblings) siblings.push(i.id);
    else held.set(i.parentId, [i.id]);
  }

  const boxes = new Map<string, Box>();
  const open = new Set<string>();
  const boxOf = (id: string): Box => {
    const done = boxes.get(id);
    if (done) return done;
    open.add(id);
    const inside = (held.get(id) ?? []).filter((child) => !open.has(child)).map(boxOf);
    open.delete(id);
    const own = byId.get(id)!;
    // Only the size is asked for: what a caller measures may carry a position of its own.
    const { width, height } = sizeOf(id);
    const box = inside.length > 0 ? frameOf(inside) : { x: own.x, y: own.y, width, height };
    boxes.set(id, box);
    return box;
  };
  for (const i of items) boxOf(i.id);
  return boxes;
}
