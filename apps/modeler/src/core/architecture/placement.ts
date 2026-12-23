/**
 * Where a new element may go, given the level of the diagram it is drawn on.
 *
 * A diagram does not decide this; the viewpoint does. Drawing a container on a
 * container diagram makes it a child of the system being opened. Drawing a
 * person there makes a top-level element that sits beside it. A type the level
 * does not draw at all cannot be created there, so the palette can hide it
 * instead of letting the user find out by being refused.
 */

import { getViewpoint } from './viewpoints';
import type { ViewpointLookup } from './repository';

/** The types that can be created on a level: what it contains and what it shows beside it. */
export function creatableTypes(
  viewpointId: string,
  levelId: string,
  lookup: ViewpointLookup = getViewpoint,
): string[] {
  const level = lookup(viewpointId)?.levels[levelId];
  if (!level) return [];
  return [...(level.creates ?? new Set([...level.memberTypes, ...level.neighbourTypes]))];
}

/**
 * The parent a new element of `type` gets on this level: the scope for the
 * level's own members, nothing (top level) for neighbours. `undefined` when the
 * level cannot create that type.
 */
export function parentForNew(
  viewpointId: string,
  levelId: string,
  scopeId: string | null,
  type: string,
  lookup: ViewpointLookup = getViewpoint,
): string | null | undefined {
  const level = lookup(viewpointId)?.levels[levelId];
  if (!level || (level.creates && !level.creates.includes(type))) return undefined;
  if (level.memberTypes.includes(type)) return level.scopeType === null ? null : scopeId;
  if (level.neighbourTypes.includes(type)) return null;
  return undefined;
}

/**
 * The levels that can be opened from an element, in the order the viewpoint
 * declares them: a system its context and its containers, a container its
 * components. An element that cannot be decomposed opens none.
 */
export function levelsOpenedBy(
  viewpointId: string,
  element: { type: string; external?: boolean },
  lookup: ViewpointLookup = getViewpoint,
): string[] {
  const viewpoint = lookup(viewpointId);
  if (!viewpoint || (element.external && viewpoint.rules.externalIsAtomic)) return [];
  return Object.keys(viewpoint.levels).filter((id) => viewpoint.levels[id].scopeType === element.type);
}
