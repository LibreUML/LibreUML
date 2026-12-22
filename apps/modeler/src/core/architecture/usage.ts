/**
 * Reading the repository as a tree, and knowing where each element is drawn.
 *
 * The explorer shows the repository itself, not a diagram: every element once,
 * nested the way it is decomposed, with how many relations it has and which
 * diagrams draw it. Pure data in, pure data out (ADR-0021).
 */

import { childrenOf } from './queries';
import type { ArchElement, ArchitectureModel } from './types';

/** The least a diagram has to say for usage to be computed: its id, name and placed elements. */
export interface DiagramRef {
  id: string;
  name: string;
  elementIds: readonly string[];
}

export interface RepositoryNode {
  element: ArchElement;
  children: RepositoryNode[];
  /** Relations that start or end at this element (not its descendants). */
  relationCount: number;
  /** Diagrams that draw this element, in the order they were given. */
  usedIn: { id: string; name: string }[];
}

/**
 * Which diagrams draw each element. An element that no diagram draws maps to an
 * empty list, so the caller can tell "unused" from "unknown".
 */
export function usageByElement(
  model: ArchitectureModel,
  diagrams: readonly DiagramRef[],
): Record<string, { id: string; name: string }[]> {
  const out: Record<string, { id: string; name: string }[]> = {};
  for (const id of Object.keys(model.elements)) out[id] = [];
  for (const d of diagrams) {
    for (const elementId of new Set(d.elementIds)) {
      out[elementId]?.push({ id: d.id, name: d.name });
    }
  }
  return out;
}

/**
 * The whole repository as a forest: roots first by name, each with its parts.
 * An element whose parent is missing is shown as a root rather than lost, so a
 * damaged repository can still be opened and repaired.
 */
export function repositoryTree(
  model: ArchitectureModel,
  diagrams: readonly DiagramRef[] = [],
): RepositoryNode[] {
  const usage = usageByElement(model, diagrams);
  const relationCount: Record<string, number> = {};
  for (const r of Object.values(model.relations)) {
    relationCount[r.sourceId] = (relationCount[r.sourceId] ?? 0) + 1;
    if (r.targetId !== r.sourceId) relationCount[r.targetId] = (relationCount[r.targetId] ?? 0) + 1;
  }

  const seen = new Set<string>();
  const build = (element: ArchElement): RepositoryNode => {
    seen.add(element.id);
    return {
      element,
      relationCount: relationCount[element.id] ?? 0,
      usedIn: usage[element.id] ?? [],
      children: childrenOf(model, element.id)
        .filter((c) => !seen.has(c.id))
        .map(build),
    };
  };

  const roots = Object.values(model.elements)
    .filter((e) => !e.parentId || !model.elements[e.parentId])
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const tree = roots.map(build);
  // A cycle has no root: surface what is left instead of hiding it.
  for (const e of Object.values(model.elements)) {
    if (!seen.has(e.id)) tree.push(build(e));
  }
  return tree;
}
