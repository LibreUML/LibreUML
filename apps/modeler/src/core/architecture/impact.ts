/**
 * "What is affected if I change X?"
 *
 * A relation reads source -> target as "source uses target", so a change to the
 * target reaches the source, and from there whoever uses the source. Changing an
 * element changes its parts too.
 *
 * The answer keeps what the model states apart from what it only suggests:
 * someone who uses a whole system may or may not touch the part being changed,
 * so they are listed as *possibly* affected instead of being counted or hidden.
 */

import { ancestorsOf, removalClosure } from './queries';
import type { ArchElement, ArchRelation, ArchitectureModel } from './types';

export interface ImpactEntry {
  element: ArchElement;
  /** The relation that carries the change to this element. */
  via: ArchRelation;
  /** 1 = uses the changed element (or one of its parts) itself. */
  distance: number;
}

export interface ImpactReport {
  /** Reached by following relations; nearest first. */
  affected: ImpactEntry[];
  /** Use something that contains an affected part; not followed further. */
  possibly: ImpactEntry[];
}

export function impactOf(model: ArchitectureModel, id: string): ImpactReport {
  if (!model.elements[id]) return { affected: [], possibly: [] };

  // Whatever talks to a running copy of a part is reached by changing the part.
  const changed = [...removalClosure(model, id)];
  const relations = Object.values(model.relations);
  const reached = new Set<string>(changed);
  const affected: ImpactEntry[] = [];

  let frontier = new Set<string>(changed);
  for (let distance = 1; frontier.size > 0; distance++) {
    const next: ImpactEntry[] = [];
    for (const via of relations) {
      const element = model.elements[via.sourceId];
      if (!element || reached.has(element.id) || !frontier.has(via.targetId)) continue;
      reached.add(element.id);
      next.push({ element, via, distance });
    }
    affected.push(...next.sort(byName));
    frontier = new Set(next.map((e) => e.element.id));
  }

  const own = new Set(ancestorsOf(model, id).map((e) => e.id));
  const containers = new Set(own);
  for (const entry of affected) {
    for (const a of ancestorsOf(model, entry.element.id)) containers.add(a.id);
  }

  const possibly: ImpactEntry[] = [];
  const listed = new Set<string>();
  for (const via of relations) {
    const element = model.elements[via.sourceId];
    if (!element || !containers.has(via.targetId)) continue;
    if (reached.has(element.id) || own.has(element.id) || listed.has(element.id)) continue;
    listed.add(element.id);
    possibly.push({ element, via, distance: 1 });
  }

  return { affected, possibly: possibly.sort(byName) };
}

function byName(a: ImpactEntry, b: ImpactEntry): number {
  return a.element.name.localeCompare(b.element.name) || a.element.id.localeCompare(b.element.id);
}
