import { isDiagramView } from '../hooks/useVFSCanvasController';
import { planStateDrag } from '../hooks/controllers/stateNesting';
import { undoTransaction } from '../../../core/undo/undoBridge';
import { applySetStateParent } from '../../../store/stateMachineModelOps';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import type { SemanticModel, VFSFile } from '../../../core/domain/vfs/vfs.types';

/**
 * Saves a drag on a state machine diagram that takes something into or out of a
 * composite state: the places on the diagram and the holders in the model, as
 * one undo step. False when no holder changes, so a plain move will do.
 */
export function moveStates(fileId: string, positions: ReadonlyMap<string, { x: number; y: number }>): boolean {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  if (!file || file.type !== 'FILE' || file.diagramType !== 'STATE_MACHINE_DIAGRAM' || !isDiagramView(file.content)) {
    return false;
  }
  const model = file.standalone ? file.localModel : useModelStore.getState().model;
  if (!model) return false;
  const plan = planStateDrag(file.content.nodes, model, positions);
  if (!plan) return false;

  const place = (draft: any) => {
    const node = draft.project?.nodes[fileId];
    if (!node || !isDiagramView(node.content)) return;
    for (const vn of node.content.nodes) {
      const to = plan.places.get(vn.id);
      if (to) Object.assign(vn, to);
    }
  };
  const hold = (target: SemanticModel) => {
    for (const [elementId, holderId] of plan.holders) applySetStateParent(target, elementId, holderId);
  };

  undoTransaction({
    label: 'Move State',
    scope: file.standalone ? fileId : 'global',
    mutations: file.standalone
      ? [{
          store: 'vfs',
          mutate: (draft: any) => {
            place(draft);
            const localModel = draft.project?.nodes[fileId]?.localModel;
            if (localModel) hold(localModel);
          },
        }]
      : [
          { store: 'vfs', mutate: place },
          { store: 'model', mutate: (draft: any) => { if (draft.model) hold(draft.model); } },
        ],
    affectedElementIds: [...positions.keys()],
  });
  return true;
}
