/**
 * The editor side of an architecture diagram: turning the repository into what
 * the canvas draws, and keeping the stored positions in step with it.
 *
 * The rules (what a level shows, how relations are lifted, where new things
 * go) are in core/architecture and pure. This file only adapts them to the
 * DiagramView, ViewNode and ViewEdge types the canvas already uses.
 */
import { canRelate, NODE_SIZE, nestedBoxes, instancesLostBy, creatableTypes, getViewpoint, levelsOpenedBy, notationLanguageOf, parentForNew, planViewSync, project } from '../../../../core/architecture';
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
  planMoveArchElement,
  planRemoveArchElement,
  planRetargetArchRelation,
} from '../../../../store/architectureModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useToastStore } from '../../../../store/toast.store';
import { archErrorText } from './archErrorText';
import { openArchView } from './openArchView';
import { archViews, partialViewName } from './architectureViews';
import { canShowCode, openComponentCode, tracedCode } from './architectureCode';
import i18n from 'i18next';
import type { VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { draftFile, draftView } from '../../../../store/draftFile';
import type { VFSStoreState } from '../../../../store/project-vfs.store';

export const DEFAULT_ARCH_VIEWPOINT = 'C4';
export const DEFAULT_ARCH_LEVEL = 'CONTEXT';
const FIRST_PLACEMENT_MARGIN = 80;

const levelOf = (view: Pick<DiagramView, 'archViewpoint' | 'archLevel'> | null | undefined) =>
  getViewpoint(view?.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT)?.levels[view?.archLevel ?? DEFAULT_ARCH_LEVEL];

/** Whether this diagram draws elements inside one another. */
export function isNestedArchView(view: Pick<DiagramView, 'archViewpoint' | 'archLevel'> | null | undefined): boolean {
  return !!levelOf(view)?.nested;
}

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
      only: view.archOnly,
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
  const nodes = isNestedArchView(view) ? settleHolders(model, placed) : clearOfBoundary(view, model, placed);
  if (unchanged && nodes === placed) return null;

  const goneEdges = new Set(plan.removeEdgeKeys);
  const edges: ViewEdge[] = [
    ...view.edges.filter((e) => !goneEdges.has(e.relationId)),
    ...plan.addEdgeKeys.map((key): ViewEdge => ({ id: newId(), relationId: key, waypoints: [], routingMode: 'straight' })),
  ];
  return { ...view, nodes, edges };
}

