/**
 * An actor or a domain entity and the class that stands for it. In UML they are
 * different things (a role outside the system or a concept of the domain, and
 * what the software keeps about it), so they are linked, never merged.
 */
import type { IRAttribute, IRDomainAttribute, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { renameIn } from '../../core/domain/vfs/typeReferences';
import { newId } from './context';

export type SubjectKind = 'actor' | 'entity';

const key = (name: string) => name.trim().toLocaleLowerCase();

/** Everything that can be linked to a class. */
function subjects(model: SemanticModel) {
  return [
    ...Object.values(model.actors ?? {}).map((element) => ({ kind: 'actor' as SubjectKind, element })),
    ...Object.values(model.domainEntities ?? {}).map((element) => ({ kind: 'entity' as SubjectKind, element })),
  ];
}

export function classLinkSubject(model: SemanticModel, id: string) {
  return model.actors?.[id] ?? model.domainEntities?.[id];
}

/**
 * Names that matched keep matching: renaming either end renames the other,
 * while two named differently on purpose stay as they are. Call inside the
 * rename's own step, after the new name is written.
 */
export function followRename(model: SemanticModel, id: string, before: string, after: string): void {
  if (before === after) return;
  const subject = classLinkSubject(model, id);
  const classId = subject ? subject.classId : id;
  const owner = classId ? model.classes[classId] : undefined;
  if (!classId || !owner) return;
  // Renamed from the other end: the class follows only if they were named alike.
  if (subject) {
    if (owner.name !== before) return;
    owner.name = after;
  }
  for (const { element } of subjects(model)) {
    if (element.classId === classId && element.name === before) element.name = after;
  }
}

/** Actors and entities that share their name with a class without saying whether it is theirs. */
export function unlinkedNamesakes(
  model: SemanticModel,
): { subjectId: string; kind: SubjectKind; classId: string; name: string }[] {
  const classes = new Map<string, string>();
  for (const cls of Object.values(model.classes ?? {})) {
    if (!classes.has(key(cls.name))) classes.set(key(cls.name), cls.id);
  }
  return subjects(model).flatMap(({ kind, element }) => {
    const classId = classes.get(key(element.name));
    return classId && !element.classId && !element.notTheNamesake
      ? [{ subjectId: element.id, kind, classId, name: element.name }]
      : [];
  });
}

/**
 * Gives the element a new class under its name and links them. An entity's
 * attributes are copied as a starting point. Call inside one commit.
 */
export function applyClassFor(model: SemanticModel, subjectId: string, classId: string): void {
  const subject = classLinkSubject(model, subjectId);
  if (!subject) return;
  const attributeIds = model.domainEntities?.[subjectId]?.attributeIds ?? [];
  /** A concept used as a type becomes the class that implements it. */
  const typeOf = (attribute: IRDomainAttribute): string | undefined => {
    const classes = Object.entries(attribute.typeRefs ?? {}).flatMap(([name, id]) => {
      const cls = model.classes[model.domainEntities?.[id]?.classId ?? ''];
      return cls ? [[name, cls.name] as const] : [];
    });
    return attribute.type && renameIn(attribute.type, new Map(classes));
  };
  const attributes: IRAttribute[] = attributeIds.flatMap((id) => model.domainAttributes?.[id] ?? []).map((attribute) => (
    { id: newId(), kind: 'ATTRIBUTE', name: attribute.name, type: typeOf(attribute) ?? 'String', visibility: 'private' }
  ));
  for (const attribute of attributes) model.attributes[attribute.id] = attribute;
  model.classes[classId] = {
    id: classId, kind: 'CLASS', name: subject.name, attributeIds: attributes.map((a) => a.id), operationIds: [],
  };
  subject.classId = classId;
}

/** A copy of an element is a new subject: it stands for nothing yet. */
export function withoutClassLink<T extends { classId?: string; notTheNamesake?: boolean }>(element: T): T {
  const copy = { ...element };
  delete copy.classId;
  delete copy.notTheNamesake;
  return copy;
}
