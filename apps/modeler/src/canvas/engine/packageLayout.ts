import type { ViewNode } from '../../core/domain/vfs/vfs.types';
import type { NodeBounds } from '../edges/geometry';
import type { ShapeDescriptor } from '../types/canvas.types';

const TAB_H = 24;
const PADDING = 32;
const MIN_W = 200;
const MIN_H = 150;
const COLLAPSED_W = 100;

export function resolveWorldPosition(
  nodeId: string,
  viewNodes: Map<string, ViewNode>,
  packageNodes: Map<string, ViewNode>,
): { x: number; y: number } {
  let x = 0;
  let y = 0;

  const start = viewNodes.get(nodeId) ?? packageNodes.get(nodeId);
  if (!start) return { x, y };

  x += start.x;
  y += start.y;

  let parentId: string | null | undefined = start.parentPackageId;
  while (parentId) {
    const pkg = packageNodes.get(parentId) ?? viewNodes.get(parentId);
    if (!pkg) break;
    x += pkg.x;
    y += pkg.y;
    parentId = pkg.parentPackageId;
  }

  return { x, y };
}

/**
 * A package reaches from its own corner to the end of what it holds, wherever
 * that is; `userWidth` and `userHeight` can only make it bigger.
 */
export function computePackageSize(
  origin: { x: number; y: number },
  childBounds: readonly NodeBounds[],
  collapsed: boolean,
  userWidth = 0,
  userHeight = 0,
): { width: number; height: number } {
  if (collapsed) return { width: COLLAPSED_W, height: TAB_H };
  const right = Math.max(...childBounds.map((b) => b.x + b.width - origin.x + PADDING), 0);
  const bottom = Math.max(...childBounds.map((b) => b.y + b.height - origin.y + PADDING), 0);
  return { width: Math.max(MIN_W, userWidth, right), height: Math.max(MIN_H, userHeight, bottom) };
}

export function expandDragGroupWithChildren(
  ids: string[],
  shapes: ShapeDescriptor[],
): string[] {
  const result = new Set<string>(ids);
  const queue: string[] = [...ids];

  while (queue.length > 0) {
    const parentId = queue.shift()!;
    for (const shape of shapes) {
      if (shape.parentPackageId === parentId && !result.has(shape.id)) {
        result.add(shape.id);
        queue.push(shape.id);
      }
    }
  }

  return [...result];
}