/** How an element looks on a node: what both the canvas and its size are built from. */
function archVisual(vn: ViewNode, element: ArchElement, language: ArchLanguage, model: SemanticModel) {
  // A copy looks like what it is a copy of, as C4 draws it.
  const shown = (element.instanceOf ? model.archElements?.[element.instanceOf] : undefined) ?? element;
  return {
    language,
    elementType: shown.type,
    name: shown.name,
    description: shown.description,
    technology: shown.technology,
    external: !!shown.external,
    lifecycle: shown.lifecycle,
    frame: !!getViewpoint(element.viewpoint)?.elementTypes[element.type]?.expectsContent,
    replicas: element.replicas,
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
    const size = getArchElementShapeSize(archVisual(vn, element, language, model) as ArchElementViewModel);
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
  const nesting = isNestedArchView(diagramView) ? nestingOf(model, diagramView.nodes) : null;
  const built = diagramView.nodes.flatMap((vn) => {
    const element = model.archElements?.[vn.elementId];
    if (!element) return []; // reconciled away; nothing to draw
    // Renaming or describing a copy means its original: the copy says nothing of its own.
    const describedId = element.instanceOf && model.archElements?.[element.instanceOf] ? element.instanceOf : element.id;
    const vm: ArchElementViewModel = {
      __brand: 'archElement',
      id: vn.id,
      domainId: vn.elementId,
      ...archVisual(vn, element, language, model),
      holderViewId: nesting?.holderOf.get(vn.id),
      onRename: (name) => {
        ops().updateArchElement(describedId, { name });
      },
      onOpenProps: () => useUiStore.getState().openArchElementProps(describedId),
      // A double click on a copy goes to what it is a copy of.
      ...(describedId === element.id ? {} : { onOpenDefinition: () => openArchDefinition(describedId) }),
      ...wayInto(element, diagramView, model),
    };
    const box = vm.frame ? nesting?.boxes.get(vn.id) : undefined;
    const position = box ? { x: box.x, y: box.y } : { x: vn.x, y: vn.y };
    return [{ id: vn.id, type: 'umlArchElement', position, data: vm, domainId: vn.elementId }];
  });
  // What holds is drawn before what it holds.
  return nesting ? built.sort((a, b) => nesting.depthOf(a.id) - nesting.depthOf(b.id)) : built;
}

/** The next level down from a box on this diagram, when there is one. */
function wayInto(element: ArchElement, view: DiagramView, model: SemanticModel): { onEnter?: () => void } {
  if (element.instanceOf) return {};
  if (canShowCode(element)) {
    return tracedCode(model, element.id).length ? { onEnter: () => openComponentCode(element.id) } : {};
  }
  const level = archLevelsOpenedBy(element).find((l) => !(view.archScopeId === element.id && view.archLevel === l));
  return level ? { onEnter: () => openArchitectureLevel(element.id, level) } : {};
}

/** Which view node holds which, and the box of each, on a level that nests. */
export function nestingOf(model: SemanticModel, nodes: readonly ViewNode[]) {
  const viewIdOf = new Map(nodes.map((n) => [n.elementId, n.id]));
  const holderOf = new Map<string, string>();
  for (const n of nodes) {
    const holder = viewIdOf.get(model.archElements?.[n.elementId]?.parentId ?? '');
    if (holder) holderOf.set(n.id, holder);
  }
  const language = notationLanguageOf(model, i18n.language);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const boxes = nestedBoxes(
    nodes.map((n) => ({ id: n.id, parentId: holderOf.get(n.id), x: n.x, y: n.y })),
    (id) => {
      const node = byId.get(id)!;
      const element = model.archElements?.[node.elementId];
      return element ? getArchElementShapeSize(archVisual(node, element, language, model) as ArchElementViewModel) : NODE_SIZE;
    },
  );
  const depthOf = (id: string) => {
    const seen = new Set<string>();
    for (let at = holderOf.get(id); at && !seen.has(at); at = holderOf.get(at)) seen.add(at);
    return seen.size;
  };
  return { holderOf, boxes, depthOf };
}

/**
 * A frame's own position is wherever its box is, so it stays put when it is
 * emptied. Returns the same array when every one already is.
 */
function settleHolders(model: SemanticModel, nodes: ViewNode[]): ViewNode[] {
  const { holderOf, boxes } = nestingOf(model, nodes);
  const holders = new Set(holderOf.values());
  let moved = false;
  const next = nodes.map((n) => {
    const box = holders.has(n.id) ? boxes.get(n.id)! : null;
    if (!box || (box.x === n.x && box.y === n.y)) return n;
    moved = true;
    return { ...n, x: box.x, y: box.y };
  });
  return moved ? next : nodes;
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
  arch_deployment_node: { type: 'DEPLOYMENT_NODE' },
  arch_infra_node: { type: 'INFRA_NODE' },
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
  under: { x: number; y: number } = position,
): string | null {
  const file = archFile(fileId);
  const tool = ARCH_TOOLS[toolId];
  let parentId = archParentFor(file?.view, toolId);
  if (!file || !tool || parentId === undefined) return null;
  // Where levels nest, a box dropped inside another is born inside it.
  if (isNestedArchView(file.view)) parentId = holderAt(file, under, tool.type) ?? parentId;

  const elementId = crypto.randomUUID();
  const planned = planAddArchElement(file.model, elementId, {
    viewpoint: file.view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    type: tool.type,
    name,
    ...(tool.external ? { external: true } : {}),
    ...(parentId ? { parentId } : {}),
  });
  if (!planned.ok) {
    useToastStore.getState().show(`⚠️ ${archErrorText(planned.error)}`);
    return null;
  }

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  const draw = (draft: VFSStoreState) => drawOn(draftView(draft, fileId), node);
  if (file.standalone) {
    withUndo('vfs', 'Add Element', fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      draw(draft);
    });
  } else {
    undoTransaction({
      label: 'Add Element',
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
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

/**
 * The elements a diagram draws. A deployment also counts its environment, which
 * it is of without drawing a box for it.
 */
export function elementsShownBy(view: DiagramView | null | undefined): string[] {
  const drawn = (view?.nodes ?? []).map((n) => n.elementId).filter(Boolean);
  return view?.archScopeId && isNestedArchView(view) ? [...drawn, view.archScopeId] : drawn;
}

/** The element a diagram is about, when it is drawn on it rather than around it. */
export function archFocusOf(view: Pick<DiagramView, 'archViewpoint' | 'archLevel' | 'archScopeId'> | null | undefined): string | undefined {
  if (!view) return undefined;
  const level = getViewpoint(view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT)?.levels[view.archLevel ?? DEFAULT_ARCH_LEVEL];
  return level?.focus ? view.archScopeId : undefined;
}

/**
 * Turns a new file of the project into the deployment of an environment, making
 * the environment when none is chosen.
 */
export function makeDeploymentView(fileId: string, name: string, environmentId?: string): void {
  let scope = environmentId;
  if (!scope) {
    const made = useModelStore.getState().addArchElement({ viewpoint: DEFAULT_ARCH_VIEWPOINT, type: 'ENVIRONMENT', name });
    if (!made.ok) {
      useToastStore.getState().show(`⚠️ ${archErrorText(made.error)}`);
      return;
    }
    scope = made.id;
  }
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const base = (file?.content ?? { diagramId: fileId, nodes: [], edges: [] }) as DiagramView;
  useVFSStore.getState().updateFileContent(fileId, {
    ...base, archViewpoint: DEFAULT_ARCH_VIEWPOINT, archLevel: 'DEPLOYMENT', archScopeId: scope,
  });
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

  const existing = archViews(project.nodes).find((v) => !v.partial && v.level === levelId && v.scopeId === elementId);
  if (existing) {
    openArchView(existing.file.id);
    return;
  }

  const levelName = i18n.t(`architecture.level.${levelId}`);
  const vfs = useVFSStore.getState();
  const id = vfs.createFile(current.parentId, `${el.name} · ${levelName}`, 'ARCHITECTURE_DIAGRAM', '.luml', false, false);
  const created = useVFSStore.getState().project?.nodes[id] as VFSFile | undefined;
  const base = (created?.content ?? { diagramId: id, nodes: [], edges: [] }) as DiagramView;
  useVFSStore.getState().updateFileContent(id, { ...base, archViewpoint: el.viewpoint, archLevel: levelId, archScopeId: elementId });
  openArchView(id);
}

/**
 * The element of the deepest frame under a point that may hold an element of
 * `type`, leaving out the view nodes in `ignore`.
 */
function holderAt(
  file: { view: DiagramView; model: SemanticModel },
  point: { x: number; y: number },
  type: string,
  ignore: ReadonlySet<string> = new Set(),
): string | null {
  const viewpoint = getViewpoint(file.view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT);
  const holders = new Set(viewpoint?.elementTypes[type]?.parents ?? []);
  const nodes = file.view.nodes.filter((n) => !ignore.has(n.id));
  const { boxes, depthOf } = nestingOf(file.model, nodes);
  let best: { id: string; depth: number } | null = null;
  for (const n of nodes) {
    const element = file.model.archElements?.[n.elementId];
    const box = boxes.get(n.id);
    if (!element || !box || !holders.has(element.type)) continue;
    const inside = point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
    if (inside && (!best || depthOf(n.id) > best.depth)) best = { id: element.id, depth: depthOf(n.id) };
  }
  return best?.id ?? null;
}

type ArchPatch = Parameters<typeof commitArchPatch>[1];

/** A change of places, and of who holds what when there is one, as one undo step. */
function commitMove(fileId: string, file: { standalone: boolean }, patch: ArchPatch | null, view: DiagramView): void {
  if (!patch) return writeView(fileId, 'Move', view);
  const draw = (draft: VFSStoreState) => {
    const node = draftFile(draft, fileId);
    if (node) node.content = view;
  };
  if (file.standalone) {
    withUndo('vfs', 'Move', fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, patch);
      draw(draft);
    });
    return;
  }
  undoTransaction({
    label: 'Move',
    scope: 'global',
    mutations: [
      { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, patch); } },
      { store: 'vfs', mutate: draw },
    ],
  });
}

