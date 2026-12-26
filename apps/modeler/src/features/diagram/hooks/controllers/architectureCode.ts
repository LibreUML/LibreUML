/**
 * The code level of an architecture: a class diagram of the classes and
 * interfaces a component traces. It is made once from the model and is an
 * ordinary class diagram afterwards, the user's to arrange and extend.
 */
import i18n from 'i18next';
import { getViewpoint } from '../../../../core/architecture';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useToastStore } from '../../../../store/toast.store';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import type { DiagramView, SemanticModel, VFSFile, ViewEdge, ViewNode } from '../../../../core/domain/vfs/vfs.types';
import { openArchView } from './openArchView';

/** Stands for this diagram where a level is asked for (joining a standalone file). */
export const CODE_LEVEL = 'CODE';

const COLUMN = 300;
const ROW = 260;

/** Whether this kind of element is made of code that can be shown. */
export function canShowCode(element: { viewpoint: string; type: string }): boolean {
  return !!getViewpoint(element.viewpoint)?.elementTypes[element.type]?.showsCode;
}

/** The classes and interfaces an element traces that the model still has. */
export function tracedCode(model: SemanticModel, elementId: string): string[] {
  return (model.archElements?.[elementId]?.traces ?? []).filter((id) => model.classes?.[id] || model.interfaces?.[id]);
}

/** The traced boxes in rows, joined by the relations the model has among them. */
function layOut(model: SemanticModel, ids: readonly string[]): { nodes: ViewNode[]; edges: ViewEdge[] } {
  const columns = Math.ceil(Math.sqrt(ids.length));
  const nodes = ids.map((elementId, i) => ({
    id: crypto.randomUUID(),
    elementId,
    x: 40 + (i % columns) * COLUMN,
    y: 40 + Math.floor(i / columns) * ROW,
  }));
  const shown = new Set(ids);
  const edges = Object.values(model.relations ?? {})
    .filter((r) => shown.has(r.sourceId) && shown.has(r.targetId))
    .map((r) => ({ id: crypto.randomUUID(), relationId: r.id, waypoints: [], routingMode: 'straight' as const }));
  return { nodes, edges };
}

/**
 * Goes to the class diagram of a component, making it the first time. With
 * nothing traced there is nothing to draw: says how to add it and opens the
 * place where it is added.
 */
export function openComponentCode(elementId: string): void {
  const project = useVFSStore.getState().project;
  const currentId = useWorkspaceStore.getState().activeTabId;
  const current = currentId ? project?.nodes[currentId] : undefined;
  if (!project || !current || current.type !== 'FILE') return;
  // A standalone file has nowhere to put a second diagram of its own model.
  if ((current as VFSFile).standalone) {
    useUiStore.getState().openArchJoinConfirm(elementId, CODE_LEVEL);
    return;
  }
  const model = useModelStore.getState().model;
  const element = model?.archElements?.[elementId];
  if (!model || !element || !canShowCode(element)) return;

  const existing = Object.values(project.nodes).find(
    (n): n is VFSFile =>
      n.type === 'FILE' && (n as VFSFile).diagramType === 'CLASS_DIAGRAM' &&
      ((n as VFSFile).content as DiagramView | undefined)?.archCodeOf === elementId,
  );
  if (existing) {
    openArchView(existing.id);
    return;
  }

  const traced = tracedCode(model, elementId);
  if (traced.length === 0) {
    useToastStore.getState().show(i18n.t('architecture.toast.noCode'));
    useUiStore.getState().openArchElementProps(elementId);
    return;
  }

  const name = i18n.t('architecture.code.fileName', { name: element.name });
  const id = useVFSStore.getState().createFile(current.parentId, name, 'CLASS_DIAGRAM', '.luml', false, false);
  const created = useVFSStore.getState().project?.nodes[id] as VFSFile | undefined;
  const base = (created?.content ?? { diagramId: id, nodes: [], edges: [] }) as DiagramView;
  useVFSStore.getState().updateFileContent(id, { ...base, ...layOut(model, traced), archCodeOf: elementId });
  openArchView(id);
}
