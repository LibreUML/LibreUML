/**
 * Frames on the canvas. A box that can hold others is drawn around what it
 * holds, from wherever that is right now — so it follows while a part of it is
 * being dragged — and at its own place when it holds nothing.
 */
import { nestedBoxes } from '../../core/architecture';
import { isArchElementViewModel } from '../../adapters/view-models/node.view-model';
import type { NodeBounds } from '../edges/geometry';
import type { ShapeDescriptor } from '../types/canvas.types';

/** Drawn as a frame rather than as a box. */
export function isArchFrame(shape: Pick<ShapeDescriptor, 'data'>): boolean {
  return isArchElementViewModel(shape.data) && !!shape.data.frame;
}

type Position = { x: number; y: number };

/**
 * Replaces the bounds of every frame with the box around its contents. A frame
 * that is itself being dragged follows; one that is not keeps the shape it had,
 * so something leaving it is seen to leave.
 */
export function frameArchHolders(
  bounds: Map<string, NodeBounds>,
  shapes: readonly ShapeDescriptor[],
  restOf: (shape: ShapeDescriptor) => Position,
  dragged: ReadonlyMap<string, Position> | null | undefined,
): void {
  if (!shapes.some(isArchFrame)) return;
  const parts = shapes.filter((s) => isArchElementViewModel(s.data));
  const boxesAt = (positionOf: (s: ShapeDescriptor) => Position) =>
    nestedBoxes(
      parts.map((s) => ({ id: s.id, parentId: s.parentPackageId, ...positionOf(s) })),
      (id) => bounds.get(id)!,
    );
  const rest = boxesAt(restOf);
  const live = dragged ? boxesAt((s) => dragged.get(s.id) ?? restOf(s)) : rest;
  for (const shape of parts) {
    if (isArchFrame(shape)) bounds.set(shape.id, (dragged?.has(shape.id) ? live : rest).get(shape.id)!);
  }
}
