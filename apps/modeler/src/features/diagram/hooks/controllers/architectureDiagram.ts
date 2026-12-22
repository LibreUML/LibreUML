/**
 * The editor side of an architecture diagram: turning the repository into what
 * the canvas draws, and keeping the stored positions in step with it.
 *
 * The rules (what a level shows, how relations are lifted, where new things
 * go) are in core/architecture and pure. This file only adapts them to the
 * DiagramView, ViewNode and ViewEdge types the canvas already uses.
 */
import { project, planViewSync } from '../../../../core/architecture';
import type { Projection } from '../../../../core/architecture';
import type { DiagramView, SemanticModel, ViewEdge, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { ArchElementViewModel } from '../../../../adapters/view-models/node.view-model';
import type { NodeBuilderContext } from './sharedNodeBuilders';
import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';

export const DEFAULT_ARCH_VIEWPOINT = 'C4';
export const DEFAULT_ARCH_LEVEL = 'CONTEXT';

/** What this diagram shows, from the model and the viewpoint/level/scope it was created with. */
export function projectArchitectureView(view: DiagramView, model: SemanticModel): Projection | null {
  const result = project(
    { elements: model.archElements ?? {}, relations: model.archRelations ?? {} },
    view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    view.archLevel ?? DEFAULT_ARCH_LEVEL,
    view.archScopeId ?? null,
  );
  return result.ok ? result.projection : null;
}

/**
 * Brings the stored nodes and edges in line with the projection. Returns the
 * new view, or `null` when nothing needs to change (so callers can skip a write
 * and never loop).
 */
export function reconcileArchitectureView(
  view: DiagramView,
  model: SemanticModel,
  newId: () => string = () => crypto.randomUUID(),
): DiagramView | null {
  const projection = projectArchitectureView(view, model);
  if (!projection) return null;

  const plan = planViewSync(
    projection,
    view.nodes.map((n) => ({ elementId: n.elementId, x: n.x, y: n.y })),
    view.edges.map((e) => e.relationId),
  );
  if (!plan.add.length && !plan.removeElementIds.length && !plan.addEdgeKeys.length && !plan.removeEdgeKeys.length) {
    return null;
  }

  const gone = new Set(plan.removeElementIds);
  const goneEdges = new Set(plan.removeEdgeKeys);
  const nodes: ViewNode[] = [
    ...view.nodes.filter((n) => !gone.has(n.elementId)),
    ...plan.add.map((a): ViewNode => ({ id: newId(), elementId: a.elementId, x: a.x, y: a.y })),
  ];
  const edges: ViewEdge[] = [
    ...view.edges.filter((e) => !goneEdges.has(e.relationId)),
    ...plan.addEdgeKeys.map((key): ViewEdge => ({ id: newId(), relationId: key, waypoints: [] })),
  ];
  return { ...view, nodes, edges };
}

/** Canvas nodes of an architecture diagram: one per placed element the repository still has. */
export function buildArchitectureDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId } = ctx;
  const ops = () => (isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState());

  return diagramView.nodes.flatMap((vn) => {
    const element = model.archElements?.[vn.elementId];
    if (!element) return []; // reconciled away; nothing to draw
    const vm: ArchElementViewModel = {
      __brand: 'archElement',
      id: vn.id,
      domainId: vn.elementId,
      elementType: element.type,
      name: element.name,
      description: element.description,
      technology: element.technology,
      external: !!element.external,
      colorOverride: vn.color,
      borderWidthOverride: vn.borderWidth,
      borderStyleOverride: vn.borderStyle,
      fontFamilyOverride: vn.fontFamily,
      fontSizeOverride: vn.fontSize,
      onRename: (name) => {
        ops().updateArchElement(vn.elementId, { name });
      },
      onOpenProps: () => useUiStore.getState().openArchElementProps(vn.elementId),
    };
    return [{ id: vn.id, type: 'umlArchElement', position: { x: vn.x, y: vn.y }, data: vm, domainId: vn.elementId }];
  });
}

/** What the label of a projected relation says: its verbs, and the technology when it stands for one relation. */
export function archEdgeLabel(model: SemanticModel, labels: string[], relationIds: string[]): string | undefined {
  if (labels.length === 0) return undefined;
  const text = labels.join(' · ');
  const only = relationIds.length === 1 ? model.archRelations?.[relationIds[0]] : undefined;
  return only?.technology ? `${text}\n[${only.technology}]` : text;
}
