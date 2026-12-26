/**
 * What the model explorer does to packages beyond a single model operation:
 * renaming one that may only exist as a name, moving an element into a drawn
 * package and putting a package on the diagram.
 */
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { IRPackage, SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';
import type { ModelOperations } from '../../../store/modelOps';
import { isDiagramView } from '../hooks/useVFSCanvasController';

/** Returns the new path, or null when there is nothing to rename. */
export function renamePackage({
  ops, model, irPackage, packagePath, newName,
}: {
  ops: ModelOperations;
  model: SemanticModel;
  /** The package behind this path; without one it only exists as a name. */
  irPackage: IRPackage | undefined;
  packagePath: string;
  newName: string;
}): string | null {
  const trimmed = newName.trim();
  if (!trimmed || trimmed === packagePath) return null;

  const segments = packagePath.split('.');
  segments[segments.length - 1] = trimmed;
  const newPath = segments.join('.');

  if (irPackage) {
    // Renaming through the name list would leave an empty twin on the diagram.
    ops.renamePackageElement(irPackage.id, trimmed);
    return newPath;
  }

  // The package and everything nested under it change their prefix.
  const moved = (name: string | undefined) =>
    name === packagePath ? newPath
      : name?.startsWith(`${packagePath}.`) ? `${newPath}${name.slice(packagePath.length)}`
        : null;
  const names = model.packageNames ?? [];
  for (const name of new Set([packagePath, ...names.filter((n) => moved(n))])) {
    ops.removePackageName(name);
    ops.addPackageName(moved(name)!);
  }
  for (const el of [...Object.values(model.classes), ...Object.values(model.interfaces), ...Object.values(model.enums)]) {
    const next = moved(el.packageName);
    if (next) ops.setElementPackage(el.id, next);
  }
  return newPath;
}

export function moveIntoDrawnPackage({
  fileId, isStandalone, elementId, viewNodeId, packageViewNodeId, packagePath,
}: {
  fileId: string;
  isStandalone: boolean;
  elementId: string;
  viewNodeId: string;
  packageViewNodeId: string;
  packagePath: string;
}): void {
  undoTransaction({
    label: `Move to package: ${packagePath}`,
    scope: isStandalone ? fileId : 'global',
    mutations: [
      {
        store: 'vfs',
        mutate: (draft: any) => {
          const file = draft.project?.nodes[fileId];
          if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return;
          const vn = file.content.nodes.find((n: ViewNode) => n.id === viewNodeId);
          if (vn) vn.parentPackageId = packageViewNodeId;
          // For standalone: also update packageName in localModel
          if (isStandalone && file.localModel) {
            const el = file.localModel.classes?.[elementId]
              ?? file.localModel.interfaces?.[elementId]
              ?? file.localModel.enums?.[elementId];
            if (el) el.packageName = packagePath;
          }
        },
      },
      ...(!isStandalone ? [{
        store: 'model' as const,
        mutate: (draft: any) => {
          if (!draft.model) return;
          const el = draft.model.classes[elementId]
            ?? draft.model.interfaces[elementId]
            ?? draft.model.enums[elementId];
          if (el) { el.packageName = packagePath; draft.model.updatedAt = Date.now(); }
        },
      }] : []),
    ],
    affectedElementIds: [elementId],
  });
}

export function addPackageToCanvas({
  fileId, isStandalone, packagePath, packageId,
}: {
  fileId: string;
  isStandalone: boolean;
  packagePath: string;
  /** Absent for a package that only exists as a name: it is created here. */
  packageId?: string;
}): void {
  if (packageId) {
    const newVNId = crypto.randomUUID();
    undoTransaction({
      label: `Add to canvas: ${packagePath}`,
      scope: fileId,
      mutations: [{
        store: 'vfs',
        mutate: (draft: any) => {
          const file = draft.project?.nodes[fileId];
          if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return;
          file.content.nodes.push({ id: newVNId, elementId: packageId, x: 200, y: 200, collapsed: false });
        },
      }],
      affectedElementIds: [packageId],
    });
  } else {
    // String-based semantic package → promote to IRPackage + ViewNode.
    // Use only the last dotted segment as the canvas label (e.g. "s.sa" → "sa").
    // Also remove the source string entry to prevent ghost duplicates once the
    // new IRPackage picks up an effective path different from the raw string.
    const simpleName = packagePath.split('.').pop()!;
    const newPkgId = crypto.randomUUID();
    const newVNId = crypto.randomUUID();

    if (isStandalone) {
      undoTransaction({
        label: `Add to canvas: ${packagePath}`,
        scope: fileId,
        mutations: [{
          store: 'vfs',
          mutate: (draft: any) => {
            const node = draft.project?.nodes[fileId];
            if (!node || node.type !== 'FILE') return;
            if (!node.localModel) return;
            node.localModel.packages[newPkgId] = {
              id: newPkgId, name: simpleName, kind: 'PACKAGE',
              packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
            };
            // Remove the string-based entry so it doesn't ghost back as a root node
            if (node.localModel.packageNames) {
              node.localModel.packageNames = node.localModel.packageNames.filter(
                (n: string) => n !== packagePath
              );
            }
            node.localModel.updatedAt = Date.now();
            if (isDiagramView(node.content)) {
              node.content.nodes.push({ id: newVNId, elementId: newPkgId, x: 200, y: 200, collapsed: false });
            }
          },
        }],
        affectedElementIds: [newPkgId],
      });
    } else {
      undoTransaction({
        label: `Add to canvas: ${packagePath}`,
        scope: 'global',
        mutations: [
          {
            store: 'model',
            mutate: (draft: any) => {
              if (!draft.model) return;
              draft.model.packages[newPkgId] = {
                id: newPkgId, name: simpleName, kind: 'PACKAGE',
                packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
              };
              // Remove the string-based entry
              if (draft.model.packageNames) {
                draft.model.packageNames = draft.model.packageNames.filter(
                  (n: string) => n !== packagePath
                );
              }
              draft.model.updatedAt = Date.now();
            },
          },
          {
            store: 'vfs',
            mutate: (draft: any) => {
              const file = draft.project?.nodes[fileId];
              if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return;
              file.content.nodes.push({ id: newVNId, elementId: newPkgId, x: 200, y: 200, collapsed: false });
            },
          },
        ],
        affectedElementIds: [newPkgId],
      });
    }
  }
}
