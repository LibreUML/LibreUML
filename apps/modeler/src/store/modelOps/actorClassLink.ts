/**
 * An actor and the class that stands for it. In UML they are two things (a role
 * outside the system, and what the system keeps about it), so they are linked,
 * never merged.
 */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const key = (name: string) => name.trim().toLocaleLowerCase();

/**
 * Names that matched keep matching: renaming either end renames the other,
 * while an actor and a class named differently on purpose stay as they are.
 * Call inside the rename's own step, after the new name is written.
 */
export function followRename(model: SemanticModel, id: string, before: string, after: string): void {
  if (before === after) return;
  const actor = model.actors?.[id];
  const classId = actor ? actor.classId : id;
  const owner = classId ? model.classes[classId] : undefined;
  if (!classId || !owner) return;
  // Renamed from the actor: the class follows only if they were named alike.
  if (actor) {
    if (owner.name !== before) return;
    owner.name = after;
  }
  for (const other of Object.values(model.actors ?? {})) {
    if (other.classId === classId && other.name === before) other.name = after;
  }
}

/** Actors that share their name with a class without saying whether it is theirs. */
export function unlinkedNamesakes(model: SemanticModel): { actorId: string; classId: string; name: string }[] {
  const classes = new Map<string, string>();
  for (const cls of Object.values(model.classes ?? {})) {
    if (!classes.has(key(cls.name))) classes.set(key(cls.name), cls.id);
  }
  return Object.values(model.actors ?? {}).flatMap((actor) => {
    const classId = classes.get(key(actor.name));
    return classId && !actor.classId ? [{ actorId: actor.id, classId, name: actor.name }] : [];
  });
}
