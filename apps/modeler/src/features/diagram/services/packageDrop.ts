/**
 * A package dragged from the explorer onto a diagram: refused if already drawn,
 * asked about if it has contents, otherwise placed.
 */
import { modelOfFile } from '../../../store/editDiagram';
import { contentsOf, drawnPackage, placePackage, viewOfFile } from './packagePlacement';

export interface PackageDropQuestion {
  packageFullPath: string;
  classCount: number;
  subPackageCount: number;
  position: { x: number; y: number };
}

export type PackageDropOutcome =
  | { kind: 'ignored' }
  | { kind: 'already-drawn' }
  | { kind: 'ask'; question: PackageDropQuestion }
  | { kind: 'placed' };

export function dropPackage({
  activeTabId, packageFullPath, position,
}: {
  activeTabId: string;
  packageFullPath: string;
  position: { x: number; y: number };
}): PackageDropOutcome {
  const view = viewOfFile(activeTabId);
  if (!view) return { kind: 'ignored' };
  const model = modelOfFile(activeTabId);
  if (drawnPackage(model, view.nodes, packageFullPath)) return { kind: 'already-drawn' };

  const { members, packages } = contentsOf(model, packageFullPath);
  if (members.length > 0 || packages.length > 0) {
    return {
      kind: 'ask',
      question: { packageFullPath, classCount: members.length, subPackageCount: packages.length, position },
    };
  }
  placePackage({ fileId: activeTabId, path: packageFullPath, position });
  return { kind: 'placed' };
}
