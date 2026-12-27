/** The lines of a file, each between two elements that have been read. */
import type { IRAssociationEnd, RelationKind } from '../../../core/domain/vfs/vfs.types';
import { relate, type Reading } from './reading';

const isTrace = (el: Element, stereotypes: string[]) => /^trace$/i.test(el.getAttribute('name') ?? '') || stereotypes.some((s) => /^trace$/i.test(s));

/** The class behind an actor or a concept. Says whether that is what this line was. */
function readTrace({ file, model }: Reading, el: Element): boolean {
  const ends = [...file.refs(el, 'client'), ...file.refs(el, 'supplier')];
  const classId = ends.find((id) => model.classes[id]);
  const subject = ends.map((id) => model.actors[id] ?? model.domainEntities?.[id]).find(Boolean);
  if (!classId || !subject) return false;
  subject.classId = classId;
  file.take(el);
  return true;
}

/**
 * The end marked as an aggregation is the part, and is the source here: the
 * whole is where the diamond goes (ADR-0039). Without a diamond they stay in
 * the order they come.
 */
function readAssociation(reading: Reading, el: Element): void {
  const { file } = reading;
  const members = file.refs(el, 'memberEnd').flatMap((id) => file.get(id) ?? []);
  const ends = [...new Set([...members, ...file.children(el, 'ownedEnd')])];
  // More than two ends is a diamond with lines of its own, which does not exist here.
  if (ends.length !== 2) return;
  const diamond = (end: Element) => ['shared', 'composite'].includes(end.getAttribute('aggregation') ?? '');
  const [source, target] = diamond(ends[1]) && !diamond(ends[0]) ? [ends[1], ends[0]] : ends;
  const inClass = (end: Element) => end.localName === 'ownedAttribute';
  const typeOf = (end: Element, other: Element) => file.ref(end, 'type') ?? (inClass(other) ? file.idOf(other.parentElement!) : undefined);
  const navigable = new Set(file.refs(el, 'navigableOwnedEnd'));

  const read = (end: Element, other: Element): IRAssociationEnd | undefined => {
    const elementId = typeOf(end, other);
    const multiplicity = file.multiplicity(file.take(end));
    // Before version 2 LibreUML made up these names.
    const role = file.ownVersion === '1.0' ? undefined : end.getAttribute('name');
    // An end that belongs to the class can be reached from it; both ways is the same as saying nothing.
    const reached = navigable.has(file.idOf(end)) || (inClass(end) && !inClass(other));
    return elementId && (multiplicity || role || reached)
      ? { elementId, ...(role ? { role } : {}), ...(multiplicity ? { multiplicity } : {}), ...(reached ? { isNavigable: true } : {}) }
      : undefined;
  };
  const kind: RelationKind = !diamond(source) ? 'ASSOCIATION'
    : source.getAttribute('aggregation') === 'composite' ? 'COMPOSITION' : 'AGGREGATION';
  relate(reading, el, kind, typeOf(source, target), typeOf(target, source), {
    sourceEnd: read(source, target), targetEnd: read(target, source),
  });
}

const BY_TYPE: Record<string, RelationKind> = {
  Dependency: 'DEPENDENCY', Usage: 'USAGE', Realization: 'REALIZATION', Substitution: 'REALIZATION', Abstraction: 'DEPENDENCY',
};

function readExtend(reading: Reading, el: Element, sourceId: string | undefined): void {
  const { file } = reading;
  const condition = file.children(el, 'condition')[0];
  const said = file.text(condition && file.children(condition, 'specification')[0]);
  const point = file.get(file.ref(el, 'extensionLocation'))?.getAttribute('name');
  relate(reading, el, 'EXTEND', sourceId, file.ref(el, 'extendedCase'), { condition: said, extensionPoint: point });
}

/** Everything that joins two elements, wherever in the file it is written. */
export function readLines(reading: Reading): void {
  const { file, model } = reading;
  for (const el of file.roots.flatMap((root) => file.within(root))) {
    // A library of types in another file.
    if (el.localName === 'packageImport' && file.children(el, 'importedPackage')[0]?.hasAttribute('href')) { file.take(el); continue; }
    const owner = () => (el.parentElement ? file.idOf(el.parentElement) : undefined);
    const between = (kind: RelationKind, target: string) => relate(reading, el, kind, owner(), file.ref(el, target));
    const type = file.typeOf(el);
    // Some tools write any of them as one more member.
    switch (type || el.localName[0].toUpperCase() + el.localName.slice(1)) {
      case 'Generalization': between('GENERALIZATION', 'general'); continue;
      case 'InterfaceRealization': between('REALIZATION', file.refs(el, 'contract').length > 0 ? 'contract' : 'supplier'); continue;
      case 'Manifestation': between('MANIFESTATION', file.refs(el, 'utilizedElement').length > 0 ? 'utilizedElement' : 'supplier'); continue;
      case 'Include': relate(reading, el, 'INCLUDE', file.ref(el, 'includingCase') ?? owner(), file.ref(el, 'addition')); continue;
      case 'Extend': readExtend(reading, el, file.ref(el, 'extension') ?? owner()); continue;
      case 'PackageMerge': between('PACKAGE_MERGE', 'mergedPackage'); continue;
      case 'PackageImport': between(el.getAttribute('visibility') === 'private' ? 'PACKAGE_ACCESS' : 'PACKAGE_IMPORT', 'importedPackage'); continue;
    }
    if (type === 'Association' || type === 'CommunicationPath') { readAssociation(reading, el); continue; }
    const kind = BY_TYPE[type];
    if (!kind || (type === 'Abstraction' && isTrace(el, file.stereotypesOf(el)) && readTrace(reading, el))) continue;
    // Between two objects there is nothing but links.
    const [client, supplier] = [file.ref(el, 'client'), file.ref(el, 'supplier')];
    const link = model.objectInstances[client ?? ''] && model.objectInstances[supplier ?? ''];
    relate(reading, el, link ? 'ASSOCIATION' : kind, client, supplier);
  }
}
