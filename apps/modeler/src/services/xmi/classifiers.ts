/** Classes, interfaces and enumerations in XMI, with their members, types and lines. */
import type {
  IRAttribute, IRAssociationEnd, IRClass, IREnum, IRInterface, IROperation, IRRelation, SemanticModel,
} from '../../core/domain/vfs/vfs.types';
import { readGenerics, realStereotypes } from '../../util/classifierGenerics';
import { comment, opaque, packaged, uml, xmiId, type XmiElement } from './tree';

export type Classifier = IRClass | IRInterface | IREnum;

export const classifierOf = (model: SemanticModel, id: string | undefined): Classifier | undefined =>
  (id ? model.classes[id] ?? model.interfaces[id] ?? model.enums[id] : undefined);

/**
 * The types of one document. A type that names a classifier written in it
 * points there; any other is declared by its name, so that it is not lost.
 */
export class Types {
  private readonly declared = new Map<string, string>();
  private readonly model: SemanticModel;
  private readonly inFile: Set<string>;

  constructor(model: SemanticModel, inFile: Iterable<string>) {
    this.model = model;
    this.inFile = new Set(inFile);
  }

  has(id: string): boolean {
    return this.inFile.has(id);
  }

  /** The id of a type as written on a member, `Order[]` meaning many of `Order`. */
  idOf(text: string | undefined, refs?: Record<string, string>): string | undefined {
    const name = (text ?? '').replace(/(\[\])+$/, '').trim();
    if (!name || name === 'void') return undefined;
    const meant = refs?.[name];
    if (meant && this.inFile.has(meant)) return meant;
    if (!meant) {
      const namesake = [...this.inFile].find((id) => classifierOf(this.model, id)?.name === name);
      if (namesake) return namesake;
    }
    let id = this.declared.get(name);
    if (!id) {
      const taken = new Set(this.declared.values());
      const base = `PT_${xmiId(name)}`;
      id = base;
      for (let n = 2; taken.has(id); n += 1) id = `${base}_${n}`;
      this.declared.set(name, id);
    }
    return id;
  }

  /** The declarations of what was asked for: build the rest of the document first. */
  elements(): XmiElement[] {
    return [...this.declared].map(([name, id]) => packaged('PrimitiveType', id, { name }));
  }
}

/** `1..*`, `*` or `3`, as the two values UML keeps; anything else says nothing. */
export function bounds(id: string, multiplicity: string | undefined): XmiElement[] {
  const text = multiplicity?.trim();
  const [low, high = low] = text === '*' ? ['0', '*'] : (text ?? '').split('..').map((s) => s.trim());
  if (!/^\d+$/.test(low) || !/^(\d+|\*)$/.test(high)) return [];
  return [
    uml('lowerValue', 'LiteralInteger', `${id}_lower`, { value: low }),
    uml('upperValue', 'LiteralUnlimitedNatural', `${id}_upper`, { value: high }),
  ];
}

const isMany = (type: string | undefined) => !!type?.trim().endsWith('[]');
const documented = (element: { id: string; documentation?: string }) =>
  element.documentation?.trim() ? comment(`${element.id}_doc`, element.documentation.trim(), [element.id]) : undefined;

/** Stereotypes as keywords, the way Eclipse UML2 keeps those of no profile. */
function keywords(element: { id: string; stereotypes?: string[] }): XmiElement | undefined {
  const words = realStereotypes(element);
  if (words.length === 0) return undefined;
  const id = xmiId(element.id);
  return {
    tag: 'eAnnotations',
    attributes: [['xmi:id', `${id}_keywords`], ['source', 'http://www.eclipse.org/uml2/2.0.0/UML']],
    children: words.map((key, i) => ({ tag: 'details', attributes: [['xmi:id', `${id}_keyword${i}`], ['key', key]], children: [] })),
  };
}

const visibility = (element: { visibility?: string }) => element.visibility ?? 'public';

function attributeXmi(attribute: IRAttribute, types: Types): XmiElement {
  const { id, name } = attribute;
  return uml('ownedAttribute', 'Property', id, {
    name, visibility: visibility(attribute), type: [types.idOf(attribute.type, attribute.typeRefs)],
    isStatic: attribute.isStatic, isReadOnly: attribute.isReadOnly, isDerived: attribute.isDerived,
  }, [
    keywords(attribute), documented(attribute),
    ...bounds(id, attribute.multiplicity || (isMany(attribute.type) ? '*' : undefined)),
    !!attribute.defaultValue && opaque('defaultValue', `${id}_default`, attribute.defaultValue),
  ]);
}

function operationXmi(operation: IROperation, inInterface: boolean, types: Types): XmiElement {
  const { id, name, typeRefs } = operation;
  const inputs = operation.parameters.filter((p) => p.direction !== 'return');
  const returned = operation.returnType ?? operation.parameters.find((p) => p.direction === 'return')?.type;
  const returnType = types.idOf(returned, typeRefs);
  return uml('ownedOperation', 'Operation', id, {
    name, visibility: visibility(operation), isStatic: operation.isStatic, isQuery: operation.isQuery,
    isAbstract: operation.isAbstract || (inInterface && !operation.isStatic),
    raisedException: (operation.exceptions ?? []).map((e) => types.idOf(e, typeRefs)),
  }, [
    keywords(operation), documented(operation),
    ...inputs.map((p, i) => uml('ownedParameter', 'Parameter', `${id}_in${i}`, {
      name: p.name, direction: p.direction ?? 'in', type: [types.idOf(p.type, typeRefs)],
    }, [
      ...bounds(`${id}_in${i}`, p.isArray || isMany(p.type) ? '*' : undefined),
      !!p.defaultValue && opaque('defaultValue', `${id}_in${i}_default`, p.defaultValue),
    ])),
    !!returnType && uml('ownedParameter', 'Parameter', `${id}_return`, { direction: 'return', type: [returnType] },
      bounds(`${id}_return`, operation.isReturnArray || isMany(returned) ? '*' : undefined)),
  ]);
}

