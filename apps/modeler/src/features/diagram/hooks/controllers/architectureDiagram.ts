/**
 * The editor side of an architecture diagram: turning the repository into what
 * the canvas draws, and keeping the stored positions in step with it.
 *
 * The rules (what a level shows, how relations are lifted, where new things
 * go) are in core/architecture and pure. This file only adapts them to the
 * DiagramView, ViewNode and ViewEdge types the canvas already uses.
 */
import { instancesLostBy, creatableTypes, getViewpoint, levelsOpenedBy, notationLanguageOf, parentForNew, planViewSync, project } from '../../../../core/architecture';
import type { ArchElement, ArchLanguage, Projection } from '../../../../core/architecture';
import { getArchElementShapeSize } from '../../../../canvas/shapes/ArchElementShape';
import { archFrame, clearOfFrame } from '../../../../canvas/shapes/archFrame';
import { archNotation } from '../../../../canvas/shapes/archNotation';
import type { DiagramView, SemanticModel, ViewEdge, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import type { ArchElementViewModel } from '../../../../adapters/view-models/node.view-model';
import type { NodeBuilderContext } from './sharedNodeBuilders';
import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { undoTransaction, withUndo } from '../../../../core/undo/undoBridge';
import {
  archModelOf,
  commitArchPatch,
  planAddArchElement,
  planAddArchRelation,
  planAddArchStep,
  planRemoveArchElement,
  planRetargetArchRelation,
} from '../../../../store/architectureModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useToastStore } from '../../../../store/toast.store';
import i18n from 'i18next';
import type { VFSFile } from '../../../../core/domain/vfs/vfs.types';

export const DEFAULT_ARCH_VIEWPOINT = 'C4';
export const DEFAULT_ARCH_LEVEL = 'CONTEXT';
const FIRST_PLACEMENT_MARGIN = 80;

/** What this diagram shows, from the model and the viewpoint/level/scope it was created with. */
export function projectArchitectureView(view: DiagramView, model: SemanticModel): Projection | null {
  const result = project(
    archModelOf(model),
    view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    view.archLevel ?? DEFAULT_ARCH_LEVEL,
    view.archScopeId ?? null,
    undefined,
    // What the user has placed stays, even before anything relates it to the
    // scope; what they took off stays off.
    {
      pinned: view.nodes.map((n) => n.elementId).filter(Boolean),
      hidden: Object.keys(view.archHidden ?? {}),
      scenarioId: view.archScenarioId,
    },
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
  // A diagram being filled for the first time starts away from the canvas corner.
  const margin = view.nodes.length === 0 ? FIRST_PLACEMENT_MARGIN : 0;
  const unchanged = !plan.add.length && !plan.removeElementIds.length && !plan.addEdgeKeys.length && !plan.removeEdgeKeys.length;
  const placed: ViewNode[] = [
    ...view.nodes.filter((n) => !plan.removeElementIds.includes(n.elementId)),
    ...plan.add.map((a): ViewNode => ({ id: newId(), elementId: a.elementId, x: a.x + margin, y: a.y + margin })),
  ];
  const nodes = clearOfBoundary(view, model, placed);
  if (unchanged && nodes === placed) return null;

  const goneEdges = new Set(plan.removeEdgeKeys);
  const edges: ViewEdge[] = [
    ...view.edges.filter((e) => !goneEdges.has(e.relationId)),
    ...plan.addEdgeKeys.map((key): ViewEdge => ({ id: newId(), relationId: key, waypoints: [] })),
  ];
  return { ...view, nodes, edges };
}

/** How an element looks on a node: what both the canvas and its size are built from. */
function archVisual(vn: ViewNode, element: ArchElement, language: ArchLanguage) {
  return {
    language,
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
  };
}

/**
 * Whatever is not part of the opened element is moved off its boundary: inside
 * it, a neighbour would read as a part. Returns the same array when none is.
 */
function clearOfBoundary(view: DiagramView, model: SemanticModel, nodes: ViewNode[]): ViewNode[] {
  const scope = view.archScopeId;
  if (!scope || !model.archElements?.[scope]) return nodes;
  const language = notationLanguageOf(model, i18n.language);
  const boxes = nodes.flatMap((vn) => {
    const element = model.archElements?.[vn.elementId];
    if (!element) return [];
    const size = getArchElementShapeSize(archVisual(vn, element, language) as ArchElementViewModel);
    return [{ vn, inside: element.parentId === scope, box: { x: vn.x, y: vn.y, ...size } }];
  });
  const frame = archFrame(boxes.filter((b) => b.inside).map((b) => b.box));
  if (!frame) return nodes;

  const moved = new Map<string, { x: number; y: number }>();
  for (const { vn, inside, box } of boxes) {
    const to = inside ? null : clearOfFrame(frame, box);
    if (to) moved.set(vn.id, to);
  }
  return moved.size === 0 ? nodes : nodes.map((vn) => ({ ...vn, ...moved.get(vn.id) }));
}

/** Canvas nodes of an architecture diagram: one per placed element the repository still has. */
export function buildArchitectureDiagramNodes(ctx: NodeBuilderContext) {
  const { diagramView, model, isStandalone, activeTabId } = ctx;
  // What is stored stays (undo brings the subject back), but drawing it would mislead.
  if (isOrphanArchView(diagramView, model)) return [];
  const ops = () => (isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState());

  const language = notationLanguageOf(model, i18n.language);
  return diagramView.nodes.flatMap((vn) => {
    const element = model.archElements?.[vn.elementId];
    if (!element) return []; // reconciled away; nothing to draw
    const vm: ArchElementViewModel = {
      __brand: 'archElement',
      id: vn.id,
      domainId: vn.elementId,
      ...archVisual(vn, element, language),
      onRename: (name) => {
        ops().updateArchElement(vn.elementId, { name });
      },
      onOpenProps: () => useUiStore.getState().openArchElementProps(vn.elementId),
    };
    return [{ id: vn.id, type: 'umlArchElement', position: { x: vn.x, y: vn.y }, data: vm, domainId: vn.elementId }];
  });
}

/**
 * What the label of a projected relation says: its verbs, and the technology when
 * it stands for one relation. A line of a scenario lists its steps, one to a row.
 */
export function archEdgeLabel(model: SemanticModel, labels: string[], relationIds: string[], scenarioId?: string): string | undefined {
  if (labels.length === 0) return undefined;
  if (scenarioId) {
    const steps = model.archScenarios?.[scenarioId]?.steps ?? [];
    return labels
      .map((label, i) => {
        const technology = steps.find((s) => s.id === relationIds[i])?.technology;
        return technology ? `${label} [${technology}]` : label;
      })
      .join('\n');
  }
  const text = labels.join(' · ');
  const only = relationIds.length === 1 ? model.archRelations?.[relationIds[0]] : undefined;
  return only?.technology ? `${text}\n[${only.technology}]` : text;
}

/**
 * Two relations going opposite ways between the same pair are drawn on the same
 * line, so their labels would sit on top of each other. Each is moved to one side.
 */
export function separateOpposingLabels<E extends { source: string; target: string; data: { label?: string; labelShift?: number } }>(
  edges: E[],
): E[] {
  const drawn = new Set(edges.map((e) => `${e.source}>${e.target}`));
  /** Far enough for the taller of the two labels, whatever its rows. */
  const rows = (e: E) => e.data.label?.split('\n').length ?? 1;
  return edges.map((e) => {
    const back = drawn.has(`${e.target}>${e.source}`) ? edges.find((o) => o.source === e.target && o.target === e.source) : undefined;
    if (!back) return e;
    const shift = Math.max(LABEL_SHIFT, Math.max(rows(e), rows(back)) * 7 + 4);
    return { ...e, data: { ...e.data, labelShift: e.source < e.target ? -shift : shift } };
  });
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

/** The element a diagram opens was deleted: there is nothing it can show or hold. */
export function isOrphanArchView(
  view: Pick<DiagramView, 'archScopeId' | 'archScenarioId'> | null | undefined,
  model: Pick<SemanticModel, 'archElements' | 'archScenarios'> | null | undefined,
): boolean {
  // What the diagram is about — an element it opens or a story it tells — is gone.
  return (
    (!!view?.archScopeId && !model?.archElements?.[view.archScopeId]) ||
    (!!view?.archScenarioId && !model?.archScenarios?.[view.archScenarioId])
  );
}

/** What a new element is called before it is named, in the language of the diagrams. */
export function archDefaultName(toolId: string, model: SemanticModel | null | undefined): string {
  const names = archNotation(notationLanguageOf(model, i18n.language)).defaultName;
  return (names as Record<string, string>)[toolId] ?? toolId;
}

/**
 * Creates the element of a palette tool and draws it at a point, as one step.
 * Returns its id, or null when the level or the repository refuses it.
 */
export function createArchElement(
  fileId: string,
  toolId: string,
  name: string,
  position: { x: number; y: number },
): string | null {
  const file = archFile(fileId);
  const tool = ARCH_TOOLS[toolId];
  const parentId = archParentFor(file?.view, toolId);
  if (!file || !tool || parentId === undefined) return null;

  const elementId = crypto.randomUUID();
  const planned = planAddArchElement(file.model, elementId, {
    viewpoint: file.view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    type: tool.type,
    name,
    ...(tool.external ? { external: true } : {}),
    ...(parentId ? { parentId } : {}),
  });
  if (!planned.ok) {
    useToastStore.getState().show(`⚠️ ${planned.error.message}`);
    return null;
  }

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  const draw = (draft: any) => { draft.project?.nodes[fileId]?.content?.nodes?.push(node); };
  if (file.standalone) {
    withUndo('vfs', 'Add Element', fileId, (draft: any) => {
      const own = draft.project?.nodes[fileId]?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      draw(draft);
    });
  } else {
    undoTransaction({
      label: 'Add Element',
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft: any) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
        { store: 'vfs', mutate: draw },
      ],
    });
  }
  return elementId;
}

/** The levels that open from an element (context and containers from a system). */
export function archLevelsOpenedBy(element: { type: string; external?: boolean; viewpoint?: string }): string[] {
  return levelsOpenedBy(element.viewpoint ?? DEFAULT_ARCH_VIEWPOINT, element);
}

/** The element a diagram is about, when it is drawn on it rather than around it. */
export function archFocusOf(view: Pick<DiagramView, 'archViewpoint' | 'archLevel' | 'archScopeId'> | null | undefined): string | undefined {
  if (!view) return undefined;
  const level = getViewpoint(view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT)?.levels[view.archLevel ?? DEFAULT_ARCH_LEVEL];
  return level?.focus ? view.archScopeId : undefined;
}

/**
 * Goes into an element: opens the diagram of the level it opens, creating it the
 * first time. There is one such diagram per element and level, so "open" always
 * leads to the same place and the levels share the repository, never a copy.
 */
export function openArchitectureLevel(elementId: string, levelId: string): void {
  const project = useVFSStore.getState().project;
  const currentId = useWorkspaceStore.getState().activeTabId;
  const current = currentId ? project?.nodes[currentId] : undefined;
  if (!project || !current || current.type !== 'FILE') return;
  // The levels share one repository, which a standalone file does not: offer
  // to add it to the project first.
  if ((current as VFSFile).standalone) {
    useUiStore.getState().openArchJoinConfirm(elementId, levelId);
    return;
  }
  const model = useModelStore.getState().model;
  const el = model?.archElements?.[elementId];
  if (!el) return;
  if (!archLevelsOpenedBy(el).includes(levelId)) return;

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

  // One taken off earlier comes back with its style, at the place it is dropped.
  const node: ViewNode = {
    ...(view.archHidden?.[elementId] ?? { id: crypto.randomUUID(), elementId }),
    x: position.x,
    y: position.y,
  };
  const { [elementId]: _back, ...stillHidden } = view.archHidden ?? {};
  void _back;
  const next: DiagramView = { ...view, nodes: [...view.nodes, node], archHidden: stillHidden };
  const projection = projectArchitectureView(next, model);
  const admitted = !!projection && [...projection.members, ...projection.neighbours].some((e) => e.id === elementId);
  if (!admitted) return 'notShown';

  writeView(fileId, 'Add to Diagram', next);
  return 'placed';
}

/** An architecture file with the repository it draws from, on either surface. */
function archFile(fileId: string): { view: DiagramView; model: SemanticModel; standalone: boolean } | null {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE' || (file as VFSFile).diagramType !== 'ARCHITECTURE_DIAGRAM') return null;
  const { standalone, localModel, content } = file as VFSFile;
  const model = standalone ? localModel : useModelStore.getState().model;
  const view = content as DiagramView | null;
  return view?.nodes && model ? { view, model, standalone: !!standalone } : null;
}

function writeView(fileId: string, label: string, view: DiagramView): void {
  withUndo('vfs', label, fileId, (draft: any) => {
    const node = draft.project?.nodes[fileId];
    if (node) node.content = view;
  });
}

/**
 * Takes nodes off one diagram. The elements stay in the model and on every
 * other diagram; this one remembers to leave them out. One undo step.
 */
export function hideFromDiagram(fileId: string, viewNodeIds: readonly string[]): number {
  const file = archFile(fileId);
  if (!file) return 0;
  const focus = archFocusOf(file.view);
  const asked = file.view.nodes.filter((n) => viewNodeIds.includes(n.id));
  const removed = asked.filter((n) => !focus || n.elementId !== focus);
  if (removed.length < asked.length) useToastStore.getState().show(i18n.t('architecture.toast.focusStays'));
  if (removed.length === 0) return 0;
  const gone = new Set(removed.map((n) => n.id));

  const hidden = { ...file.view.archHidden };
  for (const node of removed) if (node.elementId) hidden[node.elementId] = node;
  const next: DiagramView = { ...file.view, nodes: file.view.nodes.filter((n) => !gone.has(n.id)), archHidden: hidden };
  writeView(fileId, 'Remove from Diagram', reconcileArchitectureView(next, file.model) ?? next);

  const count = removed.filter((n) => n.elementId).length;
  if (count > 0) useToastStore.getState().show(i18n.t('architecture.toast.hidden', { count }));
  return count;
}

/** The elements this diagram leaves out that the model still has. */
export function hiddenElementIds(view: DiagramView | null | undefined, model: SemanticModel | null | undefined): string[] {
  return Object.keys(view?.archHidden ?? {}).filter((id) => !!model?.archElements?.[id]);
}

/** Puts back everything taken off this diagram, where it was. */
export function showHiddenElements(fileId: string): void {
  const file = archFile(fileId);
  if (!file) return;
  const back = hiddenElementIds(file.view, file.model).map((id) => file.view.archHidden![id]);
  if (back.length === 0) return;
  const next: DiagramView = { ...file.view, nodes: [...file.view.nodes, ...back], archHidden: {} };
  writeView(fileId, 'Show Hidden Elements', reconcileArchitectureView(next, file.model) ?? next);
}

export interface ArchDeletionImpact {
  name: string;
  /** Elements inside it, deleted along with it. */
  parts: number;
  relations: number;
  /** Messages of scenarios that name it or one of its parts. */
  steps: number;
  /** Diagrams that open it or one of its parts, left without their subject. */
  diagrams: string[];
  /** Copies of it running somewhere else, deleted too, and in which environments. */
  instances: { count: number; environments: string[] };
}

export function archDeletionImpact(fileId: string, elementId: string): ArchDeletionImpact | null {
  const file = archFile(fileId);
  const element = file?.model.archElements?.[elementId];
  if (!file || !element) return null;
  const planned = planRemoveArchElement(file.model, elementId);
  if (!planned.ok) return null;
  const gone = new Set(planned.result.removedElementIds);
  const diagrams = Object.values(useVFSStore.getState().project?.nodes ?? {}).flatMap((n) => {
    const scope = n.type === 'FILE' ? ((n as VFSFile).content as DiagramView | null)?.archScopeId : undefined;
    // A standalone file has its own repository; its scopes are not this one's.
    return scope && gone.has(scope) && !file.standalone ? [n.name] : [];
  });
  const instances = instancesLostBy(archModelOf(file.model), elementId);
  return {
    name: element.name,
    parts: gone.size - 1 - instances.count,
    instances,
    relations: planned.result.removedRelationIds.length,
    steps: planned.result.removedStepCount,
    diagrams,
  };
}

/**
 * Deletes an element from the model, with its parts and relationships, as one
 * undo step that also brings back its place on this diagram.
 */
export function deleteArchElement(fileId: string, elementId: string): boolean {
  const file = archFile(fileId);
  const impact = archDeletionImpact(fileId, elementId);
  if (!file || !impact) return false;
  const planned = planRemoveArchElement(file.model, elementId);
  if (!planned.ok) {
    useToastStore.getState().show(`⚠️ ${planned.error.message}`);
    return false;
  }

  const gone = new Set(planned.result.removedElementIds);
  const drop = (draft: any) => {
    const content = draft.project?.nodes[fileId]?.content;
    if (!content) return;
    content.nodes = content.nodes.filter((n: ViewNode) => !gone.has(n.elementId));
    for (const id of gone) delete content.archHidden?.[id];
  };
  const label = `Delete: ${impact.name}`;
  if (file.standalone) {
    withUndo('vfs', label, fileId, (draft: any) => {
      const own = draft.project?.nodes[fileId]?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      drop(draft);
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft: any) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
        { store: 'vfs', mutate: drop },
      ],
    });
  }
  useToastStore.getState().show(i18n.t('architecture.toast.deleted', { name: impact.name, count: impact.relations }));
  return true;
}

