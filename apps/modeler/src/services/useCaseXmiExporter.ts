/**
 * Use case diagram to XMI 2.1 / UML 2.5 (§18): actors and use cases with their
 * generalizations, includes and extends inside, and the associations beside
 * them. The system boundary is the subject of the use cases drawn in it, and a
 * module is a package around what it holds.
 */
import type { DiagramView, IRRelation, SemanticModel, ViewNode } from '../core/domain/vfs/vfs.types';
import { lineXmi } from './xmi/classifiers';
import { referencedElements, traceXmi } from './xmi/referencedElements';
import { notesXmi, opaque, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

/** What each boundary and module holds, and what holds each element, as drawn. */
function containers(view: DiagramView | null) {
  const nodes = view?.nodes ?? [];
  const byId = new Map(nodes.map((vn) => [vn.id, vn]));
  const above = (vn: ViewNode): string[] => {
    const chain: string[] = [];
    let at = vn.parentPackageId ? byId.get(vn.parentPackageId) : undefined;
    while (at && !chain.includes(at.elementId)) {
      chain.push(at.elementId);
      at = at.parentPackageId ? byId.get(at.parentPackageId) : undefined;
    }
    return chain;
  };
  return new Map(nodes.map((vn) => [vn.elementId, above(vn)]));
}

export function buildUseCaseDiagramXmi(model: SemanticModel, diagramView: DiagramView | null, diagramName: string): string {
  const drawn = diagramView ? new Set(diagramView.nodes.map((vn) => vn.elementId)) : null;
  const shown = <T extends { id: string }>(all: Record<string, T> | undefined) =>
    Object.values(all ?? {}).filter((element) => !drawn || drawn.has(element.id));
  const actors = shown(model.actors);
  const useCases = shown(model.useCases);
  const boundaries = shown(model.systemBoundaries);
  const modules = shown(model.ucModules);
  const holders = containers(diagramView);

  const ends = new Set([...actors, ...useCases].map((e) => e.id));
  const relations = Object.values(model.relations).filter((r) => ends.has(r.sourceId) && ends.has(r.targetId));
  const from = (id: string, kind: IRRelation['kind']) => relations.filter((r) => r.kind === kind && r.sourceId === id);
  const generalizations = (id: string) =>
    from(id, 'GENERALIZATION').map((r) => uml('generalization', 'Generalization', r.id, { general: [r.targetId] }));

  /** The extension points of a case: those it lists, and one for every extend that names another, or none. */
  const points = new Map(useCases.map((uc) => [uc.id, [...(uc.extensionPoints ?? [])]]));
  const extends_ = relations.filter((r) => r.kind === 'EXTEND' && points.has(r.targetId));
  for (const r of extends_) {
    const own = points.get(r.targetId)!;
    const name = r.extensionPoint ?? '';
    if (!own.includes(name)) own.push(name);
  }
  const pointId = (r: IRRelation) => `${r.targetId}_ep${points.get(r.targetId)!.indexOf(r.extensionPoint ?? '')}`;

  const subjectsOf = (id: string) => (holders.get(id) ?? []).filter((h) => boundaries.some((b) => b.id === h));
  const elements: [string, XmiElement][] = [
    ...actors.map((actor): [string, XmiElement] => [actor.id,
      packaged('Actor', actor.id, { name: actor.name, isAbstract: actor.isAbstract }, generalizations(actor.id))]),
    ...useCases.map((uc): [string, XmiElement] => [uc.id,
      packaged('UseCase', uc.id, { name: uc.name, isAbstract: uc.isAbstract, subject: subjectsOf(uc.id) }, [
        ...generalizations(uc.id),
        ...points.get(uc.id)!.map((name, i) => uml('extensionPoint', 'ExtensionPoint', `${uc.id}_ep${i}`, { name })),
        ...from(uc.id, 'INCLUDE').map((r) => uml('include', 'Include', r.id, { addition: [r.targetId] })),
        ...extends_.filter((r) => r.sourceId === uc.id).map((r) => uml('extend', 'Extend', r.id,
          { extendedCase: [r.targetId], extensionLocation: [pointId(r)] },
          [!!r.condition && uml('condition', 'Constraint', `${r.id}_cond`, {}, [opaque('specification', `${r.id}_spec`, r.condition)])])),
      ])]),
    ...boundaries.map((b): [string, XmiElement] => [b.id, packaged('Component', b.id, {
      name: b.name, useCase: useCases.filter((uc) => subjectsOf(uc.id).includes(b.id)).map((uc) => uc.id),
    })]),
  ];

  const moduleOf = (id: string) => (holders.get(id) ?? []).find((h) => modules.some((m) => m.id === h));
  const inModule = (id: string | undefined): XmiElement[] => [
    ...elements.filter(([element]) => moduleOf(element) === id).map(([, xmi]) => xmi),
    ...modules.filter((m) => moduleOf(m.id) === id).map((m) => packaged('Package', m.id, { name: m.name }, inModule(m.id))),
  ];

  // The classes behind the actors, and the links to them.
  const linked = actors.filter((a) => a.classId && model.classes[a.classId]);
  const classes = referencedElements(model, linked.map((a) => a.classId));
  return xmiDocument('USE_CASE_DIAGRAM', model.id, diagramName, [
    ...classes.types,
    ...inModule(undefined),
    ...relations.filter((r) => r.kind === 'ASSOCIATION' || r.kind === 'DEPENDENCY').map(lineXmi),
    ...classes.elements,
    ...linked.map((a) => traceXmi(a.classId!, a.id)),
    ...notesXmi(diagramView),
  ]);
}
