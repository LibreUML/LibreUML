/**
 * How the views of one architecture relate: what each is called, what is above
 * it, and how they group by system. Each view stays a file of its own; this is
 * what makes them read as one document. Pure — it reads files and the model.
 */
import i18n from 'i18next';
import type { ArchElement } from '../../../../core/architecture';
import type { DiagramView, SemanticModel, VFSFile, VFSFolder } from '../../../../core/domain/vfs/vfs.types';

export type ViewLevel = 'CONTEXT' | 'SYSTEM_CONTEXT' | 'CONTAINER' | 'COMPONENT' | 'CODE' | 'DYNAMIC' | 'DEPLOYMENT';

export interface ArchViewRef {
  file: VFSFile;
  level: ViewLevel;
  /** The element it opens. Absent on the landscape and on a scenario. */
  scopeId?: string;
  scenarioId?: string;
  /** It shows part of its level (see `DiagramView.archOnly`). */
  partial?: boolean;
}

type Nodes = Record<string, VFSFolder | VFSFile>;

const contentOf = (file: VFSFile) => (file.content ?? {}) as Partial<DiagramView>;

/** What a file of the project shows of the architecture, or null when nothing. */
export function archViewOf(node: VFSFolder | VFSFile | undefined): ArchViewRef | null {
  if (!node || node.type !== 'FILE') return null;
  const file = node as VFSFile;
  // A file with a model of its own shares nothing with these.
  if (file.standalone || file.isExternal) return null;
  const view = contentOf(file);
  if (file.diagramType === 'ARCHITECTURE_DIAGRAM') {
    if (view.archScenarioId) return { file, level: 'DYNAMIC', scenarioId: view.archScenarioId };
    return {
      file, level: (view.archLevel ?? 'CONTEXT') as ViewLevel, scopeId: view.archScopeId, ...(view.archOnly ? { partial: true } : {}),
    };
  }
  return file.diagramType === 'CLASS_DIAGRAM' && view.archCodeOf ? { file, level: 'CODE', scopeId: view.archCodeOf } : null;
}

/** Every view of the project, oldest first. */
export function archViews(nodes: Nodes): ArchViewRef[] {
  return Object.values(nodes)
    .flatMap((n) => archViewOf(n) ?? [])
    .sort((a, b) => a.file.createdAt - b.file.createdAt || a.file.name.localeCompare(b.file.name));
}

// ── Names ────────────────────────────────────────────────────────────────────

/** A partial view is named after what it is about: `Shop · Web, Payments +2`. */
export function partialViewName(view: Pick<DiagramView, 'archOnly' | 'archScopeId'>, model: SemanticModel): string | null {
  const names = (view.archOnly ?? []).flatMap((id) => model.archElements?.[id]?.name ?? []);
  if (names.length === 0) return null;
  const about = names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
  const scope = view.archScopeId ? model.archElements?.[view.archScopeId]?.name : undefined;
  return scope ? `${scope} · ${about}` : about;
}

/** The name a view takes from what it shows; null for one only its author names. */
export function derivedViewName(ref: ArchViewRef, model: SemanticModel): string | null {
  if (ref.partial) return partialViewName(contentOf(ref.file), model);
  if (ref.level === 'DYNAMIC') return model.archScenarios?.[ref.scenarioId!]?.name ?? null;
  if (ref.level === 'CONTEXT') return null;
  const element = ref.scopeId ? model.archElements?.[ref.scopeId] : undefined;
  if (!element) return null;
  return ref.level === 'CODE'
    ? i18n.t('architecture.code.fileName', { name: element.name })
    : `${element.name} · ${i18n.t(`architecture.level.${ref.level}`)}`;
}

/** Views made before names were tracked: recognised by how the app named them. */
function namedByApp(ref: ArchViewRef): boolean {
  if (ref.level === 'CONTEXT' || ref.level === 'DYNAMIC') return false;
  return ['es', 'en'].some((lng) => {
    const t = i18n.getFixedT(lng);
    const suffix = ref.level === 'CODE'
      ? t('architecture.code.fileName', { name: '' })
      : ` · ${t(`architecture.level.${ref.level}`)}`;
    return ref.file.name.endsWith(suffix);
  });
}

