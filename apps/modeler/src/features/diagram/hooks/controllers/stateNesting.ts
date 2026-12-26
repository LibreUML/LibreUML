/**
 * Composite states (UML 2.5 §14.2.3): a state holds what is drawn inside it.
 *
 * The diagram records it as `parentPackageId`, with the child placed relative to
 * its holder, and the model as `parentStateId`. A composite is at least as big
 * as what it holds, so its size is derived here and never stored.
 */
import { pseudostateSize, stateHeaderHeight, stateSize } from '../../../../canvas/engine/stateSizes';
import { getAbsolutePosition } from './sharedNodeBuilders';
import type { IRStateVertex, SemanticModel, ViewNode } from '../../../../core/domain/vfs/vfs.types';

/** Room kept between a composite's edge and what it holds. */
export const NEST_PAD = 16;
const GAP = 8;

type Point = { x: number; y: number };
type Size = { width: number; height: number };

export interface StateBox extends Point, Size {
  viewId: string;
  elementId: string;
  /** Only a state can hold others; a pseudostate cannot. */
  isState: boolean;
  /** A state only takes in what belongs to its own machine. */
  machineId: string;
  /** How small it may be drawn: what it says and what it holds. */
  minWidth: number;
  minHeight: number;
  /** Has something drawn inside. */
  holds: boolean;
  /** How many states it is inside of on this diagram. */
  depth: number;
}

/** The lines under a state's name (UML 2.5 §14.2.4). The keywords are part of the notation. */
export function stateBehaviourLines(vertex: IRStateVertex): string[] {
  const lines: string[] = [];
  const add = (keyword: string, behaviour: string | undefined) => {
    if (behaviour?.trim()) lines.push(`${keyword} / ${behaviour.trim()}`);
  };
  add('entry', vertex.entry);
  add('do', vertex.doActivity);
  add('exit', vertex.exit);
  return lines;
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

/** Where every state and pseudostate of the diagram is and how big it is drawn. */
export function stateBoxes(nodes: readonly ViewNode[], model: SemanticModel): Map<string, StateBox> {
  const all = [...nodes];
  const vertexOf = (vn: ViewNode) => model.stateVertices?.[vn.elementId];
  const inside = new Map<string, ViewNode[]>();
  for (const vn of nodes) {
    if (!vn.parentPackageId || !vertexOf(vn)) continue;
    inside.set(vn.parentPackageId, [...(inside.get(vn.parentPackageId) ?? []), vn]);
  }

  const sizes = new Map<string, Size & { minWidth: number; minHeight: number }>();
  const open = new Set<string>();
  const sizeOf = (vn: ViewNode): Size & { minWidth: number; minHeight: number } => {
    const done = sizes.get(vn.id);
    if (done) return done;
    const vertex = vertexOf(vn)!;
    let size: Size & { minWidth: number; minHeight: number };
    if (vertex.vertexType !== 'STATE') {
      const glyph = pseudostateSize(vertex.vertexType);
      size = { ...glyph, minWidth: glyph.width, minHeight: glyph.height };
    } else {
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
      const least = stateSize({
        label: vertex.name,
        behaviours: stateBehaviourLines(vertex),
        fontSizeOverride: vn.fontSize,
        fontFamilyOverride: vn.fontFamily,
        manualWidth: right,
        manualHeight: bottom,
      });
      size = {
        width: Math.max(least.width, vn.width ?? 0),
        height: Math.max(least.height, vn.height ?? 0),
        minWidth: least.width,
        minHeight: least.height,
      };
    }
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

  return new Map(nodes.filter(vertexOf).map((vn) => [vn.id, {
    viewId: vn.id,
    elementId: vn.elementId,
    ...getAbsolutePosition(vn, all),
    ...sizeOf(vn),
    isState: vertexOf(vn)!.vertexType === 'STATE',
    machineId: vertexOf(vn)!.stateMachineId,
    holds: inside.has(vn.id),
    depth: depthOf(vn),
  }]));
}

/** The innermost state under a point. */
export function stateAt(
  boxes: ReadonlyMap<string, StateBox>,
  point: Point,
  exclude: ReadonlySet<string> = new Set(),
): StateBox | undefined {
  return [...boxes.values()]
    .filter((b) => b.isState && !exclude.has(b.viewId)
      && point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height)
    .sort((a, b) => b.depth - a.depth || a.width * a.height - b.width * b.height)[0];
}

/** A position inside a holder, kept clear of its edge, name and behaviours. */
export function insideHolder(relative: Point, holder: IRStateVertex): Point {
  return {
    x: Math.max(relative.x, GAP),
    y: Math.max(relative.y, stateHeaderHeight(stateBehaviourLines(holder).length) + GAP),
  };
}

export interface StatePlacement {
  /** View node id → where it now is, relative to its holder when it has one. */
  places: Map<string, Point & { parentPackageId: string | null }>;
  /** Element id → the state that now holds it in the model. */
  holders: Map<string, string | undefined>;
}

/**
 * What a drag of states means when it takes one into or out of a composite.
 * `moved` carries canvas positions. Returns null when nothing changes holder
 * and nothing would sit on its holder's edge: a plain move then does.
 */
export function planStateDrag(
  nodes: readonly ViewNode[],
  model: SemanticModel,
  moved: ReadonlyMap<string, Point>,
): StatePlacement | null {
  const boxes = stateBoxes(nodes, model);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const carried = withDescendants(nodes, moved.keys());
  const places: StatePlacement['places'] = new Map();
  const holders: StatePlacement['holders'] = new Map();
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
      const foreign = [...boxes.values()].filter((b) => b.machineId !== box.machineId).map((b) => b.viewId);
      holderId = stateAt(boxes, centre, new Set([...carried, ...foreign]))?.viewId ?? null;
    }
    let place = holderId ? { x: to.x - absoluteOf(holderId).x, y: to.y - absoluteOf(holderId).y } : { ...to };

    const holder = holderId ? model.stateVertices?.[byId.get(holderId)!.elementId] : undefined;
    if (box && holder) {
      const clear = insideHolder(place, holder);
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

/** Which state a vertex created by a drop at `point`, drawn from `corner`, is born inside. */
export function planStateCreation(
  nodes: readonly ViewNode[],
  model: SemanticModel,
  point: Point,
  corner: Point,
): { parentViewId: string; parentElementId: string; x: number; y: number } | null {
  const boxes = stateBoxes(nodes, model);
  const holder = stateAt(boxes, point);
  if (!holder) return null;
  const vertex = model.stateVertices![holder.elementId];
  return {
    parentViewId: holder.viewId,
    parentElementId: holder.elementId,
    ...insideHolder({ x: corner.x - holder.x, y: corner.y - holder.y }, vertex),
  };
}

/** A vertex brought back to a diagram that shows the state holding it goes inside that state. */
export function planStateReturn(
  nodes: readonly ViewNode[],
  model: SemanticModel,
  elementId: string,
  corner: Point,
): { parentViewId: string; x: number; y: number } | null {
  const holderId = model.stateVertices?.[elementId]?.parentStateId;
  const holder = holderId ? nodes.find((vn) => vn.elementId === holderId) : undefined;
  if (!holder) return null;
  const at = getAbsolutePosition(holder, [...nodes]);
  return {
    parentViewId: holder.id,
    ...insideHolder({ x: corner.x - at.x, y: corner.y - at.y }, model.stateVertices![holderId!]),
  };
}
