/**
 * Domain model to XMI 2.1 / UML 2.5: each concept is a class, joined by
 * associations. The classes that implement the concepts
 * travel in a package of their own, each traced to its concept.
 */
import type { DiagramView, SemanticModel } from '../core/domain/vfs/vfs.types';
import { bounds, isInner, lineXmi, Types } from './xmi/classifiers';
import { referencedElements, traceXmi } from './xmi/referencedElements';
import { notesXmi, packaged, uml, xmiDocument } from './xmi/tree';

export function buildDomainModelXmi(model: SemanticModel, diagramView: DiagramView | null, diagramName: string): string {
  const drawn = new Set((diagramView?.nodes ?? []).map((vn) => vn.elementId));
  const entities = Object.values(model.domainEntities ?? {}).filter((e) => drawn.has(e.id));
  const lines = new Set((diagramView?.edges ?? []).map((ve) => ve.relationId));
  const relations = Object.values(model.relations).filter((r) => lines.has(r.id) && drawn.has(r.sourceId) && drawn.has(r.targetId));

  // The classes that implement the concepts share their names, so they sit in a
  // package of their own.
  const linked = entities.filter((e) => e.classId && model.classes[e.classId]);
  const classes = referencedElements(model, linked.map((e) => e.classId));
  const types = new Types(model, entities.map((e) => e.id));
  const concepts = entities.map((entity) => packaged('Class', entity.id, { name: entity.name }, [
    ...relations.filter((r) => r.sourceId === entity.id && r.kind === 'GENERALIZATION')
      .map((r) => uml('generalization', 'Generalization', r.id, { general: [r.targetId] })),
    ...entity.attributeIds.flatMap((id) => model.domainAttributes?.[id] ?? [])
      .map((a) => uml('ownedAttribute', 'Property', a.id, { name: a.name, type: [types.idOf(a.type, a.typeRefs)] },
        bounds(a.id, a.type?.endsWith('[]') ? '*' : undefined))),
  ]));
  return xmiDocument('DOMAIN_MODEL_DIAGRAM', model.id, diagramName, [
    ...classes.types,
    ...types.elements(),
    ...concepts,
    ...relations.filter((r) => !isInner(model, r)).map(lineXmi),
    linked.length > 0 && packaged('Package', `design_${model.id}`, { name: 'design' }, classes.elements),
    ...linked.map((e) => traceXmi(e.classId!, e.id)),
    ...notesXmi(diagramView),
  ]);
}