export interface ViewRename {
  fileId: string;
  name: string;
}

/**
 * The views whose name has to catch up with the model. One follows while it
 * still has the name the app gave it; renaming it by hand ends that.
 */
export function planViewRenames(nodes: Nodes, model: SemanticModel): ViewRename[] {
  return archViews(nodes).flatMap((ref) => {
    const name = derivedViewName(ref, model);
    if (!name) return [];
    const given = contentOf(ref.file).archAutoName;
    const follows = given !== undefined ? given === ref.file.name : ref.file.name === name || namedByApp(ref);
    return follows && (ref.file.name !== name || given !== name) ? [{ fileId: ref.file.id, name }] : [];
  });
}

/** What a partial view repeats of the view of its whole level, if the project has one. */
export function drawnOnWholeLevel(nodes: Nodes, file: VFSFile): Set<string> {
  const ref = archViewOf(file);
  const whole = ref?.partial ? archViews(nodes).find((v) => !v.partial && v.level === ref.level && v.scopeId === ref.scopeId) : undefined;
  return new Set(whole ? (contentOf(whole.file).nodes ?? []).map((n) => n.elementId) : []);
}

/** A partial view's name where its scope has just been said. */
function shortPartName(ref: ArchViewRef, model: SemanticModel): string {
  const scope = ref.scopeId ? model.archElements?.[ref.scopeId]?.name : undefined;
  const automatic = derivedViewName(ref, model) === ref.file.name;
  return scope && automatic ? ref.file.name.slice(scope.length + ' · '.length) : ref.file.name;
}

// ── Path ─────────────────────────────────────────────────────────────────────

/** The element and its owners, outermost first: system, container, component. */
function lineage(model: SemanticModel, elementId: string | undefined): ArchElement[] {
  const chain: ArchElement[] = [];
  let element = elementId ? model.archElements?.[elementId] : undefined;
  while (element && !chain.includes(element)) {
    chain.unshift(element);
    element = element.parentId ? model.archElements?.[element.parentId] : undefined;
  }
  return chain;
}

export interface PathStep {
  key: string;
  label: string;
  level: ViewLevel;
  elementId?: string;
  /** The view it leads to; absent when going there would create it. */
  fileId?: string;
  current: boolean;
}

/** From the landscape down to the view in front, each step a view of its own. */
export function archPath(nodes: Nodes, model: SemanticModel, fileId: string): PathStep[] {
  const views = archViews(nodes);
  const here = views.find((v) => v.file.id === fileId);
  if (!here) return [];

  const landscape = here.level === 'CONTEXT' && !here.partial ? here : views.find((v) => v.level === 'CONTEXT' && !v.partial);
  const steps: PathStep[] = landscape
    ? [{ key: 'landscape', label: landscape.file.name, level: 'CONTEXT', fileId: landscape.file.id, current: landscape === here }]
    : [];
  // A partial view is a step below the level it takes part of.
  const label = here.partial ? shortPartName(here, model) : here.file.name;
  const last: PathStep = { key: here.file.id, label, level: here.level, fileId: here.file.id, current: true };
  if (here.level === 'CONTEXT') return here.partial ? [...steps, last] : steps;

  const chain = lineage(model, here.scopeId);
  const levels: { element: ArchElement; level: ViewLevel }[] = [];
  const [system, container, component] = chain;
  if (here.level !== 'DYNAMIC' && here.level !== 'DEPLOYMENT' && system) {
    levels.push({ element: system, level: 'SYSTEM_CONTEXT' });
    if (here.level !== 'SYSTEM_CONTEXT') levels.push({ element: system, level: 'CONTAINER' });
    if ((here.level === 'COMPONENT' || here.level === 'CODE') && container) levels.push({ element: container, level: 'COMPONENT' });
    if (here.level === 'CODE' && component) levels.push({ element: component, level: 'CODE' });
  }
  if (levels.length === 0) {
    return [...steps, last];
  }

  let named: string | undefined;
  for (const { element, level } of levels) {
    const existing = level === here.level && element.id === here.scopeId && !here.partial
      ? here
      : views.find((v) => v.level === level && v.scopeId === element.id && !v.partial);
    const levelName = level === 'CODE' ? '' : i18n.t(`architecture.level.${level}`);
    // The element is named once; the steps that stay on it say only the level.
    const label = level === 'CODE'
      ? i18n.t('architecture.code.fileName', { name: element.name })
      : element.id === named ? levelName : `${element.name} · ${levelName}`;
    named = element.id;
    steps.push({ key: `${level}:${element.id}`, label, level, elementId: element.id, fileId: existing?.file.id, current: existing === here });
  }
  return here.partial ? [...steps, last] : steps;
}

