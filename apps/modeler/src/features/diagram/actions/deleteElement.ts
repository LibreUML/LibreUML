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
import { reparentViewNode } from '../../../core/domain/vfs/packageViews';
import type { DiagramView } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

/** Takes the deleted elements and their relations off one drawing. What they held stays where it was. */
function prune(view: DiagramView, elementIds: Set<string>, relationIds: Set<string>): boolean {
  const gone = new Set(view.nodes.filter((vn) => elementIds.has(vn.elementId)).map((vn) => vn.id));
  const edges = view.edges.filter((ve) => !relationIds.has(ve.relationId));
  if (gone.size === 0 && edges.length === view.edges.length) return false;
  for (const vn of view.nodes) {
    if (!gone.has(vn.id) && vn.parentPackageId && gone.has(vn.parentPackageId)) reparentViewNode(view.nodes, vn.id, null);
  }
  view.nodes = view.nodes.filter((vn) => !gone.has(vn.id));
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
 * Deletes several elements at once.
 * @param standaloneFileId the file whose own model holds them; omit for the project model.
 */
export function deleteElements(ids: string[], label: string, standaloneFileId?: string): boolean {
  const project = useVFSStore.getState().project;
  const model = standaloneFileId ? getLocalModel(standaloneFileId) : useModelStore.getState().model;
  if (!project || !model) return false;
  const elementIds = new Set(ids.flatMap((id) => [...removalIds(model, id)]));
  const relationIds = relationsTouching(model, elementIds);

  if (standaloneFileId) {
    undoTransaction({
      label,
      scope: standaloneFileId,
      mutations: [{
        store: 'vfs',
        mutate: (draft) => {
          const local = draftFile(draft, standaloneFileId)?.localModel;
          if (!local) return;
          ids.forEach((id) => removeElement(local, id));
          pruneFiles(draft, [standaloneFileId], elementIds, relationIds);
        },
      }],
      affectedElementIds: ids,
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        { store: 'model', mutate: (draft) => { if (draft.model) ids.forEach((id) => removeElement(draft.model!, id)); } },
        { store: 'vfs', mutate: (draft) => pruneFiles(draft, Object.keys(project.nodes), elementIds, relationIds) },
      ],
      affectedElementIds: ids,
    });
  }
  return true;
}

/** @returns the name of what was deleted, or null when there was no such element. */
export function deleteElement(elementId: string, standaloneFileId?: string): string | null {
  const model = standaloneFileId ? getLocalModel(standaloneFileId) : useModelStore.getState().model;
  const name = model ? elementName(model, elementId) : undefined;
  if (name === undefined) return null;
  return deleteElements([elementId], `Delete: ${name}`, standaloneFileId) ? name : null;
}
