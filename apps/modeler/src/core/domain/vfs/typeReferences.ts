/**
 * The types written on members, concepts and columns point at what they name by
 * id, so renaming a class renames every mention of it. The text stays what is
 * shown and exported; `typeRefs` records which element each name in it means.
 *
 * A member without references (an older file) gets them by name, when exactly
 * one classifier answers to it.
 */
import type { IRDomainAttribute, SemanticModel } from './vfs.types';

/** What separates the names inside a type: generics, arrays, unions, qualifiers. */
const SEGMENT = /[^<>,[\]()|&?*:;.]+/g;

const bare = (segment: string) => segment.replace(/^.*\b(?:extends|super)\s+/, '').trim();

export function namesIn(type: string): string[] {
  return (type.match(SEGMENT) ?? []).map(bare).filter(Boolean);
}

export function renameIn(type: string, renames: Map<string, string>): string {
  return type.replace(SEGMENT, (segment) => {
    const name = bare(segment);
    const next = renames.get(name);
    if (next === undefined) return segment;
    const at = segment.lastIndexOf(name);
    return segment.slice(0, at) + next + segment.slice(at + name.length);
  });
}

/**
 * Who writes a type decides what a name in it can mean: a member of a class, a
 * classifier; an attribute of a concept, another concept before a classifier;
 * a column, only what is a type in a database too.
 */
type Writer = 'member' | 'concept' | 'column';

/** One place that names types, whatever it calls the fields where it does. */
interface Mention {
  writer: Writer;
  id: string;
  /** Holds the references; the same element in the model before, if it was there. */
  holder: { typeRefs?: Record<string, string> };
  old?: { typeRefs?: Record<string, string> };
  names: string[];
  rename: (renames: Map<string, string>) => void;
}

/** The names a `<K, V extends Comparable<V>>` takes from outside: its limits, not its parameters. */
function namesInGenerics(generics: string): string[] {
  const own = new Set<string>();
  let depth = 0;
  // A parameter is the first word after the outer bracket or one of its commas.
  let first = false;
  for (const [token] of generics.matchAll(/[<>,]|[^<>,\s&?]+/g)) {
    if (token === '<') { depth += 1; first = depth === 1; }
    else if (token === '>') depth -= 1;
    else if (token === ',') first = depth === 1;
    else { if (first) own.add(token); first = false; }
  }
  return namesIn(generics).filter((name) => !own.has(name));
}

function mentionsIn(model: SemanticModel, before: SemanticModel | null | undefined): Mention[] {
  const all: Mention[] = [];
  for (const attribute of Object.values(model.attributes ?? {})) {
    all.push({
      writer: 'member', id: attribute.id, holder: attribute, old: before?.attributes?.[attribute.id], names: namesIn(attribute.type ?? ''),
      rename: (renames) => { attribute.type = renameIn(attribute.type, renames); },
    });
  }
  for (const operation of Object.values(model.operations ?? {})) {
    all.push({
      writer: 'member', id: operation.id, holder: operation, old: before?.operations?.[operation.id],
      names: [operation.returnType, ...(operation.parameters ?? []).map((p) => p.type), ...(operation.exceptions ?? [])].flatMap((t) => namesIn(t ?? '')),
      rename: (renames) => {
        if (operation.returnType) operation.returnType = renameIn(operation.returnType, renames);
        for (const parameter of operation.parameters ?? []) parameter.type = renameIn(parameter.type ?? '', renames);
        if (operation.exceptions) operation.exceptions = operation.exceptions.map((e) => renameIn(e, renames));
      },
    });
  }
  for (const key of ['classes', 'interfaces'] as const) {
    for (const element of Object.values(model[key] ?? {})) {
      if (!element.generics && !element.typeRefs) continue;
      all.push({
        writer: 'member', id: element.id, holder: element, old: before?.[key]?.[element.id], names: namesInGenerics(element.generics ?? ''),
        rename: (renames) => { element.generics = renameIn(element.generics!, renames); },
      });
    }
  }
  for (const attribute of Object.values(model.domainAttributes ?? {})) {
    all.push({
      writer: 'concept', id: attribute.id, holder: attribute, old: before?.domainAttributes?.[attribute.id], names: namesIn(attribute.type ?? ''),
      rename: (renames) => { attribute.type = renameIn(attribute.type!, renames); },
    });
  }
  for (const attribute of Object.values(model.erAttributes ?? {})) {
    all.push({
      writer: 'column', id: attribute.id, holder: attribute, old: before?.erAttributes?.[attribute.id], names: namesIn(attribute.dataType ?? ''),
      rename: (renames) => { attribute.dataType = renameIn(attribute.dataType!, renames); },
    });
  }
  return all;
}

