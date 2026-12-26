/**
 * Boxes drawn inside boxes, moved by mouse: composite states and the nodes of a
 * deployment diagram.
 *
 * The diagram records it as `parentPackageId`, with the child placed relative to
 * its holder; the model has its own field for it. A holder is at least as big as
 * what it holds, so its size is derived here and never stored.
 */
import { getAbsolutePosition } from './sharedNodeBuilders';
import type { ViewNode } from '../../../../core/domain/vfs/vfs.types';

/** Room kept between a holder's edge and what it holds. */
export const NEST_PAD = 16;
const GAP = 8;

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export type SizedBox = Size & {
  /** How small it may be drawn: what it says and what it holds. */
  minWidth: number;
  minHeight: number;
};

/** What a diagram type says about its own boxes. */
export interface NestingRules {
  /** Whether this view node takes part at all. */
  has: (vn: ViewNode) => boolean;
  canHold: (vn: ViewNode) => boolean;
  /** Only members of one group go inside each other (a state machine). */
  groupOf: (vn: ViewNode) => string;
  /** Its size, given how far right and down what it holds reaches. */
  sizeOf: (vn: ViewNode, inside: Size) => SizedBox;
  /** Height of what a holder writes at its top, which its insides may not cover. */
  headerOf: (vn: ViewNode) => number;
}

export interface NestedBox extends Point, SizedBox {
  viewId: string;
  elementId: string;
  canHold: boolean;
  groupId: string;
  /** Has something drawn inside. */
  holds: boolean;
  /** How many boxes it is inside of on this diagram. */
  depth: number;
}

/** Every view node inside one of `ids`, however deep, and `ids` themselves. */
export function withDescendants(nodes: readonly ViewNode[], ids: Iterable<string>): Set<string> {
  const found = new Set(ids);
  for (let added = true; added; ) {
    added = false;
    for (const vn of nodes) {
      if (vn.parentPackageId && found.has(vn.parentPackageId) && !found.has(vn.id)) {
        found.add(vn.id);
        added = true;
      }
    }
  }
  return found;
}

/** Where every box of the diagram is and how big it is drawn. */
export function nestedBoxesOf(nodes: readonly ViewNode[], rules: NestingRules): Map<string, NestedBox> {
  const all = [...nodes];
  const inside = new Map<string, ViewNode[]>();
  for (const vn of nodes) {
    if (!vn.parentPackageId || !rules.has(vn)) continue;
    inside.set(vn.parentPackageId, [...(inside.get(vn.parentPackageId) ?? []), vn]);
  }

  const sizes = new Map<string, SizedBox>();
  const open = new Set<string>();
  const sizeOf = (vn: ViewNode): SizedBox => {
    const done = sizes.get(vn.id);
    if (done) return done;
    open.add(vn.id);
    let right = 0;
    let bottom = 0;
    for (const child of inside.get(vn.id) ?? []) {
      if (open.has(child.id)) continue;
      const box = sizeOf(child);
      right = Math.max(right, child.x + box.width + NEST_PAD);
      bottom = Math.max(bottom, child.y + box.height + NEST_PAD);
    }
    open.delete(vn.id);
    const size = rules.sizeOf(vn, { width: right, height: bottom });
    sizes.set(vn.id, size);
    return size;
  };

  const depthOf = (vn: ViewNode) => {
    const seen = new Set<string>();
    let at = vn.parentPackageId;
    while (at && !seen.has(at)) {
      seen.add(at);
      at = nodes.find((n) => n.id === at)?.parentPackageId;
    }
    return seen.size;
  };

  return new Map(nodes.filter(rules.has).map((vn) => [vn.id, {
    viewId: vn.id,
    elementId: vn.elementId,
    ...getAbsolutePosition(vn, all),
    ...sizeOf(vn),
    canHold: rules.canHold(vn),
    groupId: rules.groupOf(vn),
    holds: inside.has(vn.id),
    depth: depthOf(vn),
  }]));
}

