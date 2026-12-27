/** Classifiers inside their packages, and the lines between packages. */
import type { IRRelation, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { packaged, uml, type XmiElement } from './tree';

interface Folder { path: string; content: XmiElement[]; folders: Map<string, Folder> }

/** `content` comes with the dotted name of its package; without one it stays at the top. */
export function inPackages(
  model: SemanticModel,
  content: { packageName?: string; element: XmiElement }[],
  /** Packages to write even if nothing is in them. */
  packageIds: Iterable<string> = [],
): XmiElement[] {
  const root: Folder = { path: '', content: [], folders: new Map() };
  const at = (path: string | undefined): Folder => (path ? path.split('.') : []).reduce((folder, name) => {
    const inside = folder.folders.get(name)
      ?? { path: folder.path ? `${folder.path}.${name}` : name, content: [], folders: new Map() };
    folder.folders.set(name, inside);
    return inside;
  }, root);

  const packages = Object.values(model.packages ?? {});
  for (const id of packageIds) if (model.packages[id]) at(model.packages[id].name);
  for (const { packageName, element } of content) at(packageName).content.push(element);

  const lines = Object.values(model.relations).filter((r) => r.kind.startsWith('PACKAGE_'));
  const idOf = (folder: Folder) => packages.find((p) => p.name === folder.path)?.id ?? `package_${folder.path}`;
  const written = new Set<string>();
  const collect = (folder: Folder) => { written.add(idOf(folder)); folder.folders.forEach(collect); };
  root.folders.forEach(collect);

  const line = (r: IRRelation) => (r.kind === 'PACKAGE_MERGE'
    ? uml('packageMerge', 'PackageMerge', r.id, { mergedPackage: [r.targetId] })
    // «access» is an import that goes no further than the package itself.
    : uml('packageImport', 'PackageImport', r.id, {
      importedPackage: [r.targetId], visibility: r.kind === 'PACKAGE_ACCESS' ? 'private' : 'public',
    }));
  const xmi = (folder: Folder): XmiElement[] => [
    ...folder.content,
    ...[...folder.folders].map(([name, inside]) => packaged('Package', idOf(inside), { name }, [
      ...lines.filter((r) => r.sourceId === idOf(inside) && written.has(r.targetId)).map(line),
      ...xmi(inside),
    ])),
  ];
  return xmi(root);
}
