/** Classes, interfaces, enumerations and data types of a file, with their members. */
import type { IRAttribute, IROperation, IRParameter, Visibility } from '../../../core/domain/vfs/vfs.types';
import { named, type Reading } from './reading';

const VISIBILITIES = new Set(['public', 'private', 'protected', 'package']);
const visibility = (el: Element): Visibility => {
  const said = el.getAttribute('visibility') ?? '';
  return VISIBILITIES.has(said) ? said as Visibility : 'public';
};
const isMany = (multiplicity: string | undefined) => !!multiplicity && !['0', '1', '0..1'].includes(multiplicity);

/** Its type, by name; the link to the classifier is made for all members when they are in the model. */
function typeOf({ file, model }: Reading, el: Element): { text: string; refs: Record<string, string> } {
  const type = file.typeName(el);
  if (!type) return { text: '', refs: {} };
  const known = type.id && (model.classes[type.id] || model.interfaces[type.id] || model.enums[type.id]);
  return { text: type.name, refs: known ? { [type.name]: type.id! } : {} };
}

function readAttribute(reading: Reading, el: Element): string {
  const { file, model } = reading;
  const { text, refs } = typeOf(reading, el);
  const said = file.multiplicity(el);
  // Most tools write the multiplicity of every attribute, even if it is the default.
  const multiplicity = said === '1' && !file.ownVersion ? undefined : said;
  const defaultValue = file.text(file.children(el, 'defaultValue')[0]) || el.getAttribute('default') || '';
  const attribute: IRAttribute = {
    ...named(reading, el), kind: 'ATTRIBUTE', type: text, visibility: visibility(el),
    ...(Object.keys(refs).length > 0 ? { typeRefs: refs } : {}),
    ...(multiplicity ? { multiplicity } : {}), ...(defaultValue ? { defaultValue } : {}),
    ...(file.flag(el, 'isStatic') ? { isStatic: true } : {}), ...(file.flag(el, 'isReadOnly') ? { isReadOnly: true } : {}),
    ...(file.flag(el, 'isDerived') ? { isDerived: true } : {}),
  };
  model.attributes[attribute.id] = attribute;
  return attribute.id;
}

function readOperation(reading: Reading, el: Element, inInterface: boolean): string {
  const { file, model } = reading;
  const refs: Record<string, string> = {};
  const read = (parameter: Element) => {
    const type = typeOf(reading, file.take(parameter));
    Object.assign(refs, type.refs);
    return { type: type.text, isArray: isMany(file.multiplicity(parameter)) };
  };
  const all = file.children(el, 'ownedParameter');
  const returned = all.find((p) => p.getAttribute('direction') === 'return');
  const result = returned && read(returned);
  const parameters = all.filter((p) => p !== returned).map((p): IRParameter => {
    const direction = p.getAttribute('direction');
    const defaultValue = file.text(file.children(p, 'defaultValue')[0]);
    return {
      name: p.getAttribute('name') ?? '', ...read(p),
      ...(direction === 'out' || direction === 'inout' ? { direction } : {}), ...(defaultValue ? { defaultValue } : {}),
    };
  });
  const exceptions = file.refs(el, 'raisedException').flatMap((id) => file.get(id)?.getAttribute('name') ?? []);
  const operation: IROperation = {
    ...named(reading, el), kind: 'OPERATION', parameters, returnType: result?.type || 'void', visibility: visibility(el),
    ...(result?.isArray ? { isReturnArray: true } : {}), ...(file.flag(el, 'isStatic') ? { isStatic: true } : {}),
    // Every operation of an interface is abstract: saying it adds nothing.
    ...(file.flag(el, 'isAbstract') && !inInterface ? { isAbstract: true } : {}), ...(file.flag(el, 'isQuery') ? { isQuery: true } : {}),
    ...(exceptions.length > 0 ? { exceptions } : {}), ...(Object.keys(refs).length > 0 ? { typeRefs: refs } : {}),
  };
  model.operations[operation.id] = operation;
  return operation.id;
}

/** `<K, V>`, from the parameters of its template. */
function generics({ file }: Reading, el: Element): string | undefined {
  const names = file.children(el, 'ownedTemplateSignature').flatMap((s) => file.children(s, 'ownedParameter')).map((p) => {
    const type = file.take(file.children(p, 'ownedParameteredElement', 'ownedDefault')[0]);
    return type?.getAttribute('name') ?? p.getAttribute('name');
  }).filter(Boolean);
  return names.length > 0 ? `<${names.join(', ')}>` : file.oldNote(el, 'genericTypes');
}

export const CLASSIFIERS = new Set(['Class', 'Interface', 'Enumeration', 'DataType', 'Signal']);

/** Its members are read later: their types can be further on in the file. */
export function readClassifier(reading: Reading, el: Element, packageName: string): void {
  const { file, model } = reading;
  const type = file.typeOf(el);
  const has = (tag: string) => file.children(el, tag).length > 0;
  // A signal is part of the event that carries it, unless it says something itself.
  if (type === 'Signal' && !has('ownedAttribute')) return;
  const base = { ...named(reading, el), ...(packageName ? { packageName } : {}) };
  const { id } = base;
  if (type === 'Enumeration') {
    model.enums[id] = {
      ...base, kind: 'ENUM', visibility: visibility(el),
      // Enterprise Architect writes them as attributes.
      literals: file.children(el, 'ownedLiteral', 'ownedAttribute').map((l) => {
        const value = file.text(file.children(file.take(l), 'specification')[0]);
        return { name: l.getAttribute('name') ?? '', ...(value ? { value } : {}) };
      }),
    };
    return;
  }
  if (type === 'DataType' && !has('ownedAttribute') && !has('ownedOperation')) {
    model.dataTypes[id] = { ...base, kind: 'DATATYPE' };
    return;
  }
  const parameters = generics(reading, el);
  const common = { ...base, visibility: visibility(el), attributeIds: [], operationIds: [], ...(parameters ? { generics: parameters } : {}) };
  if (type === 'Interface') { model.interfaces[id] = { ...common, kind: 'INTERFACE' }; return; }
  model.classes[id] = {
    ...common, kind: 'CLASS', ...(file.flag(el, 'isAbstract') ? { isAbstract: true } : {}),
    ...(file.flag(el, 'isActive') ? { isActive: true } : {}),
    ...(file.flag(el, 'isFinalSpecialization') || file.flag(el, 'isLeaf') ? { isFinal: true } : {}),
    // There is no data type or signal with members here: it is a class that says so.
    ...(type === 'Class' ? {} : { stereotypes: [type === 'Signal' ? 'signal' : 'dataType', ...(base.stereotypes ?? [])] }),
  };
}

/** Call it when every classifier of the file is in the model. */
export function readMembers(reading: Reading): void {
  const { file, model } = reading;
  for (const owner of [...Object.values(model.classes), ...Object.values(model.interfaces)]) {
    const el = file.get(owner.id)!;
    // The end of an association is not one more attribute, and a port is something else.
    owner.attributeIds = file.children(el, 'ownedAttribute')
      .filter((a) => file.refs(a, 'association').length === 0 && file.typeOf(a) !== 'Port').map((a) => readAttribute(reading, a));
    owner.operationIds = file.children(el, 'ownedOperation').map((o) => readOperation(reading, o, owner.kind === 'INTERFACE'));
  }
}
