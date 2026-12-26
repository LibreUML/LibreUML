/** Where the end of an edge lands when it is dragged and released. */
import { ratioFromPoint, type NodeBounds } from './geometry';

/** Tolerance so a drop on the border still counts as a hit (px). */
const PAD = 6;
/** Snap radius to the cardinal and corner points (px). */
const MAGNET = 10;

export type EndpointTarget =
  | { kind: 'relink'; nodeId: string }
  | { kind: 'anchor'; anchor: ReturnType<typeof ratioFromPoint> };

/** Null when released over no node: the edge stays as it was. */
export function resolveEndpointDrop(
  boundsMap: ReadonlyMap<string, NodeBounds>,
  currentNodeId: string,
  drop: { x: number; y: number },
): EndpointTarget | null {
  // The smallest node under the pointer, so one inside a package wins over it.
  let hit: { nodeId: string; bounds: NodeBounds; area: number } | null = null;
  for (const [nodeId, b] of boundsMap) {
    const inside =
      drop.x >= b.x - PAD && drop.x <= b.x + b.width + PAD &&
      drop.y >= b.y - PAD && drop.y <= b.y + b.height + PAD;
    const area = b.width * b.height;
    if (inside && (!hit || area < hit.area)) hit = { nodeId, bounds: b, area };
  }
  if (!hit) return null;
  if (hit.nodeId !== currentNodeId) return { kind: 'relink', nodeId: hit.nodeId };
  // Back on its own node: it moves to that point of the border; the other end stays.
  return { kind: 'anchor', anchor: ratioFromPoint(hit.bounds, drop.x, drop.y, MAGNET) };
}
