/**
 * A swimlane that stands for a class or an actor is titled after it: picking
 * the responsible one names a lane nobody had named, and renaming it renames
 * the lane. A title somebody wrote stays.
 */
import type { SemanticModel } from './vfs.types';

/** The names the palette hands out: they say nothing, so the responsible one's name replaces them. */
const HANDED_OUT = /^(Lane|Partition)[ _]?\d*$/;

const nameIn = (model: SemanticModel | null | undefined, id: string | undefined): string | undefined =>
  id ? (model?.classes?.[id] ?? model?.actors?.[id])?.name : undefined;

/** Changes `after` in place, and only where a title differs. */
export function syncLaneTitles(before: SemanticModel | null | undefined, after: SemanticModel): void {
  for (const lane of Object.values(after.activityPartitions ?? {})) {
    const now = nameIn(after, lane.representsId);
    if (!now || now === lane.name) continue;
    const old = before?.activityPartitions?.[lane.id];
    const then = nameIn(before, old?.representsId);
    if (then === now) continue;
    // Titled after the responsible one it had, or never titled at all.
    if (lane.name === then || HANDED_OUT.test(lane.name)) lane.name = now;
  }
}

const TITLED = ['classes', 'actors', 'activityPartitions'] as const;

/** Whether anything a lane's title follows has changed. */
export function touchesLaneTitles(before: SemanticModel | null | undefined, after: SemanticModel): boolean {
  if (!before || !after.activityPartitions) return false;
  return TITLED.some((key) => before[key] !== after[key]);
}
