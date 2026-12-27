/** Puts a diagram read from a file into the project, or on its own. */
import i18n from 'i18next';
import type { DiagramType, DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { migrateModel } from '../../store/migrations/schema';
import { mergeElementsInto, useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import { ensureLocalModel } from '../../store/standaloneModelOps';
import { useToastStore } from '../../store/toast.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { mergeStandaloneModel } from '../../utils/mergeStandaloneModel';
import { type OpenMode, ensureContext, findDiagramsFolderId } from './context';

/**
 * Imports a diagram as a copy: every element gets a new id (nothing already in
 * the workspace is touched), and the diagram keeps its type and layout.
 */
export function injectDiagram(
  view: DiagramView,
  partialModel: SemanticModel,
  name: string,
  diagramType: DiagramType,
  mode: OpenMode,
): void {
  ensureContext(mode, name);
  const standalone = mode === 'standalone';
  migrateModel(partialModel, [view]);
  const target = standalone ? undefined : useModelStore.getState().model ?? undefined;
  const { elements, packageNames, view: remapped } = mergeStandaloneModel(partialModel, view, undefined, target);
  const parentId = standalone ? null : findDiagramsFolderId();
  const fileId = useVFSStore.getState().createFile(parentId, name, diagramType, '.luml', false, standalone);

  if (standalone) {
    ensureLocalModel(fileId);
    useVFSStore.getState().updateLocalModel(fileId, (model) => mergeElementsInto(model, elements, packageNames));
  } else {
    useModelStore.getState().mergeModelElements(elements, packageNames);
  }

  useVFSStore.getState().updateFileContent(fileId, { ...remapped!, diagramId: fileId });
  useWorkspaceStore.getState().openTab(fileId);
  useToastStore.getState().show(i18n.t(standalone ? 'toast.openedStandalone' : 'toast.imported', { name }));
}

const GRID = 250;

/** A class diagram from a source that says nothing useful about positions, laid out in a grid. */
export async function injectDiagramIntoVFS(
  view: DiagramView,
  partialModel: SemanticModel,
  name: string,
  mode: OpenMode,
): Promise<void> {
  const loose = view.nodes.filter((n) => !n.parentPackageId);
  const columns = Math.ceil(Math.sqrt(loose.length));
  const place = new Map(loose.map((n, i) => [n.id, {
    x: 100 + (i % columns) * GRID, y: 100 + Math.floor(i / columns) * GRID,
  }]));
  const nodes = view.nodes.map((n) => ({ ...n, ...place.get(n.id) }));
  injectDiagram({ ...view, nodes }, partialModel, name, 'CLASS_DIAGRAM', mode);
}
