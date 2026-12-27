/**
 * A class dragged from an explorer onto an object diagram becomes an object of
 * that class.
 */
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { applyCreateObject, instanceName } from '../../../store/objectModelOps';
import { draftFile } from '../../../store/draftFile';
import { undoTransaction, withUndo } from '../../../core/undo/undoBridge';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';

/**
 * 'created' or 'refused' (a classifier with no instances of its own); null when
 * the drag is something else and is for someone else to handle.
 */
export function dropAsObject(
  fileId: string,
  elementId: string,
  point: { x: number; y: number },
): 'created' | 'refused' | null {
  const file = useVFSStore.getState().project?.nodes[fileId];
  if (!file || file.type !== 'FILE' || (file as VFSFile).diagramType !== 'OBJECT_DIAGRAM') return null;
  const standalone = (file as VFSFile).standalone === true;
  const model = standalone ? getLocalModel(fileId) : useModelStore.getState().model;
  if (!model) return null;

  const classifier = model.classes[elementId];
  if (!classifier) return model.interfaces[elementId] || model.enums[elementId] ? 'refused' : null;
  if (classifier.isAbstract) return 'refused';

  const objectId = crypto.randomUUID();
  const name = instanceName(model, elementId);
  const viewNode = { id: crypto.randomUUID(), elementId: objectId, x: point.x - 65, y: point.y - 16 };
  const label = `Create Object: ${name}`;

  if (standalone) {
    withUndo('vfs', label, fileId, (draft) => {
      const node = draftFile(draft, fileId);
      if (!node?.localModel || !isDiagramView(node.content)) return;
      applyCreateObject(node.localModel, objectId, { name, classifierId: elementId });
      node.content.nodes.push(viewNode);
    });
  } else {
    undoTransaction({
      label,
      scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft) => {
            if (draft.model) applyCreateObject(draft.model, objectId, { name, classifierId: elementId });
          },
        },
        {
          store: 'vfs',
          mutate: (draft) => {
            const node = draft.project?.nodes[fileId];
            if (node?.type === 'FILE' && isDiagramView(node.content)) node.content.nodes.push(viewNode);
          },
        },
      ],
    });
  }
  return 'created';
}
