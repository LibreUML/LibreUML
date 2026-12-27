/**
 * The types written on attributes and operations point at their classifiers by
 * id, so renaming a class renames every mention of it. The text stays what is
 * shown and exported; `typeRefs` records which element each name in it means.
 *
 * A member without references (an older file) gets them by name, when exactly
 * one classifier answers to it.
 */
import type { IRAttribute, IROperation, SemanticModel } from './vfs.types';

/** What separates the names inside a type: generics, arrays, unions, qualifiers. */
const SEGMENT = /[^<>,[\]()|&?*:;.]+/g;

const bare = (segment: string) => segment.replace(/^.*\b(?:extends|super)\s+/, '').trim();

export function namesIn(type: string): string[] {
  return (type.match(SEGMENT) ?? []).map(bare).filter(Boolean);
}

function renameIn(type: string, renames: Map<string, string>): string {
  return type.replace(SEGMENT, (segment) => {
    const name = bare(segment);
    const next = renames.get(name);
    if (next === undefined) return segment;
    const at = segment.lastIndexOf(name);
    return segment.slice(0, at) + next + segment.slice(at + name.length);
  });
}

type Member = IRAttribute | IROperation;

const textsOf = (member: Member): string[] =>
  member.kind === 'OPERATION' || 'parameters' in member
    ? [(member as IROperation).returnType ?? '', ...((member as IROperation).parameters ?? []).map((p) => p.type ?? '')]
    : [(member as IRAttribute).type ?? ''];

interface Index {
  nameOf: Map<string, string>;
  /** Which classifier a name means to the member that writes it. */
  resolve: (name: string, memberId: string) => string | undefined;
}

function indexOf(model: SemanticModel): Index {
  const nameOf = new Map<string, string>();
  const packageOf = new Map<string, string>();
  const named = new Map<string, string[]>();
  const memberPackage = new Map<string, string>();

  for (const all of [model.classes, model.interfaces, model.enums, model.dataTypes]) {
    for (const element of Object.values(all ?? {})) {
      const { id, name, packageName, attributeIds, operationIds } = element as {
        id: string; name: string; packageName?: string; attributeIds?: string[]; operationIds?: string[];
      };
      nameOf.set(id, name);
      packageOf.set(id, packageName ?? '');
      const same = named.get(name);
      if (same) same.push(id);
      else named.set(name, [id]);
      for (const member of [...(attributeIds ?? []), ...(operationIds ?? [])]) memberPackage.set(member, packageName ?? '');
    }
  }

  return {
    nameOf,
    resolve: (name, memberId) => {
      const all = named.get(name);
      if (!all || all.length === 1) return all?.[0];
      // Namesakes: the one in the member's own package, if there is only one.
      const near = all.filter((id) => packageOf.get(id) === (memberPackage.get(memberId) ?? ''));
      return near.length === 1 ? near[0] : undefined;
    },
  };
}

const sameRefs = (a: Record<string, string> = {}, b: Record<string, string> = {}) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);

/**
 * Brings the types of `after` up to date with what happened since `before`.
 * Changes `after` in place, and only where something differs.
 */
export function syncTypeReferences(before: SemanticModel | null | undefined, after: SemanticModel): void {
  const now = indexOf(after);
  const then = before ? indexOf(before) : undefined;
  const members: Member[] = [...Object.values(after.attributes ?? {}), ...Object.values(after.operations ?? {})];

  for (const member of members) {
    const old: Member | undefined = before?.attributes?.[member.id] ?? before?.operations?.[member.id];
    const renames = new Map<string, string>();
    const refs: Record<string, string> = {};

    for (const name of new Set(textsOf(member).flatMap(namesIn))) {
      const meant = old?.typeRefs?.[name] ?? member.typeRefs?.[name] ?? then?.resolve(name, member.id);
      const current = meant ? now.nameOf.get(meant) : undefined;
      if (meant && current !== undefined) {
        if (current !== name) renames.set(name, current);
        refs[current] = meant;
      } else {
        const found = now.resolve(name, member.id);
        if (found) refs[name] = found;
      }
    }

    if (renames.size > 0) {
      if ('parameters' in member) {
        const operation = member as IROperation;
        if (operation.returnType) operation.returnType = renameIn(operation.returnType, renames);
        for (const parameter of operation.parameters) parameter.type = renameIn(parameter.type, renames);
      } else {
        (member as IRAttribute).type = renameIn((member as IRAttribute).type, renames);
      }
    }
    if (!sameRefs(member.typeRefs, refs)) {
      if (Object.keys(refs).length > 0) member.typeRefs = refs;
      else delete member.typeRefs;
    }
  }
}

const TYPED = ['classes', 'interfaces', 'enums', 'dataTypes', 'attributes', 'operations'] as const;

/** Whether anything a type points from or at has changed. */
export function touchesTypes(before: SemanticModel | null | undefined, after: SemanticModel): boolean {
  return !before || TYPED.some((key) => before[key] !== after[key]);
}
