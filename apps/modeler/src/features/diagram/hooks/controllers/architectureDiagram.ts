/**
 * The editor side of an architecture diagram: turning the repository into what
 * the canvas draws, and keeping the stored positions in step with it.
 *
 * The rules (what a level shows, how relations are lifted, where new things
 * go) are in core/architecture and pure. This file only adapts them to the
 * DiagramView, ViewNode and ViewEdge types the canvas already uses.
 */
import { creatableTypes, levelOpenedBy, parentForNew, planViewSync, project } from '../../../../core/architecture';
import type { Projection } from '../../../../core/architecture';
import type { DiagramView, SemanticModel, ViewEdge, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { ArchElementViewModel } from '../../../../adapters/view-models/node.view-model';
import type { NodeBuilderContext } from './sharedNodeBuilders';
import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { undoTransaction, withUndo } from '../../../../core/undo/undoBridge';
import { commitArchPatch, planAddArchElement, planAddArchRelation } from '../../../../store/architectureModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useToastStore } from '../../../../store/toast.store';
import i18n from 'i18next';
import type { VFSFile } from '../../../../core/domain/vfs/vfs.types';

export const DEFAULT_ARCH_VIEWPOINT = 'C4';
export const DEFAULT_ARCH_LEVEL = 'CONTEXT';

/** What this diagram shows, from the model and the viewpoint/level/scope it was created with. */
export function projectArchitectureView(view: DiagramView, model: SemanticModel): Projection | null {
  const result = project(
    { elements: model.archElements ?? {}, relations: model.archRelations ?? {} },
    view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    view.archLevel ?? DEFAULT_ARCH_LEVEL,
    view.archScopeId ?? null,
    undefined,
    // What the user has placed stays, even before anything relates it to the scope.
    { pinned: view.nodes.map((n) => n.elementId).filter(Boolean) },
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
      lifecycle: element.lifecycle,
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

/**
 * Two relations going opposite ways between the same pair are drawn on the same
 * line, so their labels would sit on top of each other. Each is moved to one side.
 */
export function separateOpposingLabels<E extends { source: string; target: string; data: { labelShift?: number } }>(
  edges: E[],
): E[] {
  const drawn = new Set(edges.map((e) => `${e.source}>${e.target}`));
  return edges.map((e) =>
    drawn.has(`${e.target}>${e.source}`)
      ? { ...e, data: { ...e.data, labelShift: e.source < e.target ? -LABEL_SHIFT : LABEL_SHIFT } }
      : e,
  );
}
const LABEL_SHIFT = 18;

/**
 * The palette tools of an architecture diagram and the element each one makes.
 * The tool decides the type and whether it is external; the level of the diagram
 * decides whether it may be offered and where it goes (core/architecture/placement).
 */
export const ARCH_TOOLS: Record<string, { type: string; external?: boolean }> = {
  arch_person: { type: 'PERSON' },
  arch_system: { type: 'SYSTEM' },
  arch_external_system: { type: 'SYSTEM', external: true },
  arch_container: { type: 'CONTAINER' },
  arch_component: { type: 'COMPONENT' },
};

/** The tool ids a diagram offers: only the types its level can create. */
export function archToolIdsFor(view: Pick<DiagramView, 'archViewpoint' | 'archLevel'> | null | undefined): Set<string> {
  const types = new Set(
    creatableTypes(view?.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT, view?.archLevel ?? DEFAULT_ARCH_LEVEL),
  );
  return new Set(Object.entries(ARCH_TOOLS).filter(([, t]) => types.has(t.type)).map(([id]) => id));
}

/** The parent a tool's element gets on a view, or `undefined` when that view cannot create it. */
export function archParentFor(
  view: Pick<DiagramView, 'archViewpoint' | 'archLevel' | 'archScopeId'> | undefined,
  toolId: string,
): string | null | undefined {
  const tool = ARCH_TOOLS[toolId];
  if (!tool) return undefined;
  return parentForNew(
    view?.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    view?.archLevel ?? DEFAULT_ARCH_LEVEL,
    view?.archScopeId ?? null,
    tool.type,
  );
}

/** The level that opens from an element of this type (`CONTAINER` from a system), or null. */
export function archLevelOpenedBy(elementType: string, viewpoint: string = DEFAULT_ARCH_VIEWPOINT): string | null {
  return levelOpenedBy(viewpoint, elementType);
}

/**
 * Goes into an element: opens the diagram of the level it opens, creating it the
 * first time. There is one such diagram per element and level, so "open" always
 * leads to the same place and the levels share the repository, never a copy.
 */
export function openArchitectureLevel(elementId: string): void {
  const project = useVFSStore.getState().project;
  const currentId = useWorkspaceStore.getState().activeTabId;
  const current = currentId ? project?.nodes[currentId] : undefined;
  if (!project || !current || current.type !== 'FILE') return;
  if ((current as VFSFile).standalone) {
    useToastStore.getState().show(`⚠️ ${i18n.t('architecture.toast.openNeedsProject')}`);
    return;
  }
  const model = useModelStore.getState().model;
  const el = model?.archElements?.[elementId];
  if (!el) return;
  const levelId = archLevelOpenedBy(el.type, el.viewpoint);
  if (!levelId) return;

  const existing = Object.values(project.nodes).find(
    (n): n is VFSFile =>
      n.type === 'FILE' &&
      (n as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM' &&
      isViewOf((n as VFSFile).content, levelId, elementId),
  );
  if (existing) {
    useWorkspaceStore.getState().openTab(existing.id);
    return;
  }

  const levelName = i18n.t(`architecture.level.${levelId}`);
  const vfs = useVFSStore.getState();
  const id = vfs.createFile(current.parentId, `${el.name} · ${levelName}`, 'ARCHITECTURE_DIAGRAM', '.luml', false, false);
  const created = useVFSStore.getState().project?.nodes[id] as VFSFile | undefined;
  const base = (created?.content ?? { diagramId: id, nodes: [], edges: [] }) as DiagramView;
  useVFSStore.getState().updateFileContent(id, { ...base, archViewpoint: el.viewpoint, archLevel: levelId, archScopeId: elementId });
  useWorkspaceStore.getState().openTab(id);
}

export type PlaceOutcome = 'placed' | 'already' | 'notShown' | 'notHere';

/**
 * Draws an element that already exists on an architecture diagram. A diagram's
 * content is computed from the repository, so this only matters for what the
 * level admits but does not show yet: a person or a system nobody has related
 * to the scope. Whether it is admitted is the projection's answer, not a second
 * set of rules.
 */
export function placeArchElement(fileId: string, elementId: string, position: { x: number; y: number }): PlaceOutcome {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE' || (file as VFSFile).diagramType !== 'ARCHITECTURE_DIAGRAM') return 'notHere';
  const { standalone, localModel, content } = file as VFSFile;
  const model = standalone ? localModel : useModelStore.getState().model;
  const view = content as DiagramView | null;
  if (!view?.nodes || !model?.archElements?.[elementId]) return 'notShown';
  if (view.nodes.some((n) => n.elementId === elementId)) return 'already';

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  const projection = projectArchitectureView({ ...view, nodes: [...view.nodes, node] }, model);
  const admitted = !!projection && [...projection.members, ...projection.neighbours].some((e) => e.id === elementId);
  if (!admitted) return 'notShown';

  withUndo('vfs', 'Add to Diagram', fileId, (draft: any) => {
    draft.project?.nodes[fileId]?.content?.nodes?.push(node);
  });
  return 'placed';
}

/**
 * Quick linker: a line released on empty canvas makes the element and the
 * relationship to it, as one step. If the repository refuses either, nothing is
 * written. The relationship then asks for its verb, as a drawn one does.
 */
export function quickLinkArch(
  fileId: string,
  sourceViewNodeId: string,
  toolId: string,
  name: string,
  position: { x: number; y: number },
): string | null {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE') return null;
  const { standalone, localModel, content } = file as VFSFile;
  const model = standalone ? localModel : useModelStore.getState().model;
  const view = content as DiagramView | null;
  const source = view?.nodes.find((n) => n.id === sourceViewNodeId);
  const tool = ARCH_TOOLS[toolId];
  const parentId = archParentFor(view ?? undefined, toolId);
  if (!model || !source?.elementId || !tool || parentId === undefined) return null;

  const viewpoint = view?.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT;
  const elementId = crypto.randomUUID();
  const relationId = crypto.randomUUID();
  const refuse = (message: string) => {
    useToastStore.getState().show(`⚠️ ${message}`);
    return null;
  };
  const element = planAddArchElement(model, elementId, {
    viewpoint,
    type: tool.type,
    name,
    ...(tool.external ? { external: true } : {}),
    ...(parentId ? { parentId } : {}),
  });
  if (!element.ok) return refuse(element.error.message);
  const relation = planAddArchRelation({ ...model, ...element.patch }, relationId, {
    viewpoint, type: 'USES', sourceId: source.elementId, targetId: elementId, label: '',
  });
  if (!relation.ok) return refuse(relation.error.message);

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  // A block body: an Immer recipe that returns push's count would be rejected.
  const draw = (draft: any) => { draft.project?.nodes[fileId]?.content?.nodes?.push(node); };
  if (standalone) {
    withUndo('vfs', 'Quick Linker', fileId, (draft: any) => {
      const own = draft.project?.nodes[fileId]?.localModel;
      if (!own) return;
      commitArchPatch(own, relation.patch);
      draw(draft);
    });
  } else {
    undoTransaction({
      label: 'Quick Linker',
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft: any) => { if (draft.model) commitArchPatch(draft.model, relation.patch); } },
        { store: 'vfs', mutate: draw },
      ],
    });
  }
  useUiStore.getState().openArchRelationProps(relationId);
  return relationId;
}

function isViewOf(content: unknown, level: string, scopeId: string): boolean {
  const v = content as Partial<DiagramView> | null;
  return !!v && v.archLevel === level && v.archScopeId === scopeId;
}
