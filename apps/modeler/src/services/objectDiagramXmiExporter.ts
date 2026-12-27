/**
 * An object diagram as XMI (UML 2.5 §9.8): each object is an instance
 * specification with a slot per value, and each link one of the association
 * that allows it. The classes they are instances of travel in the same file.
 */
import type { DiagramView, IRObjectInstance, IRRelation, SemanticModel } from '../core/domain/vfs/vfs.types';
import { lineageOf, slotAttributes } from '../store/objectModelOps';
import { associationEnd, classifierOf, classifierXmi, isInner, lineXmi, Types } from './xmi/classifiers';
import { notesXmi, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

const ASSOCIATIONS = new Set(['ASSOCIATION', 'AGGREGATION', 'COMPOSITION']);

interface Link {
  link: IRRelation;
  /** The association it is a link of, with the object at each of its ends. */
  of?: { association: IRRelation; atSource: string; atTarget: string };
}

function associationFor(model: SemanticModel, link: IRRelation): Link['of'] {
  const is = (objectId: string, classId: string) => {
    const classifierId = model.objectInstances![objectId].classifierId;
    return !!classifierId && lineageOf(model, classifierId).includes(classId);
  };
  for (const association of Object.values(model.relations)) {
    if (!ASSOCIATIONS.has(association.kind)) continue;
    const { sourceId: a, targetId: b } = association;
    if (is(link.sourceId, a) && is(link.targetId, b)) return { association, atSource: link.sourceId, atTarget: link.targetId };
    if (is(link.targetId, a) && is(link.sourceId, b)) return { association, atSource: link.targetId, atTarget: link.sourceId };
  }
  return undefined;
}

function objectXmi(model: SemanticModel, object: IRObjectInstance): XmiElement {
  return packaged('InstanceSpecification', object.id, { name: object.name, classifier: [object.classifierId] },
    slotAttributes(model, object.classifierId).filter((a) => object.slots[a.id]).map((a) => {
      const slot = `${object.id}_${a.id}`;
      return uml('slot', 'Slot', slot, { definingFeature: [a.id] },
        [uml('value', 'LiteralString', `${slot}_value`, { value: object.slots[a.id] })]);
    }));
}

/** A slot needs an end to fill, so a link no association allows is only a dependency between the objects. */
function linkXmi({ link, of }: Link): XmiElement {
  if (!of) return packaged('Dependency', link.id, { name: link.name, client: [link.sourceId], supplier: [link.targetId] });
  return packaged('InstanceSpecification', link.id, { name: link.name, classifier: [of.association.id] },
    ([['Source', of.atSource], ['Target', of.atTarget]] as const).map(([side, objectId]) =>
      uml('slot', 'Slot', `${link.id}_${side}`, { definingFeature: [associationEnd(of.association.id, side)] },
        [uml('value', 'InstanceValue', `${link.id}_${side}_value`, { instance: [objectId] })])));
}

export function buildObjectDiagramXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): string {
  const objects = (diagramView?.nodes ?? []).flatMap((vn) => model.objectInstances?.[vn.elementId] ?? []);
  const shown = new Set(objects.map((o) => o.id));
  const links: Link[] = Object.values(model.relations ?? {})
    .filter((r) => r.kind === 'ASSOCIATION' && shown.has(r.sourceId) && shown.has(r.targetId))
    .map((link) => ({ link, of: associationFor(model, link) }));

  const classes = new Set(objects.flatMap((o) => (o.classifierId ? lineageOf(model, o.classifierId) : [])));
  const used = new Set(links.flatMap((l) => (l.of ? [l.of.association.id] : [])));
  const classifiers = [...classes].flatMap((id) => classifierOf(model, id) ?? []);
  const types = new Types(model, classes);
  const relations = Object.values(model.relations).filter((r) => classes.has(r.sourceId) && classes.has(r.targetId)
    && (!ASSOCIATIONS.has(r.kind) || used.has(r.id)));
  const content = [
    ...classifiers.map((c) => classifierXmi(model, c, types, relations.filter((r) => r.sourceId === c.id && isInner(model, r)))),
    ...relations.filter((r) => !isInner(model, r)).map(lineXmi),
    ...objects.map((o) => objectXmi(model, o)),
    ...links.map(linkXmi),
  ];
  return xmiDocument('OBJECT_DIAGRAM', model.id, diagramName, [...types.elements(), ...content, ...notesXmi(diagramView)]);
}