/** `price: Money`, the way UML writes it, as the name and the type. */
export function splitDomainAttribute(text: string): Pick<IRDomainAttribute, 'name' | 'type'> {
  const [, name, type] = /^\s*([^:]*[^:\s])\s*:\s*(\p{L}.*)$/u.exec(text) ?? [];
  return name ? { name, type: type.trim() } : { name: text.trim() };
}

export const domainAttributeText = ({ name, type }: { name: string; type?: string }): string => (type ? `${name}: ${type}` : name);

interface Index {
  nameOf: Map<string, string>;
  /** Which element a name means where it is written. */
  resolve: (name: string, mention: Pick<Mention, 'id' | 'writer'>) => string | undefined;
}

function indexOf(model: SemanticModel): Index {
  const nameOf = new Map<string, string>();
  const packageOf = new Map<string, string>();
  const classifiers = new Map<string, string[]>();
  const concepts = new Map<string, string[]>();
  const memberPackage = new Map<string, string>();
  const add = (to: Map<string, string[]>, { id, name }: { id: string; name: string }) => {
    nameOf.set(id, name);
    const same = to.get(name);
    if (same) same.push(id);
    else to.set(name, [id]);
  };

  for (const all of [model.classes, model.interfaces, model.enums, model.dataTypes]) {
    for (const element of Object.values(all ?? {})) {
      const { id, packageName, attributeIds, operationIds } = element as {
        id: string; packageName?: string; attributeIds?: string[]; operationIds?: string[];
      };
      add(classifiers, element);
      packageOf.set(id, packageName ?? '');
      for (const member of [id, ...(attributeIds ?? []), ...(operationIds ?? [])]) memberPackage.set(member, packageName ?? '');
    }
  }
  for (const entity of Object.values(model.domainEntities ?? {})) add(concepts, entity);

  return {
    nameOf,
    resolve: (name, { id: writerId, writer }) => {
      const concept = writer === 'concept' ? concepts.get(name) : undefined;
      if (concept) return concept.length === 1 ? concept[0] : undefined;
      const all = (classifiers.get(name) ?? []).filter((id) => writer !== 'column' || !!model.enums?.[id] || !!model.dataTypes?.[id]);
      if (all.length <= 1) return all[0];
      // Namesakes: the one in the member's own package, if there is only one.
      const near = all.filter((id) => packageOf.get(id) === (memberPackage.get(writerId) ?? ''));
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
  // Whoever writes an attribute of a concept writes one text.
  for (const attribute of Object.values(after.domainAttributes ?? {})) {
    if (attribute.type || !attribute.name.includes(':')) continue;
    const split = splitDomainAttribute(attribute.name);
    if (split.type) Object.assign(attribute, split);
  }

  const now = indexOf(after);
  const then = before ? indexOf(before) : undefined;

  for (const mention of mentionsIn(after, before)) {
    const { holder, old } = mention;
    const renames = new Map<string, string>();
    const refs: Record<string, string> = {};

    for (const name of new Set(mention.names)) {
      const meant = old?.typeRefs?.[name] ?? holder.typeRefs?.[name] ?? then?.resolve(name, mention);
      const current = meant ? now.nameOf.get(meant) : undefined;
      if (meant && current !== undefined) {
        if (current !== name) renames.set(name, current);
        refs[current] = meant;
      } else {
        const found = now.resolve(name, mention);
        if (found) refs[name] = found;
      }
    }

    if (renames.size > 0) mention.rename(renames);
    if (!sameRefs(holder.typeRefs, refs)) {
      if (Object.keys(refs).length > 0) holder.typeRefs = refs;
      else delete holder.typeRefs;
    }
  }
}

const TYPED = [
  'classes', 'interfaces', 'enums', 'dataTypes', 'attributes', 'operations', 'domainEntities', 'domainAttributes', 'erAttributes',
] as const;

/** Whether anything a type points from or at has changed. */
export function touchesTypes(before: SemanticModel | null | undefined, after: SemanticModel): boolean {
  return !before || TYPED.some((key) => before[key] !== after[key]);
}