/** `<K, V extends Comparable<V>>` as its parameters. */
export function templateParameters(generics: string | undefined): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const char of (generics ?? '').trim().replace(/^<([\s\S]*)>$/, '$1')) {
    if (char === ',' && depth === 0) { parts.push(part); part = ''; continue; }
    depth += char === '<' ? 1 : char === '>' ? -1 : 0;
    part += char;
  }
  return [...parts, part].map((p) => p.trim()).filter(Boolean);
}

function template(element: Classifier): XmiElement | undefined {
  const names = element.kind === 'ENUM' ? [] : templateParameters(readGenerics(element));
  if (names.length === 0) return undefined;
  const ids = names.map((_, i) => `${element.id}_template${i}`);
  return uml('ownedTemplateSignature', 'RedefinableTemplateSignature', `${element.id}_template`, { name: 'signature', parameter: ids },
    names.map((name, i) => uml('ownedParameter', 'ClassifierTemplateParameter', ids[i], { parameteredElement: [`${ids[i]}_type`] },
      [uml('ownedParameteredElement', 'Class', `${ids[i]}_type`, { name })])));
}

/** One classifier; `lines` are the relations that UML keeps inside it. */
export function classifierXmi(model: SemanticModel, element: Classifier, types: Types, lines: IRRelation[] = []): XmiElement {
  const common = [keywords(element), documented(element), template(element)];
  if (element.kind === 'ENUM') {
    return packaged('Enumeration', element.id, { name: element.name }, [
      ...common,
      ...element.literals.map((literal, i) => {
        const id = `${element.id}_lit_${i}`;
        return uml('ownedLiteral', 'EnumerationLiteral', id, { name: literal.name },
          [!!literal.value && opaque('specification', `${id}_value`, literal.value)]);
      }),
    ]);
  }
  const isInterface = element.kind === 'INTERFACE';
  return packaged(isInterface ? 'Interface' : 'Class', element.id, {
    name: element.name, visibility: element.visibility === 'public' ? undefined : element.visibility,
    isAbstract: element.isAbstract,
    isActive: !isInterface && element.isActive, isFinalSpecialization: !isInterface && element.isFinal,
  }, [
    ...common,
    ...lines.map((r) => (r.kind === 'GENERALIZATION'
      ? uml('generalization', 'Generalization', r.id, { general: [r.targetId] })
      : uml('interfaceRealization', 'InterfaceRealization', r.id, {
        name: r.name, client: [r.sourceId], supplier: [r.targetId], contract: [r.targetId],
      }))),
    ...(element.attributeIds ?? []).flatMap((id) => (model.attributes[id] ? attributeXmi(model.attributes[id], types) : [])),
    ...element.operationIds.flatMap((id) => (model.operations[id] ? operationXmi(model.operations[id], isInterface, types) : [])),
  ]);
}

/** Whether UML keeps this line inside its source instead of beside it. */
export const isInner = (model: SemanticModel, r: IRRelation): boolean =>
  r.kind === 'GENERALIZATION' || (r.kind === 'REALIZATION' && !!model.interfaces[r.targetId] && !model.interfaces[r.sourceId]);

const AGGREGATION: Partial<Record<IRRelation['kind'], string>> = { AGGREGATION: 'shared', COMPOSITION: 'composite' };

/** The two ends of an association are named after it, so that links can fill them. */
export const associationEnd = (relationId: string, side: 'Source' | 'Target') => `${relationId}_end${side}`;

/**
 * An association. The diamond is drawn at the target, the whole; UML says it on
 * the end that is the part, the source.
 */
export function associationXmi(r: IRRelation, type = 'Association'): XmiElement {
  const end = (side: 'Source' | 'Target', elementId: string, given: IRAssociationEnd | undefined) => {
    const id = associationEnd(r.id, side);
    return uml('ownedEnd', 'Property', id, {
      name: given?.role, type: [elementId], association: [r.id],
      aggregation: side === 'Source' ? AGGREGATION[r.kind] ?? given?.aggregation : undefined,
    }, bounds(id, given?.multiplicity));
  };
  const ids = [associationEnd(r.id, 'Source'), associationEnd(r.id, 'Target')];
  return packaged(type, r.id, {
    name: r.name, memberEnd: ids,
    navigableOwnedEnd: [r.sourceEnd?.isNavigable && ids[0], r.targetEnd?.isNavigable && ids[1]].map((id) => id || undefined),
  }, [end('Source', r.sourceId, r.sourceEnd), end('Target', r.targetId, r.targetEnd)]);
}

const DEPENDENCIES: Partial<Record<IRRelation['kind'], string>> = {
  DEPENDENCY: 'Dependency', USAGE: 'Usage', REALIZATION: 'Realization',
};

/** A line UML keeps beside what it joins, if it is one that XMI can say. */
export function lineXmi(r: IRRelation): XmiElement | undefined {
  if (r.kind === 'ASSOCIATION' || r.kind in AGGREGATION) return associationXmi(r);
  const type = DEPENDENCIES[r.kind];
  return type ? packaged(type, r.id, { name: r.name, client: [r.sourceId], supplier: [r.targetId] }) : undefined;
}
