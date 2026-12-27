/** What the model explorer does to packages beyond a single model operation. */
import { cleanPath, moveToPackage } from '../../../core/domain/vfs/packages';
import { putInPackage } from '../../../core/domain/vfs/packageViews';
import { editDiagram, modelOfFile } from '../../../store/editDiagram';
import { drawnPackage, viewOfFile } from './packagePlacement';

/**
 * Moves a classifier or a package into the package at `path`, and on the open
 * diagram goes inside it if both are drawn. Without a path, to the top.
 */
export function moveIntoPackage({ fileId, elementId, path }: { fileId: string; elementId: string; path?: string }): void {
  const container = cleanPath(path);
  const nodes = viewOfFile(fileId)?.nodes ?? [];
  const holder = drawnPackage(modelOfFile(fileId), nodes, container);
  const drawn = nodes.find((n) => n.elementId === elementId);
  editDiagram({
    fileId,
    label: `Move to package: ${container || 'default'}`,
    model: (model) => { moveToPackage(model, elementId, container); },
    view: holder && drawn && drawn.parentPackageId !== holder.id
      ? (view) => putInPackage(view.nodes, drawn.id, holder.id)
      : undefined,
    affectedElementIds: [elementId],
  });
}