/**
 * Where an element drawn on this diagram could be held instead: what the drag
 * does, for choosing from a list. Empty where the diagram does not nest it.
 */
export function holdersFor(fileId: string, elementId: string): ArchElement[] {
  const file = archFile(fileId);
  const element = file?.model.archElements?.[elementId];
  if (!file || !element || !isNestedArchView(file.view) || !file.view.nodes.some((n) => n.elementId === elementId)) return [];
  const types = getViewpoint(element.viewpoint)?.elementTypes[element.type]?.parents ?? [];
  return Object.values(file.model.archElements ?? {})
    .filter((e) => types.includes(e.type) && e.id !== element.parentId && planMoveArchElement(file.model, elementId, e.id).ok)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Puts an element, with all it holds, inside another; it keeps its own arrangement. */
export function moveArchElementTo(fileId: string, elementId: string, holderId: string): boolean {
  const file = archFile(fileId);
  if (!file) return false;
  const planned = planMoveArchElement(file.model, elementId, holderId);
  if (!planned.ok) return false;
  const model = { ...file.model, ...planned.patch };
  const elements = model.archElements ?? {};
  const travels = (id: string) => {
    for (let at: string | undefined = id, hops = 0; at && hops < 100; at = elements[at]?.parentId, hops++) if (at === elementId) return true;
    return false;
  };
  // Where it would go if it were new to the diagram, then carried there as one piece.
  const without = { ...file.view, nodes: file.view.nodes.filter((n) => !travels(n.elementId)) };
  const fresh = (reconcileArchitectureView(without, model) ?? without).nodes;
  const rootId = (nodes: readonly ViewNode[]) => nodes.find((n) => n.elementId === elementId)!.id;
  const from = nestingOf(file.model, file.view.nodes).boxes.get(rootId(file.view.nodes))!;
  const to = nestingOf(model, fresh).boxes.get(rootId(fresh))!;
  const moved = {
    ...file.view,
    nodes: file.view.nodes.map((n) => (travels(n.elementId) ? { ...n, x: n.x + to.x - from.x, y: n.y + to.y - from.y } : n)),
  };
  commitMove(fileId, file, planned.patch, reconcileArchitectureView(moved, model) ?? moved);
  return true;
}

/**
 * Where dragged boxes end up on a level that nests: their places on the diagram
 * and, when one was dropped into another frame or clear out of its own, its new
 * holder in the model — one undo step. False when this diagram does not nest.
 */
export function moveNestedNodes(fileId: string, positions: ReadonlyMap<string, { x: number; y: number }>): boolean {
  const file = archFile(fileId);
  if (!file || !isNestedArchView(file.view)) return false;

  const before = nestingOf(file.model, file.view.nodes);
  let nodes = file.view.nodes.map((n) => (positions.has(n.id) ? { ...n, ...positions.get(n.id)! } : n));
  const after = nestingOf(file.model, nodes);
  const elements = file.model.archElements ?? {};
  const movedElements = new Set(file.view.nodes.filter((n) => positions.has(n.id)).map((n) => n.elementId));
  const viewNodeOf = new Map(file.view.nodes.map((n) => [n.elementId, n.id]));
  const within = (id: string | undefined, holder: string) => {
    for (let at = id, hops = 0; at && hops < 100; at = elements[at]?.parentId, hops++) if (at === holder) return true;
    return false;
  };

  // The frames as they stand without what is being carried: what it can be dropped into.
  const carried = new Set(positions.keys());
  let model = file.model;
  const patches: ReturnType<typeof planMoveArchElement>[] = [];
  const refused: string[] = [];
  for (const n of nodes) {
    const element = elements[n.elementId];
    // Only what was grabbed changes holder; what it holds travels inside it.
    if (!element || !positions.has(n.id) || [...movedElements].some((id) => id !== element.id && within(element.id, id))) continue;
    const box = after.boxes.get(n.id)!;
    const target = holderAt({ view: { ...file.view, nodes }, model }, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, element.type, carried);
    const holder = element.parentId;
    const holderBox = holder ? before.boxes.get(viewNodeOf.get(holder) ?? '') : undefined;
    const left = !!holderBox && (
      box.x >= holderBox.x + holderBox.width || box.x + box.width <= holderBox.x ||
      box.y >= holderBox.y + holderBox.height || box.y + box.height <= holderBox.y
    );
    let next = holder;
    if (target && target !== holder && !(holder && within(holder, target))) next = target;
    else if (left) next = target ?? file.view.archScopeId;
    if (!next || next === holder) continue;

    const planned = planMoveArchElement(model, element.id, next);
    if (!planned.ok) { refused.push(element.id); continue; }
    patches.push(planned);
    model = { ...model, ...planned.patch };
  }
  if (refused.length > 0) {
    useToastStore.getState().show(i18n.t('architecture.toast.needsNode'));
    // What was refused goes back where it was, with all it holds.
    nodes = nodes.map((n, i) => (refused.some((id) => within(n.elementId, id)) ? file.view.nodes[i] : n));
    if (nodes.every((n, i) => n === file.view.nodes[i])) {
      // Nothing to undo, but the canvas has to be told to put the boxes back.
      useVFSStore.getState().updateFileContent(fileId, { ...file.view, nodes: [...nodes] });
      return true;
    }
  }

  // A frame left empty stays where it was rather than jumping to an old place.
  const stillHolds = new Set(Object.values(model.archElements ?? {}).map((e) => e.parentId));
  const settled = nodes.map((n) => {
    const wasHolder = [...before.holderOf.values()].includes(n.id);
    const box = before.boxes.get(n.id);
    return wasHolder && box && !stillHolds.has(n.elementId) && !positions.has(n.id) ? { ...n, x: box.x, y: box.y } : n;
  });

  const patch = patches.length > 0 && patches[patches.length - 1].ok ? (patches[patches.length - 1] as { patch: ArchPatch }).patch : null;
  commitMove(fileId, file, patch, { ...file.view, nodes: settled });
  return true;
}

export type PlaceOutcome = 'placed' | 'already' | 'notShown' | 'notHere' | 'needsNode';

/**
 * Draws an element that already exists on an architecture diagram. A diagram's
 * content is computed from the repository, so this only matters for what the
 * level admits but does not show yet: a person or a system nobody has related
 * to the scope. Whether it is admitted is the projection's answer, not a second
 * set of rules.
 */
export function placeArchElement(
  fileId: string,
  elementId: string,
  position: { x: number; y: number },
  under: { x: number; y: number } = position,
): PlaceOutcome {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE' || (file as VFSFile).diagramType !== 'ARCHITECTURE_DIAGRAM') return 'notHere';
  const { standalone, localModel, content } = file as VFSFile;
  const model = standalone ? localModel : useModelStore.getState().model;
  const view = content as DiagramView | null;
  if (!view?.nodes || !model?.archElements?.[elementId]) return 'notShown';
  if (isNestedArchView(view) && canBeCopied(model.archElements[elementId])) {
    return placeArchInstance(fileId, elementId, position, under);
  }
  if (view.nodes.some((n) => n.elementId === elementId)) return 'already';

  // One taken off earlier comes back with its style, at the place it is dropped.
  const node: ViewNode = {
    ...(view.archHidden?.[elementId] ?? { id: crypto.randomUUID(), elementId }),
    x: position.x,
    y: position.y,
  };
  const { [elementId]: _back, ...stillHidden } = view.archHidden ?? {};
  void _back;
  const next: DiagramView = {
    ...view, nodes: [...view.nodes, node], archHidden: stillHidden, ...(view.archOnly ? { archOnly: [...view.archOnly, elementId] } : {}),
  };
  const projection = projectArchitectureView(next, model);
  const admitted = !!projection && [...projection.members, ...projection.neighbours].some((e) => e.id === elementId);
  if (!admitted) return 'notShown';

  writeView(fileId, 'Add to Diagram', next);
  return 'placed';
}

/** Whether copies of anything may run on this element. */
export function canHoldCopies(element: { viewpoint: string; type: string }): boolean {
  return Object.values(getViewpoint(element.viewpoint)?.elementTypes ?? {}).some((t) => t.instanceOf && t.parents.includes(element.type));
}

/**
 * Whether a line may be drawn between two elements: software is not related to
 * where it runs, and copies are joined by their originals.
 */
export function canRelateArch(fileId: string, sourceId: string, targetId: string): boolean {
  const model = archFile(fileId)?.model;
  const source = model?.archElements?.[sourceId];
  const target = model?.archElements?.[targetId];
  const viewpoint = source && getViewpoint(source.viewpoint);
  return !!viewpoint && !!target && canRelate(viewpoint, 'USES', source, target);
}

/** Goes to where a container or system is defined: the diagram that draws its containers. */
export function openArchDefinition(elementId: string): void {
  const file = useWorkspaceStore.getState().activeTabId;
  const model = (file && archFile(file)?.model) || null;
  const element = model?.archElements?.[elementId];
  if (!element) return;
  openArchitectureLevel(element.type === 'CONTAINER' && element.parentId ? element.parentId : element.id, 'CONTAINER');
}

/** Whether copies of this element can run on a deployment node. */
export function canBeCopied(element: { viewpoint: string; type: string }): boolean {
  return Object.values(getViewpoint(element.viewpoint)?.elementTypes ?? {}).some((t) => t.instanceOf?.includes(element.type));
}

/** Runs a copy of a container or system on the node under a point. */
function placeArchInstance(fileId: string, originalId: string, position: { x: number; y: number }, under: { x: number; y: number }): PlaceOutcome {
  const file = archFile(fileId);
  if (!file) return 'notHere';
  const holder = holderAt(file, under, 'INSTANCE');
  if (!holder) return 'needsNode';
  const elementId = crypto.randomUUID();
  const planned = planAddArchElement(file.model, elementId, {
    viewpoint: file.view.archViewpoint ?? DEFAULT_ARCH_VIEWPOINT,
    type: 'INSTANCE',
    name: '',
    parentId: holder,
    instanceOf: originalId,
  });
  if (!planned.ok) return 'notShown';

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  const draw = (draft: VFSStoreState) => drawOn(draftView(draft, fileId), node);
  if (file.standalone) {
    withUndo('vfs', 'Add Instance', fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      draw(draft);
    });
  } else {
    undoTransaction({
      label: 'Add Instance',
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
        { store: 'vfs', mutate: draw },
      ],
    });
  }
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
  withUndo('vfs', label, fileId, (draft) => {
    const node = draftFile(draft, fileId);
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
  const chosen = asked.filter((n) => !focus || n.elementId !== focus);
  if (chosen.length < asked.length) useToastStore.getState().show(i18n.t('architecture.toast.focusStays'));
  if (chosen.length === 0) return 0;
  // What a frame holds leaves with it, and keeps its place for when it returns.
  const removed = isNestedArchView(file.view) ? withContents(file, chosen) : chosen;
  const gone = new Set(removed.map((n) => n.id));

  const hidden = { ...file.view.archHidden };
  for (const node of removed) if (node.elementId) hidden[node.elementId] = node;
  const next: DiagramView = { ...file.view, nodes: file.view.nodes.filter((n) => !gone.has(n.id)), archHidden: hidden };
  writeView(fileId, 'Remove from Diagram', reconcileArchitectureView(next, file.model) ?? next);

  const count = chosen.filter((n) => n.elementId).length;
  if (count > 0) useToastStore.getState().show(i18n.t('architecture.toast.hidden', { count }));
  return count;
}

function withContents(file: { view: DiagramView; model: SemanticModel }, chosen: ViewNode[]): ViewNode[] {
  const { holderOf } = nestingOf(file.model, file.view.nodes);
  const ids = new Set(chosen.map((n) => n.id));
  const under = (id: string) => {
    for (let at: string | undefined = id, hops = 0; at && hops < 100; at = holderOf.get(at), hops++) if (ids.has(at)) return true;
    return false;
  };
  return file.view.nodes.filter((n) => under(n.id));
}

// ── Partial views ────────────────────────────────────────────────────────────

/** Whether part of this diagram can be shown apart: it needs the project, and a level that is not one story. */
export function canShowPart(fileId: string): boolean {
  const file = archFile(fileId);
  return !!file && !file.standalone && !levelOf(file.view)?.scenario;
}

/** What a line of this level joins to an element, whether this diagram shows it or not. */
export function relatedOnLevel(fileId: string, elementId: string): string[] {
  const file = archFile(fileId);
  const whole = file && projectArchitectureView({ ...file.view, archOnly: undefined, archHidden: undefined }, file.model);
  const others = (whole?.relations ?? []).flatMap((r) =>
    (r.sourceId === elementId ? [r.targetId] : r.targetId === elementId ? [r.sourceId] : []));
  return [...new Set(others)];
}

/** What is related to an element and this partial view does not show. */
export function missingAround(fileId: string, elementId: string): string[] {
  const file = archFile(fileId);
  if (!file?.view.archOnly) return [];
  const drawn = new Set(file.view.nodes.map((n) => n.elementId));
  return relatedOnLevel(fileId, elementId).filter((id) => !drawn.has(id));
}

/** Brings more of the level into a partial view, in one step. */
export function widenView(fileId: string, elementIds: readonly string[]): void {
  const file = archFile(fileId);
  if (!file?.view.archOnly || elementIds.length === 0) return;
  const archHidden = { ...file.view.archHidden };
  for (const id of elementIds) delete archHidden[id];
  const next: DiagramView = { ...file.view, archHidden, archOnly: [...new Set([...file.view.archOnly, ...elementIds])] };
  writeView(fileId, 'Add to Diagram', reconcileArchitectureView(next, file.model) ?? next);
}

/**
 * Opens a new view of the same level that is only about some of its elements.
 * They stay where they were; the view of the whole level is not touched.
 */
export function openPartOfView(fileId: string, elementIds: readonly string[]): string | null {
  const file = archFile(fileId);
  const project = useVFSStore.getState().project;
  const chosen = elementIds.filter((id) => file?.model.archElements?.[id]);
  if (!file || !project || !canShowPart(fileId) || chosen.length === 0) return null;

  // The same part asked for twice is the same view.
  const asked = [...chosen].sort().join();
  const existing = archViews(project.nodes).find((v) => {
    const view = v.file.content as DiagramView;
    return v.partial && v.level === (file.view.archLevel ?? DEFAULT_ARCH_LEVEL) && v.scopeId === file.view.archScopeId
      && [...view.archOnly!].sort().join() === asked;
  });
  if (existing) {
    openArchView(existing.file.id);
    return existing.file.id;
  }

  const { archHidden: _hidden, ...from } = file.view;
  void _hidden;
  const fresh = <T extends { id: string }>(items: readonly T[]) => items.map((item) => ({ ...structuredClone(item), id: crypto.randomUUID() }));
  const name = partialViewName({ archOnly: chosen, archScopeId: from.archScopeId }, file.model)!;
  const vfs = useVFSStore.getState();
  const id = vfs.createFile(project.nodes[fileId].parentId, name, 'ARCHITECTURE_DIAGRAM', '.luml', false, false);
  const view: DiagramView = {
    ...from, diagramId: id, nodes: fresh(from.nodes), edges: fresh(from.edges), archOnly: chosen, archAutoName: name,
  };
  useVFSStore.getState().updateFileContent(id, reconcileArchitectureView(view, file.model) ?? view);
  openArchView(id);
  return id;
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
  diagramIds: string[];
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
  const views = Object.values(useVFSStore.getState().project?.nodes ?? {}).filter((n): n is VFSFile => {
    const scope = n.type === 'FILE' ? ((n as VFSFile).content as DiagramView | null)?.archScopeId : undefined;
    // A standalone file has its own repository; its scopes are not this one's.
    return !!scope && gone.has(scope) && !file.standalone;
  });
  const instances = instancesLostBy(archModelOf(file.model), elementId);
  return {
    name: element.name,
    parts: gone.size - 1 - instances.count,
    instances,
    relations: planned.result.removedRelationIds.length,
    steps: planned.result.removedStepCount,
    diagrams: views.map((v) => v.name),
    diagramIds: views.map((v) => v.id),
  };
}

/**
 * Deletes an element from the model, with its parts and relationships, as one
 * undo step that also brings back its place on this diagram, and the level
 * diagrams of what was deleted unless they are asked to stay.
 */
export function deleteArchElement(fileId: string, elementId: string, { withDiagrams = true } = {}): boolean {
  const file = archFile(fileId);
  const impact = archDeletionImpact(fileId, elementId);
  if (!file || !impact) return false;
  const planned = planRemoveArchElement(file.model, elementId);
  if (!planned.ok) {
    useToastStore.getState().show(`⚠️ ${archErrorText(planned.error)}`);
    return false;
  }

  const gone = new Set(planned.result.removedElementIds);
  const doomed = withDiagrams ? impact.diagramIds : [];
  const drop = (draft: VFSStoreState) => {
    const content = draftView(draft, fileId);
    if (content) {
      content.nodes = content.nodes.filter((n: ViewNode) => !gone.has(n.elementId));
      for (const id of gone) delete content.archHidden?.[id];
      if (content.archOnly) content.archOnly = content.archOnly.filter((id) => !gone.has(id));
    }
    for (const id of doomed) delete draft.project?.nodes[id];
  };
  const label = `Delete: ${impact.name}`;
  if (file.standalone) {
    withUndo('vfs', label, fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      drop(draft);
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
        { store: 'vfs', mutate: drop },
      ],
    });
  }
  for (const id of doomed) {
    if (useWorkspaceStore.getState().openTabs.includes(id)) useWorkspaceStore.getState().closeTab(id);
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
  if (!planned.ok) return refuse(archErrorText(planned.error));

  // The old bends and anchors belonged to the old direction.
  const straighten = (draft: VFSStoreState) => {
    const drawn = draftView(draft, fileId)?.edges.find((e: ViewEdge) => e.id === viewEdgeId);
    if (!drawn) return;
    drawn.waypoints = [];
    delete drawn.sourceAnchor;
    delete drawn.targetAnchor;
  };
  const label = change === 'reverse' ? 'Reverse Relation' : 'Relink Relation';
  if (file.standalone) {
    withUndo('vfs', label, fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, planned.patch);
      straighten(draft);
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, planned.patch); } },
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
  under: { x: number; y: number } = position,
): string | null {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE') return null;
  const { standalone, localModel, content } = file as VFSFile;
  const model = standalone ? localModel : useModelStore.getState().model;
  const view = content as DiagramView | null;
  const source = view?.nodes.find((n) => n.id === sourceViewNodeId);
  const tool = ARCH_TOOLS[toolId];
  let parentId = archParentFor(view ?? undefined, toolId);
  if (!model || !source?.elementId || !tool || parentId === undefined) return null;
  // Where levels nest, a box dropped inside another is born inside it.
  if (view && isNestedArchView(view)) parentId = holderAt({ view, model }, under, tool.type) ?? parentId;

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
  if (!element.ok) return refuse(archErrorText(element.error));
  const withElement = { ...model, ...element.patch };
  const scenarioId = view?.archScenarioId;
  const link = { sourceId: source.elementId, targetId: elementId, label: '' };
  const relation = scenarioId
    ? planAddArchStep(withElement, scenarioId, relationId, link)
    : planAddArchRelation(withElement, relationId, { viewpoint, type: 'USES', ...link });
  if (!relation.ok) return refuse(archErrorText(relation.error));

  const node: ViewNode = { id: crypto.randomUUID(), elementId, x: position.x, y: position.y };
  // A block body: an Immer recipe that returns push's count would be rejected.
  const draw = (draft: VFSStoreState) => drawOn(draftView(draft, fileId), node);
  if (standalone) {
    withUndo('vfs', 'Quick Linker', fileId, (draft) => {
      const own = draftFile(draft, fileId)?.localModel;
      if (!own) return;
      commitArchPatch(own, relation.patch);
      draw(draft);
    });
  } else {
    undoTransaction({
      label: 'Quick Linker',
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) commitArchPatch(draft.model, relation.patch); } },
        { store: 'vfs', mutate: draw },
      ],
    });
  }
  if (scenarioId) useUiStore.getState().setArchStepPrompt(relationId);
  else useUiStore.getState().openArchRelationProps(relationId);
  return relationId;
}

/** Draws a new element. On a partial view it is one more of those it is for. */
function drawOn(view: DiagramView | null | undefined, node: ViewNode): void {
  view?.nodes.push(node);
  view?.archOnly?.push(node.elementId);
}
