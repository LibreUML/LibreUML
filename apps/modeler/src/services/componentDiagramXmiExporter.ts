/**
 * A component diagram as XMI (UML 2.5 §11.6): the components drawn with their
 * parts, the interfaces their lines reach, and what each provides, requires and
 * depends on.
 */
import type { DiagramView, IRRelation, SemanticModel } from '../core/domain/vfs/vfs.types';
import { deploymentSubtree } from '../store/deploymentModelOps';
import { referencedElements } from './xmi/referencedElements';
import { esc, xmiId, xmiHeader, xmiFooter, downloadXml } from './xmi/xmiHelpers';

const LINE_KINDS = new Set(['REALIZATION', 'USAGE', 'DEPENDENCY']);

function ends(relation: IRRelation): string {
  const name = relation.name ? ` name="${esc(relation.name)}"` : '';
  return `xmi:id="${xmiId(relation.id)}"${name} client="${xmiId(relation.sourceId)}" supplier="${xmiId(relation.targetId)}"`;
}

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

  const componentXml = (id: string, indent: string): string[] => {
    const component = model.components![id];
    const inside = [
      ...lines.filter((r) => r.sourceId === id && provides(r)).map((r) =>
        `${indent}  <interfaceRealization xmi:type="uml:InterfaceRealization" ${ends(r)} contract="${xmiId(r.targetId)}"/>`),
      ...[...components]
        .filter((child) => model.components![child].parentComponentId === id)
        .flatMap((child) => componentXml(child, `${indent}  `)),
    ];
    const open = `${indent}<packagedElement xmi:type="uml:Component" xmi:id="${xmiId(id)}" name="${esc(component.name)}"`;
    return inside.length === 0 ? [`${open}/>`] : [`${open}>`, ...inside, `${indent}</packagedElement>`];
  };

  const xml = xmiHeader(model.id, diagramName);
  xml.push(...interfaces.primitives, ...interfaces.elements);
  // A part whose whole is not in the file stands at the top.
  for (const id of components) {
    const parent = model.components![id].parentComponentId;
    if (!parent || !components.has(parent)) xml.push(...componentXml(id, '  '));
  }
  for (const r of lines.filter((line) => !provides(line))) {
    const type = r.kind === 'USAGE' ? 'Usage' : 'Dependency';
    xml.push(`  <packagedElement xmi:type="uml:${type}" ${ends(r)}/>`);
  }
  xml.push(...xmiFooter());
  return xml.join('\n');
}

export function downloadComponentDiagramXmi(
  model: SemanticModel,
  diagramView: DiagramView | null,
  diagramName: string,
): void {
  downloadXml(buildComponentDiagramXmi(model, diagramView, diagramName), diagramName);
}
