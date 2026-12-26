/**
 * A package dragged from the explorer onto a diagram: refused if already drawn,
 * asked about if it has contents, otherwise placed.
 */
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import type { SemanticModel, VFSFile, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';
import { placePackage } from './packagePlacement';

export interface PackageDropQuestion {
  packageFullPath: string;
  parentPath: string;
  classCount: number;
  subPackageCount: number;
  position: { x: number; y: number };
  isStandaloneFile: boolean;
}

export type PackageDropOutcome =
  | { kind: 'ignored' }
  | { kind: 'already-drawn' }
  | { kind: 'ask'; question: PackageDropQuestion }
  | { kind: 'placed' };

function getParentContent(
  parentPath: string,
  draggingPath: string,
  model: SemanticModel | null,
): { classCount: number; subPackageCount: number; siblingCount: number } {
  if (!model) return { classCount: 0, subPackageCount: 0, siblingCount: 0 };

  const classCount = [
    ...Object.values(model.classes),
    ...Object.values(model.interfaces),
    ...Object.values(model.enums),
  ].filter((el: any) => el.packageName === parentPath).length;

  const allPkgPaths = new Set([
    ...Object.values(model.packages).map((p) => p.name),
    ...(model.packageNames ?? []),
  ]);
  const directSubs = [...allPkgPaths].filter((n) => {
    if (!n.startsWith(parentPath + '.')) return false;
    return !n.slice(parentPath.length + 1).includes('.');
  });

  return {
    classCount,
    subPackageCount: directSubs.length,
    siblingCount: directSubs.filter((n) => n !== draggingPath).length,
  };
}

/** The dotted name of a drawn package, following the packages it sits inside. */
function drawnPath(model: SemanticModel, nodes: readonly ViewNode[], viewNode: ViewNode): string | null {
  const pkg = model.packages?.[viewNode.elementId];
  if (!pkg) return null;
  let path = pkg.name;
  let current = viewNode;
  while (current.parentPackageId) {
    const parent = nodes.find((n) => n.id === current.parentPackageId);
    const parentPkg = parent && model.packages?.[parent.elementId];
    if (!parent || !parentPkg) break;
    path = `${parentPkg.name}.${path}`;
    current = parent;
  }
  return path;
}

export function dropPackage({
  activeTabId, packageFullPath, position,
}: {
  activeTabId: string;
  packageFullPath: string;
  position: { x: number; y: number };
}): PackageDropOutcome {
  const file = useVFSStore.getState().project?.nodes[activeTabId] as VFSFile | undefined;
  if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return { kind: 'ignored' };
  const nodes = file.content.nodes;
  const isStandaloneFile = file.standalone === true;
  const model = isStandaloneFile ? getLocalModel(activeTabId) : useModelStore.getState().model;

  const drawnAs = (path: string) =>
    model ? nodes.find((vn) => drawnPath(model, nodes, vn) === path) : undefined;
  if (drawnAs(packageFullPath)) return { kind: 'already-drawn' };

  const content = getParentContent(packageFullPath, packageFullPath, model ?? null);
  if (content.classCount > 0 || content.subPackageCount > 0) {
    return {
      kind: 'ask',
      question: {
        packageFullPath,
        // The layout hangs from the dragged package itself.
        parentPath: packageFullPath,
        classCount: content.classCount,
        subPackageCount: content.subPackageCount,
        position,
        isStandaloneFile,
      },
    };
  }

  const segments = packageFullPath.split('.');
  const parent = segments.length > 1 ? drawnAs(segments.slice(0, -1).join('.')) : undefined;
  placePackage({ activeTabId, packageFullPath, position, isStandaloneFile, parentViewNodeId: parent?.id ?? null });
  return { kind: 'placed' };
}
