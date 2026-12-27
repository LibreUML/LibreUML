/**
 * A component diagram as XMI (UML 2.5 §11.6): the components drawn with their
 * parts, the interfaces their lines reach, and what each provides, requires and
 * depends on.
 */
import type { DiagramView, IRRelation, SemanticModel } from '../core/domain/vfs/vfs.types';
import { deploymentSubtree } from '../store/deploymentModelOps';
import { referencedElements } from './xmi/referencedElements';
import { lineXmi } from './xmi/classifiers';
import { notesXmi, packaged, uml, xmiDocument, type XmiElement } from './xmi/tree';

const LINE_KINDS = new Set(['REALIZATION', 'USAGE', 'DEPENDENCY']);

export function buildComponentDiagramXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): string {
  const drawn = (diagramView?.nodes ?? []).map((vn) => vn.elementId).filter(Boolean);
  const components = new Set(
    drawn.filter((id) => model.components?.[id]).flatMap((id) => [...deploymentSubtree(model, id)]),
  );
  const lines = Object.values(model.relations ?? {}).filter(
    (r) => LINE_KINDS.has(r.kind) && components.has(r.sourceId) &&
      (components.has(r.targetId) || !!model.interfaces[r.targetId]),
  );
  const interfaces = referencedElements(model, [
    ...drawn.filter((id) => model.interfaces[id]),
    ...lines.map((r) => r.targetId).filter((id) => model.interfaces[id]),
  ]);

  // A realization of an interface belongs to the component that provides it.
  const provides = (r: IRRelation) => r.kind === 'REALIZATION' && !!model.interfaces[r.targetId];

  const componentXmi = (id: string): XmiElement => packaged('Component', id, { name: model.components![id].name }, [
    ...lines.filter((r) => r.sourceId === id && provides(r)).map((r) => uml('interfaceRealization', 'InterfaceRealization', r.id,
      { name: r.name, client: [id], supplier: [r.targetId], contract: [r.targetId] })),
    ...[...components].filter((child) => model.components![child].parentComponentId === id).map(componentXmi),
  ]);
  // A part whose whole is not in the file stands at the top.
  const atTop = [...components].filter((id) => {
    const parent = model.components![id].parentComponentId;
    return !parent || !components.has(parent);
  });
  return xmiDocument('COMPONENT_DIAGRAM', model.id, diagramName, [
    ...interfaces.types, ...interfaces.elements,
    ...atTop.map(componentXmi),
    ...lines.filter((r) => !provides(r)).map(lineXmi),
    ...notesXmi(diagramView),
  ]);
}
