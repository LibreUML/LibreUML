import type { ArchElement, ArchRelation, ArchitectureModel, Viewpoint } from './types';

/** Direct children of an element, in a stable order. */
export function childrenOf(model: ArchitectureModel, id: string): ArchElement[] {
  return Object.values(model.elements)
    .filter((e) => e.parentId === id)
    .sort(byName);
}

/** Every descendant, depth first. Safe on a corrupt model: a cycle is cut. */
export function descendantsOf(model: ArchitectureModel, id: string): ArchElement[] {
  const out: ArchElement[] = [];
  const seen = new Set<string>([id]);
  const walk = (parent: string) => {
    for (const child of childrenOf(model, parent)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      walk(child.id);
    }
  };
  walk(id);
  return out;
}

/** Parent, grandparent… up to the root. Safe on a corrupt model. */
export function ancestorsOf(model: ArchitectureModel, id: string): ArchElement[] {
  const out: ArchElement[] = [];
  const seen = new Set<string>([id]);
  let current = model.elements[id]?.parentId;
  while (current && !seen.has(current)) {
    const parent = model.elements[current];
    if (!parent) break;
    seen.add(current);
    out.push(parent);
    current = parent.parentId;
  }
  return out;
}

/** Relations that start or end at the element. */
export function relationsOf(model: ArchitectureModel, id: string): ArchRelation[] {
  return Object.values(model.relations).filter((r) => r.sourceId === id || r.targetId === id);
}

/** True when `candidate` is `id` itself or one of its ancestors or descendants. */
export function isInSameLineage(model: ArchitectureModel, id: string, candidate: string): boolean {
  if (id === candidate) return true;
  return (
    ancestorsOf(model, id).some((a) => a.id === candidate) ||
    ancestorsOf(model, candidate).some((a) => a.id === id)
  );
}

/**
 * Whether the viewpoint lets `source` and `target` be connected by a relation
 * of `relationType`. This is the answer the editor can use to refuse or
 * highlight a connection while it is being drawn.
 */
export function canRelate(
  viewpoint: Viewpoint,
  relationType: string,
  source: ArchElement,
  target: ArchElement,
): boolean {
  const def = viewpoint.relationTypes[relationType];
  if (!def) return false;
  return def.pairs.some(
    ([s, t]) => (s === '*' || s === source.type) && (t === '*' || t === target.type),
  );
}

function byName(a: ArchElement, b: ArchElement): number {
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}