/** Deletes at once what has nothing else hanging from it; otherwise asks first. */
export function requestDeleteArchElement(fileId: string, elementId: string): void {
  const impact = archDeletionImpact(fileId, elementId);
  if (!impact) return;
  const alone = impact.parts === 0 && impact.instances.count === 0 && impact.steps === 0 && impact.diagrams.length === 0;
  if (alone) deleteArchElement(fileId, elementId);
  else useUiStore.getState().openArchDeleteConfirm(elementId);
}

/**
 * Moves the ends of the relationship a line stands for: reversing it, or
 * dragging an end to another element. A line that summarises inner
 * relationships stands for none in particular, so it is refused.
 */
export function retargetArchLine(
  fileId: string,
  viewEdgeId: string,
  change: 'reverse' | { end: 'source' | 'target'; viewNodeId: string },
): boolean {
  const file = archFile(fileId);
  const edge = file?.view.edges.find((e) => e.id === viewEdgeId);
  if (!file || !edge) return false;
  const refuse = (message: string) => {
    useToastStore.getState().show(`⚠️ ${message}`);
    return false;
  };
  if (!edge.relationId.startsWith('rel:')) return refuse(i18n.t('architecture.toast.aggregatedEdit'));
  const id = edge.relationId.slice(4);
  const relation = file.model.archRelations?.[id];
  if (!relation) return false;

  const moved = change === 'reverse' ? null : file.view.nodes.find((n) => n.id === change.viewNodeId)?.elementId;
  if (change !== 'reverse' && !moved) return false;
  const ends = change === 'reverse'
    ? { sourceId: relation.targetId, targetId: relation.sourceId }
    : change.end === 'source' ? { sourceId: moved! } : { targetId: moved! };
  const planned = planRetargetArchRelation(file.model, id, ends);
  if (!planned.ok) return refuse(planned.error.message);

  // The old bends and anchors belonged to the old direction.
  const straighten = (draft: any) => {
    const drawn = draft.project?.nodes[fileId]?.content?.edges?.find((e: ViewEdge) => e.id === viewEdgeId);
    if (!drawn) return;
    drawn.waypoints = [];
    delete drawn.sourceAnchor;
    delete drawn.targetAnchor;
  };
  const label = change === 'reverse' ? 'Reverse Relation' : 'Relink Relation';
  if (file.standalone) {
    withUndo('vfs', label, fileId, (draft: any) => {
      const own = draft.project?.nodes[fileId]?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      straighten(draft);
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft: any) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
        { store: 'vfs', mutate: straighten },
      ],
    });
  }
  return true;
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
  const withElement = { ...model, ...element.patch };
  const scenarioId = view?.archScenarioId;
  const link = { sourceId: source.elementId, targetId: elementId, label: '' };
  const relation = scenarioId
    ? planAddArchStep(withElement, scenarioId, relationId, link)
    : planAddArchRelation(withElement, relationId, { viewpoint, type: 'USES', ...link });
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
  if (scenarioId) useUiStore.getState().setArchStepPrompt(relationId);
  else useUiStore.getState().openArchRelationProps(relationId);
  return relationId;
}

function isViewOf(content: unknown, level: string, scopeId: string): boolean {
  const v = content as Partial<DiagramView> | null;
  return !!v && v.archLevel === level && v.archScopeId === scopeId;
}
