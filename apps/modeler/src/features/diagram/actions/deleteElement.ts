/**
 * Deletes an element from its model and from every diagram that drew it, as one
 * undo step. The canvas, the explorer and the sidebar all delete through here.
 */
import { undoTransaction } from '../../../core/undo/undoBridge';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore, type VFSStoreState } from '../../../store/project-vfs.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { draftFile } from '../../../store/draftFile';
import { elementName, relationsTouching, removalIds, removeElement } from '../../../store/modelOps/removeElement';
import type { DiagramView, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

/** Takes the deleted elements and their relations off one drawing. */
function prune(view: DiagramView, elementIds: Set<string>, relationIds: Set<string>): boolean {
  const gone = new Set(view.nodes.filter((vn) => elementIds.has(vn.elementId)).map((vn) => vn.id));
  const edges = view.edges.filter((ve) => !relationIds.has(ve.relationId));
  if (gone.size === 0 && edges.length === view.edges.length) return false;
  view.nodes = view.nodes
    .filter((vn: ViewNode) => !gone.has(vn.id))
    .map((vn) => (vn.parentPackageId && gone.has(vn.parentPackageId) ? { ...vn, parentPackageId: null } : vn));
  view.edges = edges;
  return true;
}

function pruneFiles(draft: VFSStoreState, fileIds: string[], elementIds: Set<string>, relationIds: Set<string>) {
  if (!draft.project) return;
  for (const fileId of fileIds) {
    const file = draftFile(draft, fileId);
    if (!file || !isDiagramView(file.content)) continue;
    if (!prune(file.content, elementIds, relationIds)) continue;
    file.updatedAt = Date.now();
    draft.project.updatedAt = file.updatedAt;
  }
}

/**
 * @param standaloneFileId the file whose own model holds the element; omit for the project model.
 * @returns the name of what was deleted, or null when there was no such element.
 */
export function deleteElement(elementId: string, standaloneFileId?: string): string | null {
  const project = useVFSStore.getState().project;
  const model = standaloneFileId ? getLocalModel(standaloneFileId) : useModelStore.getState().model;
  if (!project || !model) return null;
  const name = elementName(model, elementId);
  if (name === undefined) return null;

  const elementIds = removalIds(model, elementId);
  const relationIds = relationsTouching(model, elementIds);
  const label = `Delete: ${name}`;

  if (standaloneFileId) {
    undoTransaction({
      label,
      scope: standaloneFileId,
      mutations: [{
        store: 'vfs',
        mutate: (draft) => {
          const local = draftFile(draft, standaloneFileId)?.localModel;
          if (!local) return;
          removeElement(local, elementId);
          pruneFiles(draft, [standaloneFileId], elementIds, relationIds);
        },
      }],
      affectedElementIds: [elementId],
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) removeElement(draft.model, elementId); } },
        { store: 'vfs', mutate: (draft) => pruneFiles(draft, Object.keys(project.nodes), elementIds, relationIds) },
      ],
      affectedElementIds: [elementId],
    });
  }
  return name;
}
