/**
 * The editor side of dynamic scenarios: which scenario a diagram tells, and the
 * gestures that write its steps. The rules are in core/architecture; each
 * gesture here is one undo step on whichever surface the file lives.
 */
import i18n from 'i18next';
import { standaloneModelOps } from '../../../../store/standaloneModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useUiStore } from '../../../../store/uiStore';
import { useToastStore } from '../../../../store/toast.store';
import { archErrorText } from './archErrorText';
import type { ArchScenario, ArchStep } from '../../../../core/architecture';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import type { ArchOpResult } from '../../../../store/architectureModelOps';

export const DYNAMIC_LEVEL = 'DYNAMIC';
const VIEWPOINT = 'C4';

export interface ScenarioContext {
  fileId: string;
  view: DiagramView;
  model: SemanticModel;
  scenario: ArchScenario;
}

function archFileOf(fileId: string): VFSFile | null {
  const node = useVFSStore.getState().project?.nodes[fileId];
  return node?.type === 'FILE' && (node as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM' ? (node as VFSFile) : null;
}

/** The scenario a file's diagram tells, with what it takes to change it. */
export function scenarioContext(fileId: string | null | undefined): ScenarioContext | null {
  const file = fileId ? archFileOf(fileId) : null;
  const view = file?.content as DiagramView | null | undefined;
  const model = file?.standalone ? file.localModel : useModelStore.getState().model;
  const scenario = view?.archScenarioId ? model?.archScenarios?.[view.archScenarioId] : undefined;
  return file && view && model && scenario ? { fileId: file.id, view, model, scenario } : null;
}

/** The repository operations of the surface a file works on. */
export function scenarioOps(fileId: string) {
  return archFileOf(fileId)?.standalone ? standaloneModelOps(fileId) : useModelStore.getState();
}

function report(result: ArchOpResult): boolean {
  if (!result.ok) useToastStore.getState().show(`⚠️ ${archErrorText(result.error)}`);
  return result.ok;
}

/**
 * Turns a new project file into the view of a scenario: an existing one, or a
 * new one named like the file.
 */
export function makeDynamicView(fileId: string, name: string, scenarioId?: string): void {
  let told = scenarioId;
  if (!told) {
    const made = useModelStore.getState().addArchScenario({ viewpoint: VIEWPOINT, name });
    if (!report(made) || !made.ok) return;
    told = made.id;
  }
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const base = (file?.content ?? { diagramId: fileId, nodes: [], edges: [] }) as DiagramView;
  useVFSStore.getState().updateFileContent(fileId, {
    ...base, archViewpoint: VIEWPOINT, archLevel: DYNAMIC_LEVEL, archScenarioId: told,
  });
}

/**
 * Goes to the diagram of a scenario, creating it if the project has none. A
 * standalone file is its own repository, so only its own view can be opened.
 */
export function openScenarioDiagram(scenarioId: string): void {
  const project = useVFSStore.getState().project;
  if (!project) return;
  const activeId = useWorkspaceStore.getState().activeTabId;
  const active = activeId ? (project.nodes[activeId] as VFSFile | undefined) : undefined;
  const alone = active?.standalone ? active : undefined;

  const existing = Object.values(project.nodes).find(
    (n): n is VFSFile =>
      n.type === 'FILE' &&
      (alone ? n.id === alone.id : !(n as VFSFile).standalone) &&
      ((n as VFSFile).content as DiagramView | null)?.archScenarioId === scenarioId,
  );
  if (existing) {
    useWorkspaceStore.getState().openTab(existing.id);
    return;
  }
  const scenario = useModelStore.getState().model?.archScenarios?.[scenarioId];
  if (alone || !scenario) return;
  const id = useVFSStore.getState().createFile(
    active?.parentId ?? null, scenario.name, 'ARCHITECTURE_DIAGRAM', '.luml', false, false,
  );
  makeDynamicView(id, scenario.name, scenarioId);
  useWorkspaceStore.getState().openTab(id);
}

/** A line drawn on a dynamic view is the next message; its text is asked for right away. */
export function drawStep(fileId: string, sourceElementId: string, targetElementId: string): string | null {
  const context = scenarioContext(fileId);
  if (!context) return null;
  const made = scenarioOps(fileId).addArchStep(context.scenario.id, { sourceId: sourceElementId, targetId: targetElementId, label: '' });
  if (!report(made) || !made.ok) return null;
  useUiStore.getState().setArchStepPrompt(made.id);
  return made.id;
}

export function addScenarioStep(fileId: string, step: Omit<ArchStep, 'id'>): boolean {
  const context = scenarioContext(fileId);
  return !!context && report(scenarioOps(fileId).addArchStep(context.scenario.id, step));
}

export function editScenarioStep(fileId: string, stepId: string, patch: Partial<Omit<ArchStep, 'id'>>): boolean {
  const context = scenarioContext(fileId);
  const step = context?.scenario.steps.find((s) => s.id === stepId);
  // Writing what is already there would leave an undo entry that does nothing.
  const changes = !!step && Object.entries(patch).some(([key, value]) => (step as unknown as Record<string, unknown>)[key] !== value);
  return !!context && changes && report(scenarioOps(fileId).updateArchStep(context.scenario.id, stepId, patch));
}

export function moveScenarioStep(fileId: string, stepId: string, to: number): boolean {
  const context = scenarioContext(fileId);
  if (!context) return false;
  const from = context.scenario.steps.findIndex((s) => s.id === stepId);
  if (from < 0 || to < 0 || to >= context.scenario.steps.length || to === from) return false;
  return report(scenarioOps(fileId).moveArchStep(context.scenario.id, stepId, to));
}

export function removeScenarioStep(fileId: string, stepId: string): boolean {
  const context = scenarioContext(fileId);
  return !!context && report(scenarioOps(fileId).removeArchStep(context.scenario.id, stepId));
}

/**
 * Deletes what a line of an architecture diagram stands for: a relationship, or
 * the steps of a scenario. A line that summarises inner relationships is refused.
 */
export function deleteArchLine(fileId: string, key: string): void {
  if (key.startsWith('step:')) removeStepLine(fileId, key);
  else if (key.startsWith('rel:')) scenarioOps(fileId).removeArchRelation(key.slice(4));
  else useToastStore.getState().show(`⚠️ ${i18n.t('architecture.toast.aggregatedDelete')}`);
}

/** A line of a dynamic view stands for every step one way between two elements. */
function removeStepLine(fileId: string, key: string): void {
  const context = scenarioContext(fileId);
  if (!context) return;
  const ids = context.scenario.steps.filter((s) => `step:${s.sourceId}>${s.targetId}` === key).map((s) => s.id);
  if (ids.length === 0 || !report(scenarioOps(fileId).removeArchStep(context.scenario.id, ids))) return;
  useToastStore.getState().show(i18n.t('architecture.toast.stepsDeleted', { count: ids.length }));
}

/** The fix for a step nothing backs: the static relationship, saying what the step says. */
export function createStepRelation(fileId: string, stepId: string): boolean {
  const context = scenarioContext(fileId);
  const step = context?.scenario.steps.find((s) => s.id === stepId);
  if (!context || !step) return false;
  return report(scenarioOps(fileId).addArchRelation({
    viewpoint: context.scenario.viewpoint,
    type: 'USES',
    sourceId: step.sourceId,
    targetId: step.targetId,
    label: step.label,
    ...(step.technology ? { technology: step.technology } : {}),
  }));
}