// ── Tree ─────────────────────────────────────────────────────────────────────

export interface TreeRow {
  file: VFSFile;
  label: string;
}

export interface TreeGroup {
  id: string;
  name: string;
  rows: TreeRow[];
  groups: TreeGroup[];
}

export interface ArchTree {
  /** The landscapes, above every system. */
  top: TreeRow[];
  systems: TreeGroup[];
  /** Deployments, scenarios across systems and views left without their subject. */
  bottom: TreeRow[];
}

/** The one system of ours a scenario happens in, if there is just one. */
function scenarioSystem(model: SemanticModel, scenarioId: string): ArchElement | undefined {
  const ours = new Set<ArchElement>();
  for (const step of model.archScenarios?.[scenarioId]?.steps ?? []) {
    for (const id of [step.sourceId, step.targetId]) {
      const [system] = lineage(model, id);
      if (system?.type === 'SYSTEM' && !system.external) ours.add(system);
    }
  }
  return ours.size === 1 ? [...ours][0] : undefined;
}

const LEVEL_ORDER: ViewLevel[] = ['SYSTEM_CONTEXT', 'CONTAINER', 'COMPONENT', 'CODE', 'DYNAMIC'];

export function archTree(nodes: Nodes, model: SemanticModel): ArchTree {
  const tree: ArchTree = { top: [], systems: [], bottom: [] };
  const groupOf = (list: TreeGroup[], element: ArchElement) => {
    let group = list.find((g) => g.id === element.id);
    if (!group) list.push((group = { id: element.id, name: element.name, rows: [], groups: [] }));
    return group;
  };
  /** Under its system a view needs only say its level, unless it was renamed. */
  const short = (ref: ArchViewRef, element: ArchElement | undefined) => {
    if (ref.partial) return shortPartName(ref, model);
    if (derivedViewName(ref, model) !== ref.file.name) return ref.file.name;
    if (ref.level === 'DYNAMIC') return ref.file.name;
    if (ref.level === 'CODE') return i18n.t('architecture.tree.code', { name: element?.name });
    return i18n.t(`architecture.level.${ref.level}`);
  };

  const views = archViews(nodes).sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  for (const ref of views) {
    if (ref.level === 'CONTEXT') {
      tree.top.push({ file: ref.file, label: ref.file.name });
      continue;
    }
    if (ref.level === 'DYNAMIC') {
      const system = scenarioSystem(model, ref.scenarioId!);
      if (system) groupOf(tree.systems, system).rows.push({ file: ref.file, label: ref.file.name });
      else tree.bottom.push({ file: ref.file, label: ref.file.name });
      continue;
    }
    const [system, container] = lineage(model, ref.scopeId);
    if (ref.level === 'DEPLOYMENT' || system?.type !== 'SYSTEM') {
      tree.bottom.push({ file: ref.file, label: ref.file.name });
      continue;
    }
    const group = groupOf(tree.systems, system);
    const inContainer = (ref.level === 'COMPONENT' || ref.level === 'CODE') && container;
    const row = { file: ref.file, label: short(ref, model.archElements?.[ref.scopeId!]) };
    (inContainer ? groupOf(group.groups, container) : group).rows.push(row);
  }

  const byName = (a: TreeGroup, b: TreeGroup) => a.name.localeCompare(b.name);
  tree.systems.sort(byName).forEach((s) => s.groups.sort(byName));
  return tree;
}
