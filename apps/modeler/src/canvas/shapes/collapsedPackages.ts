/** Whether any package around this shape is collapsed, which hides it and its edges. */
import { isPackageViewModel } from '../../adapters/view-models/node.view-model';
import type { KonvaCanvasControllerResult } from '../hooks/useKonvaCanvasController';

type Shape = KonvaCanvasControllerResult['shapes'][number];

export function isInsideCollapsedPackage(shape: Shape, shapes: readonly Shape[]): boolean {
  let parentId: string | null | undefined = shape.parentPackageId;
  while (parentId) {
    const parent = shapes.find((s) => s.id === parentId);
    if (parent && isPackageViewModel(parent.data) && parent.data.collapsed) return true;
    parentId = parent?.parentPackageId;
  }
  return false;
}
