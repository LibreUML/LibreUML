/**
 * v2 — a package is its path (ADR-0040).
 *
 * Before, a package drawn inside another kept a short name and its place was
 * read from the drawing; one that was not drawn was only a string in
 * `packageNames`; and members could name the same package in several ways.
 */
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import {
  cleanPath, isWithin, joinPath, lastPart, packageMembers, syncPackages,
} from '../../core/domain/vfs/packages';
import { settleView } from '../../core/domain/vfs/packageViews';

/** What the old format also stored, each a copy of something said elsewhere. */
const COPIES = ['packageIds', 'classIds', 'interfaceIds', 'enumIds', 'dataTypeIds'];

export function migratePackagePaths(model: SemanticModel, views: readonly DiagramView[]): void {
  model.packages ??= {};
  const packages = model.packages;

  /** The package that a drawing shows around an element. */
  const drawnIn = new Map<string, string>();
  for (const { nodes } of views) {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const node of nodes) {
      const around = byId.get(node.parentPackageId ?? '')?.elementId;
      if (around && packages[around] && !drawnIn.has(node.elementId)) drawnIn.set(node.elementId, around);
    }
  }

  const nameOf = (id: string) => cleanPath(packages[id].name) || 'Package';
  const taken = new Set(Object.keys(packages).map(nameOf));
  const named = new Set([
    ...(model.packageNames ?? []), ...packageMembers(model).map((m) => m.packageName),
  ].map(cleanPath).filter(Boolean));

  const paths = new Map<string, string>();
  const pathOf = (id: string, below: ReadonlySet<string> = new Set()): string => {
    const known = paths.get(id);
    if (known) return known;
    const name = nameOf(id);
    const around = drawnIn.get(id);
    let path = name;
    if (around && around !== id && !below.has(around)) {
      const container = pathOf(around, new Set([...below, id]));
      path = isWithin(name, container) ? name : joinPath(container, name);
    } else if (!named.has(name)) {
      // Drawn by itself under its last part, while its members kept the whole path.
      const whole = [...named].filter((n) => n !== name && lastPart(n) === name && !taken.has(n));
      if (whole.length === 1) path = whole[0];
    }
    paths.set(id, path);
    return path;
  };
  Object.keys(packages).forEach((id) => pathOf(id));

  /** Members were given the names of all the packages around, joined, whole paths included. */
  const joined = new Map<string, string>();
  for (const id of Object.keys(packages)) {
    let name = nameOf(id);
    const seen = new Set([id]);
    for (let at = drawnIn.get(id); at && !seen.has(at); at = drawnIn.get(at)) {
      seen.add(at);
      name = joinPath(nameOf(at), name);
    }
    if (!joined.has(name)) joined.set(name, paths.get(id)!);
  }

  for (const member of packageMembers(model) as { id: string; packageName?: string; packageId?: string }[]) {
    const said = cleanPath(member.packageName);
    const holder = [member.packageId, drawnIn.get(member.id)].find((id) => id && packages[id]);
    const path = said ? joined.get(said) ?? said : holder && paths.get(holder);
    if (path) member.packageName = path;
    else delete member.packageName;
    delete member.packageId;
  }

  // Two packages that turn out to be the same one become one.
  const kept = new Map<string, string>();
  const same = new Map<string, string>();
  for (const [id, path] of paths) {
    if (kept.has(path)) {
      same.set(id, kept.get(path)!);
      delete packages[id];
      continue;
    }
    kept.set(path, id);
    packages[id].name = path;
    for (const key of COPIES) delete (packages[id] as unknown as Record<string, unknown>)[key];
  }
  if (same.size > 0) {
    for (const relation of Object.values(model.relations ?? {})) {
      relation.sourceId = same.get(relation.sourceId) ?? relation.sourceId;
      relation.targetId = same.get(relation.targetId) ?? relation.targetId;
    }
    for (const node of views.flatMap((v) => v.nodes)) node.elementId = same.get(node.elementId) ?? node.elementId;
  }

  syncPackages(model);
  for (const view of views) settleView(view.nodes, model);
}
