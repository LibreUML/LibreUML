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
  return level ? [...new Set([...level.memberTypes, ...level.neighbourTypes])] : [];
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
  if (!level) return undefined;
  if (level.memberTypes.includes(type)) return level.scopeType === null ? null : scopeId;
  if (level.neighbourTypes.includes(type)) return null;
  return undefined;
}

/**
 * The level a diagram opens when you go into an element of `type`, if the
 * viewpoint has one: a system opens its containers, a container its components.
 */
export function levelOpenedBy(
  viewpointId: string,
  type: string,
  lookup: ViewpointLookup = getViewpoint,
): string | null {
  const levels = lookup(viewpointId)?.levels;
  if (!levels) return null;
  return Object.keys(levels).find((id) => levels[id].scopeType === type) ?? null;
}
