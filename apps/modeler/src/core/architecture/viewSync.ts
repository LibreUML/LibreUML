/**
 * Keeping a diagram's placed nodes in step with what its projection shows.
 *
 * A diagram stores only *where* things are. What appears is computed
 * (`project`), so when an element is added elsewhere and becomes visible here,
 * or is removed, the diagram has to catch up. This decides the catching up as
 * plain data; the editor applies it to its own view type.
 */

import { FRAME_PAD, nestedBoxes } from './nesting';
import type { Projection } from './projection';
import type { ArchElement } from './types';

export interface PlacedNode {
  elementId: string;
  x: number;
  y: number;
}

export interface ViewSyncPlan {
  /** Elements the projection shows that have no node yet, with where to put them. */
  add: PlacedNode[];
  /** Elements whose node should go, because the projection no longer shows them. */
  removeElementIds: string[];
  /** Projected relations (by key) with no edge yet. */
  addEdgeKeys: string[];
  /** Edges (by key) whose relation the projection no longer shows. */
  removeEdgeKeys: string[];
}

const COLUMN_GAP = 300;
/** Between two boxes placed side by side inside the same holder. */
const NESTED_GAP = 60;
const ROW_GAP = 210;

/** Which row an element goes in by default: people above, the system in the middle, the outside below. */
function rowOf(element: ArchElement): number {
  if (element.external) return 2;
  if (element.type === 'PERSON') return 0;
  return 1;
}

/**
 * Compares what the projection shows with what is placed. New elements are put
 * in their row after the last one already there, so nothing lands on top of
 * something the user arranged.
 */
export function planViewSync(
  projection: Projection,
  placed: readonly PlacedNode[],
  placedEdgeKeys: readonly string[] = [],
): ViewSyncPlan {
  const shown = [...projection.members, ...projection.neighbours];
  const shownIds = new Set(shown.map((e) => e.id));
  const placedIds = new Set(placed.map((p) => p.elementId));

  const removeElementIds = [...new Set(placed.map((p) => p.elementId).filter((id) => !shownIds.has(id)))].sort();

  // The next free x in each row, starting after whatever is already on the canvas.
  const nextX = new Map<number, number>();
  const rowOfPlaced = new Map<string, number>();
  for (const e of shown) rowOfPlaced.set(e.id, rowOf(e));
  for (const p of placed) {
    const row = rowOfPlaced.get(p.elementId);
    if (row === undefined) continue;
    nextX.set(row, Math.max(nextX.get(row) ?? Number.NEGATIVE_INFINITY, p.x + COLUMN_GAP));
  }

  const add: PlacedNode[] = [];
  if (projection.nested) add.push(...placeNested(projection, placed));
  else {
    for (const e of shown) {
      if (placedIds.has(e.id)) continue;
      const row = rowOf(e);
      const x = nextX.get(row) ?? 0;
      nextX.set(row, x + COLUMN_GAP);
      add.push({ elementId: e.id, x, y: row * ROW_GAP });
    }
  }

  const shownKeys = new Set(projection.relations.map((r) => r.key));
  const haveKeys = new Set(placedEdgeKeys);
  const addEdgeKeys = projection.relations.map((r) => r.key).filter((k) => !haveKeys.has(k));
  const removeEdgeKeys = [...haveKeys].filter((k) => !shownKeys.has(k)).sort();

  return { add, removeElementIds, addEdgeKeys, removeEdgeKeys };
}

/**
 * Where new elements go on a nested level: inside their holder, to the right of
 * what it already holds, or at its own position when it holds nothing yet.
 */
function placeNested(projection: Projection, placed: readonly PlacedNode[]): PlacedNode[] {
  const holderOf = new Map(projection.members.map((e) => [e.id, e.parentId ?? '']));
  const held = new Map<string, string[]>();
  for (const e of projection.members) held.set(e.parentId ?? '', [...(held.get(e.parentId ?? '') ?? []), e.id]);

  const at = new Map(placed.filter((p) => holderOf.has(p.elementId)).map((p) => [p.elementId, p]));
  const added: PlacedNode[] = [];
  /** The boxes of everything placed so far, contents first. */
  const boxes = () => nestedBoxes([...at.values()].map((p) => ({ id: p.elementId, parentId: holderOf.get(p.elementId), x: p.x, y: p.y })));

  const arrange = (holder: string, first: { x: number; y: number }) => {
    const inside = held.get(holder) ?? [];
    // What is already placed may have gained contents: settle those first, so its size is known.
    for (const id of inside) {
      const own = at.get(id);
      if (own) arrange(id, { x: own.x + FRAME_PAD, y: own.y + FRAME_PAD });
    }
    for (const id of inside) {
      if (at.has(id)) continue;
      const now = boxes();
      const beside = inside.flatMap((sibling) => now.get(sibling) ?? []);
      const where = beside.length > 0
        ? { x: Math.max(...beside.map((b) => b.x + b.width)) + NESTED_GAP, y: Math.min(...beside.map((b) => b.y)) }
        : first;
      const node = { elementId: id, x: where.x, y: where.y };
      at.set(id, node);
      added.push(node);
      arrange(id, { x: where.x + FRAME_PAD, y: where.y + FRAME_PAD });
    }
  };
  arrange(projection.scopeId ?? '', { x: 0, y: 0 });
  return added;
}
