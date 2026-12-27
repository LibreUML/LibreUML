/**
 * Packages. Each one is an element of the model named by its full path
 * (`shop.sales`), so its parent is the package named by the path without the
 * last part, and what it holds says so in `packageName`. Diagrams only draw it.
 *
 * Every package anything names exists, with all those above it: `syncPackages`
 * keeps that true after each change (ADR-0040).
 */
import type { IRPackage, SemanticModel } from './vfs.types';

export const lastPart = (path: string): string => path.slice(path.lastIndexOf('.') + 1);
export const parentPath = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('.')));
export const joinPath = (parent: string, name: string): string => (parent ? `${parent}.${name}` : name);
/** Whether `path` is that package or is inside it. */
export const isWithin = (path: string | undefined, container: string): boolean =>
  path === container || !!path?.startsWith(`${container}.`);

/** What a user or a file wrote, without the empty parts. */
export const cleanPath = (path: string | undefined): string =>
  (path ?? '').split('.').map((part) => part.trim()).filter(Boolean).join('.');

export const packageAt = (model: SemanticModel | null | undefined, path: string | undefined): IRPackage | undefined =>
  (path ? Object.values(model?.packages ?? {}).find((p) => p.name === path) : undefined);

export const packagePaths = (model: SemanticModel | null | undefined): string[] =>
  Object.values(model?.packages ?? {}).map((p) => p.name).sort();

export interface PackageMember { id: string; name: string; packageName?: string }

export const packageMembers = (model: SemanticModel): PackageMember[] =>
  [model.classes, model.interfaces, model.enums, model.dataTypes].flatMap((all): PackageMember[] => Object.values(all ?? {}));

const memberWith = (model: SemanticModel, id: string): PackageMember | undefined =>
  model.classes?.[id] ?? model.interfaces?.[id] ?? model.enums?.[id] ?? model.dataTypes?.[id];

/** The package a classifier or another package is in, '' at the top; undefined for anything else. */
export function containerPathOf(model: SemanticModel, id: string): string | undefined {
  const own = model.packages?.[id];
  if (own) return parentPath(own.name);
  const member = memberWith(model, id);
  return member && (member.packageName ?? '');
}

/** The package at `path`, made along with those above it if missing. */
export function ensurePackage(model: SemanticModel, path: string | undefined): IRPackage | undefined {
  const name = cleanPath(path);
  if (!name) return undefined;
  const found = packageAt(model, name);
  if (found) return found;
  ensurePackage(model, parentPath(name));
  const id = crypto.randomUUID();
  model.packages ??= {};
  model.packages[id] = { id, kind: 'PACKAGE', name };
  return model.packages[id];
}

/** Whether the package can take that path: nobody else has it and it is not inside itself. */
export function canMovePackage(model: SemanticModel, id: string, path: string): boolean {
  const own = model.packages?.[id];
  const next = cleanPath(path);
  return !!own && !!next && next !== own.name && !isWithin(next, own.name) && !packageAt(model, next);
}

/** Renames or moves a package, and all it holds with it. */
export function movePackage(model: SemanticModel, id: string, path: string): boolean {
  if (!canMovePackage(model, id, path)) return false;
  const from = model.packages[id].name;
  const to = cleanPath(path);
  for (const p of Object.values(model.packages)) {
    if (isWithin(p.name, from)) p.name = to + p.name.slice(from.length);
  }
  for (const m of packageMembers(model)) {
    if (isWithin(m.packageName, from)) m.packageName = to + m.packageName!.slice(from.length);
  }
  ensurePackage(model, parentPath(to));
  return true;
}

/** Puts a classifier or a package inside another package, or at the top with ''. */
export function moveToPackage(model: SemanticModel, id: string, container: string | undefined): boolean {
  const target = cleanPath(container);
  const own = model.packages?.[id];
  if (own) return movePackage(model, id, joinPath(target, lastPart(own.name)));
  const member = memberWith(model, id);
  if (!member || (member.packageName ?? '') === target) return false;
  if (target) member.packageName = target;
  else delete member.packageName;
  ensurePackage(model, target);
  return true;
}

/** A package and every one inside it. */
export function packageSubtree(model: SemanticModel, id: string): Set<string> {
  const own = model.packages?.[id];
  return new Set(own ? Object.values(model.packages).filter((p) => isWithin(p.name, own.name)).map((p) => p.id) : []);
}

/** Classifiers in a package or in any inside it. */
export const membersWithin = (model: SemanticModel, path: string): PackageMember[] =>
  packageMembers(model).filter((m) => isWithin(m.packageName, path));

/** Whether anything that names a package has changed. */
export const touchesPackages = (before: SemanticModel | null | undefined, after: SemanticModel): boolean =>
  !before || !!after.packageNames
  || (['packages', 'classes', 'interfaces', 'enums', 'dataTypes'] as const).some((key) => before[key] !== after[key]);

/** Tidies what members name, and makes the packages that are only named, by a member or in the list older files have. Changes `model` in place. */
export function syncPackages(model: SemanticModel): void {
  for (const path of model.packageNames ?? []) ensurePackage(model, path);
  if (model.packageNames) delete model.packageNames;
  for (const member of packageMembers(model)) {
    const path = cleanPath(member.packageName);
    if (path === (member.packageName ?? '')) continue;
    if (path) member.packageName = path;
    else delete member.packageName;
  }
  const known = new Set(packagePaths(model));
  const named = [
    ...[...known].map(parentPath),
    ...packageMembers(model).map((member) => member.packageName),
  ];
  for (const path of new Set(named)) if (path && !known.has(path)) ensurePackage(model, path);
}
