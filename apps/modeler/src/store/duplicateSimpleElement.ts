/**
 * Duplicating the elements that are one record, with nothing of theirs stored
 * apart: actors, use cases, system boundaries, activity nodes and objects.
 */

import type { SemanticModel } from '../core/domain/vfs/vfs.types';
import { withoutClassLink } from './modelOps/classLink';

const SIMPLE = ['actors', 'useCases', 'systemBoundaries', 'activityNodes', 'objectInstances'] as const;

type Named = { id: string; name: string };

function collectionOf(model: SemanticModel, id: string): Record<string, Named> | undefined {
  return SIMPLE.map((key) => model[key] as Record<string, Named> | undefined).find((all) => all?.[id]);
}

export function isSimpleElement(model: SemanticModel, id: string): boolean {
  return !!collectionOf(model, id);
}

/** A copy under the next free name of its sort; an unnamed one stays unnamed. */
export function applyDuplicateSimpleElement(
  model: SemanticModel,
  id: string,
  newId: string,
  nextName: (taken: string[], base: string) => string,
): void {
  const all = collectionOf(model, id);
  if (!all) return;
  // Through JSON: the record may be a draft, and the copy must share no list with it.
  const copy = withoutClassLink(JSON.parse(JSON.stringify(all[id])) as Named & { classId?: string });
  const name = copy.name ? nextName(Object.values(all).map((e) => e.name), copy.name) : copy.name;
  all[newId] = { ...copy, id: newId, name };
  model.updatedAt = Date.now();
}

/** Whether duplicating a node that draws this element can copy the element too. */
export function canDuplicateElement(model: SemanticModel, id: string): boolean {
  const own = [
    model.classes, model.interfaces, model.enums, model.domainEntities,
    model.stateVertices, model.nodes, model.artifacts, model.components,
  ];
  return own.some((all) => !!all?.[id]) || isSimpleElement(model, id);
}
