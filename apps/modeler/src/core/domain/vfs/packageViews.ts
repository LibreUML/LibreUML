/** Keeps what a diagram draws inside a package in agreement with the model. */
import { containerPathOf } from './packages';
import type { SemanticModel, ViewNode } from './vfs.types';

/** Where a node is on the canvas: a node inside another is placed from it. */
export function absolutePosition(node: ViewNode, nodes: readonly ViewNode[]): { x: number; y: number } {
  let { x, y } = node;
  const seen = new Set([node.id]);
  for (let at = nodes.find((n) => n.id === node.parentPackageId); at && !seen.has(at.id); at = nodes.find((n) => n.id === at!.parentPackageId)) {
    seen.add(at.id);
    x += at.x;
    y += at.y;
  }
  return { x, y };
}

/** Puts a node inside another, or out of any, without moving it on the canvas. */
export function reparentViewNode(nodes: ViewNode[], nodeId: string, parentId: string | null): void {
  const node = nodes.find((n) => n.id === nodeId);
  if (!node) return;
  const at = absolutePosition(node, nodes);
  const parent = nodes.find((n) => n.id === parentId);
  const origin = parent ? absolutePosition(parent, nodes) : { x: 0, y: 0 };
  node.parentPackageId = parentId;
  node.x = at.x - origin.x;
  node.y = at.y - origin.y;
}

/** Room left to the edge of a package, and to its tab. */
const EDGE = { x: 16, y: 40 };

/** The same into a package, which only grows to the right and down: what would stick out goes in. */
export function putInPackage(nodes: ViewNode[], nodeId: string, packageViewId: string | null): void {
  reparentViewNode(nodes, nodeId, packageViewId);
  const node = nodes.find((n) => n.id === nodeId);
  if (!node || !packageViewId) return;
  node.x = Math.max(node.x, EDGE.x);
  node.y = Math.max(node.y, EDGE.y);
}

/**
 * Nodes drawn inside a package that is no longer theirs, each with the drawn
 * package that is, if any. One drawn outside its package stays there.
 */
export function misplaced(nodes: readonly ViewNode[], model: SemanticModel): { nodeId: string; parentId: string | null }[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.flatMap((node) => {
    const drawnIn = model.packages?.[byId.get(node.parentPackageId ?? '')?.elementId ?? ''];
    const container = drawnIn && containerPathOf(model, node.elementId);
    if (container === undefined || container === drawnIn!.name) return [];
    const own = nodes.find((n) => model.packages[n.elementId]?.name === container && container !== '');
    return [{ nodeId: node.id, parentId: own?.id ?? null }];
  });
}

/** Puts every misplaced node where the model says, still where it was on the canvas if it fits. */
export function settleView(nodes: ViewNode[], model: SemanticModel): void {
  for (const { nodeId, parentId } of misplaced(nodes, model)) putInPackage(nodes, nodeId, parentId);
}
