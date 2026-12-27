/**
 * An object diagram as XMI (UML 2.5 §9.8): each object is an instance
 * specification with a slot per value, and each link one of the association
 * that allows it. The classes they are instances of travel in the same file.
 */
import type { DiagramView, IRObjectInstance, IRRelation, SemanticModel } from '../core/domain/vfs/vfs.types';
import { lineageOf, slotAttributes } from '../store/objectModelOps';
import { semanticModelToDomainEdges, semanticModelToDomainNodes } from './vfsExport.service';
import { XmiConverterService } from './xmiConverter.service';
import { downloadXml, esc } from './xmi/xmiHelpers';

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

function objectXml(model: SemanticModel, object: IRObjectInstance): string[] {
  const id = esc(object.id);
  const classifier = object.classifierId ? ` classifier="${esc(object.classifierId)}"` : '';
  const open = `    <packagedElement xmi:type="uml:InstanceSpecification" xmi:id="${id}" name="${esc(object.name)}"${classifier}`;
  const slots = slotAttributes(model, object.classifierId)
    .filter((a) => object.slots[a.id])
    .flatMap((a) => {
      const slot = `${id}_${esc(a.id)}`;
      return [
        `      <slot xmi:type="uml:Slot" xmi:id="${slot}" definingFeature="${esc(a.id)}">`,
        `        <value xmi:type="uml:LiteralString" xmi:id="${slot}_value" value="${esc(object.slots[a.id])}"/>`,
        `      </slot>`,
      ];
    });
  return slots.length === 0 ? [`${open}/>`] : [`${open}>`, ...slots, `    </packagedElement>`];
}

function linkXml(model: SemanticModel, { link, of }: Link): string[] {
  const id = esc(link.id);
  if (!of) {
    // A slot needs an end to fill, so a link with no association cannot be written.
    const names = [link.sourceId, link.targetId].map((o) => esc(model.objectInstances![o].name).replace(/-+/g, '-'));
    return [`    <!-- Link ${names.join(' / ')} left out: no association of their classes allows it. -->`];
  }
  const end = (side: 'Source' | 'Target', objectId: string) => [
    `      <slot xmi:type="uml:Slot" xmi:id="${id}_${side}" definingFeature="${esc(of.association.id)}_end${side}">`,
    `        <value xmi:type="uml:InstanceValue" xmi:id="${id}_${side}_value" instance="${esc(objectId)}"/>`,
    `      </slot>`,
  ];
  return [
    `    <packagedElement xmi:type="uml:InstanceSpecification" xmi:id="${id}" classifier="${esc(of.association.id)}">`,
    ...end('Source', of.atSource),
    ...end('Target', of.atTarget),
    `    </packagedElement>`,
  ];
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
  const { nodes } = semanticModelToDomainNodes(model, classes);
  const edges = semanticModelToDomainEdges(model, classes)
    .filter((e) => !['ASSOCIATION', 'AGGREGATION', 'COMPOSITION'].includes(e.type) || used.has(e.id));

  const instances = [
    ...objects.flatMap((o) => objectXml(model, o)),
    ...links.flatMap((l) => linkXml(model, l)),
  ];
  return XmiConverterService.exportToXmi(model.id, diagramName, nodes, edges)
    .replace('  </uml:Model>', () => [...instances, '  </uml:Model>'].join('\n'));
}

export function downloadObjectDiagramXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): void {
  downloadXml(buildObjectDiagramXmi(model, diagramView, diagramName), diagramName);
}