/** The innermost box under a point that can hold something. */
export function holderAt(
  boxes: ReadonlyMap<string, NestedBox>,
  point: Point,
  exclude: ReadonlySet<string> = new Set(),
): NestedBox | undefined {
  return [...boxes.values()]
    .filter((b) => b.canHold && !exclude.has(b.viewId)
      && point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height)
    .sort((a, b) => b.depth - a.depth || a.width * a.height - b.width * b.height)[0];
}

/** A position inside a holder, kept clear of its edge and of what it writes. */
export function insideHolder(relative: Point, header: number): Point {
  return { x: Math.max(relative.x, GAP), y: Math.max(relative.y, header + GAP) };
}

export interface NestedPlacement {
  /** View node id → where it now is, relative to its holder when it has one. */
  places: Map<string, Point & { parentPackageId: string | null }>;
  /** Element id → the element that now holds it in the model. */
  holders: Map<string, string | undefined>;
}

/**
 * What a drag means when it takes something into or out of a holder. `moved`
 * carries canvas positions. Returns null when nothing changes holder and nothing
 * would sit on its holder's edge: a plain move then does.
 */
export function planNestedDrag(
  nodes: readonly ViewNode[],
  rules: NestingRules,
  moved: ReadonlyMap<string, Point>,
): NestedPlacement | null {
  const boxes = nestedBoxesOf(nodes, rules);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const carried = withDescendants(nodes, moved.keys());
  const places: NestedPlacement['places'] = new Map();
  const holders: NestedPlacement['holders'] = new Map();
  let special = false;

  /** A holder that is moving ends up where the drag put it. */
  const absoluteOf = (id: string): Point => moved.get(id) ?? getAbsolutePosition(byId.get(id)!, [...nodes]);

  for (const [id, to] of moved) {
    const node = byId.get(id);
    if (!node) continue;
    const box = boxes.get(id);
    const current = node.parentPackageId && byId.has(node.parentPackageId) ? node.parentPackageId : null;
    // Carried along by its holder: it stays where it is inside it.
    if (current && moved.has(current)) continue;
    let holderId = current;
    if (box) {
      const centre = { x: to.x + box.width / 2, y: to.y + box.height / 2 };
      const foreign = [...boxes.values()].filter((b) => b.groupId !== box.groupId).map((b) => b.viewId);
      holderId = holderAt(boxes, centre, new Set([...carried, ...foreign]))?.viewId ?? null;
    }
    let place = holderId ? { x: to.x - absoluteOf(holderId).x, y: to.y - absoluteOf(holderId).y } : { ...to };

    if (box && holderId) {
      const clear = insideHolder(place, rules.headerOf(byId.get(holderId)!));
      if (clear.x !== place.x || clear.y !== place.y) special = true;
      place = clear;
    }
    places.set(id, { ...place, parentPackageId: holderId });
    if (box && holderId !== current) {
      special = true;
      holders.set(node.elementId, holderId ? byId.get(holderId)!.elementId : undefined);
    }
  }
  return special ? { places, holders } : null;
}

/** Which holder something created by a drop at `point`, drawn from `corner`, is born inside. */
export function planNestedCreation(
  nodes: readonly ViewNode[],
  rules: NestingRules,
  point: Point,
  corner: Point,
): { parentViewId: string; parentElementId: string; x: number; y: number } | null {
  const holder = holderAt(nestedBoxesOf(nodes, rules), point);
  if (!holder) return null;
  return {
    parentViewId: holder.viewId,
    parentElementId: holder.elementId,
    ...insideHolder({ x: corner.x - holder.x, y: corner.y - holder.y }, rules.headerOf(nodes.find((n) => n.id === holder.viewId)!)),
  };
}

/** Something brought back to a diagram that shows what holds it goes inside it. */
export function planNestedReturn(
  nodes: readonly ViewNode[],
  rules: NestingRules,
  holderElementId: string | undefined,
  corner: Point,
): { parentViewId: string; x: number; y: number } | null {
  const holder = holderElementId ? nodes.find((vn) => vn.elementId === holderElementId) : undefined;
  if (!holder) return null;
  const at = getAbsolutePosition(holder, [...nodes]);
  return { parentViewId: holder.id, ...insideHolder({ x: corner.x - at.x, y: corner.y - at.y }, rules.headerOf(holder)) };
}
