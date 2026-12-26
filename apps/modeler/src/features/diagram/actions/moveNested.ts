import { isDiagramView } from '../hooks/useVFSCanvasController';
import { planNestedDrag } from '../hooks/controllers/nesting';
import { boxNestingFor } from '../hooks/controllers/boxNesting';
import { undoTransaction } from '../../../core/undo/undoBridge';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import type { SemanticModel, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { draftFile } from '../../../store/draftFile';
import type { VFSStoreState } from '../../../store/project-vfs.store';

/**
 * Saves a drag that takes something into or out of a box that holds others: the
 * places on the diagram and the holders in the model, as one undo step. False
 * when no holder changes, so a plain move will do.
 */
export function moveNested(fileId: string, positions: ReadonlyMap<string, { x: number; y: number }>): boolean {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  if (!file || file.type !== 'FILE' || !isDiagramView(file.content)) return false;
  const nesting = boxNestingFor(file.diagramType);
  const model = file.standalone ? file.localModel : useModelStore.getState().model;
  if (!nesting || !model) return false;
  const plan = planNestedDrag(file.content.nodes, nesting.rules(model), positions);
  if (!plan) return false;

  const place = (draft: VFSStoreState) => {
    const node = draftFile(draft, fileId);
    if (!node || !isDiagramView(node.content)) return;
    for (const vn of node.content.nodes) {
      const to = plan.places.get(vn.id);
      if (to) Object.assign(vn, to);
    }
  };
  const hold = (target: SemanticModel) => {
    for (const [elementId, holderId] of plan.holders) nesting.hold(target, elementId, holderId);
  };

  undoTransaction({
    label: 'Move',
    scope: file.standalone ? fileId : 'global',
    mutations: file.standalone
      ? [{
          store: 'vfs',
          mutate: (draft) => {
            place(draft);
            const localModel = draftFile(draft, fileId)?.localModel;
            if (localModel) hold(localModel);
          },
        }]
      : [
          { store: 'vfs', mutate: place },
          { store: 'model', mutate: (draft) => { if (draft.model) hold(draft.model); } },
        ],
    affectedElementIds: [...positions.keys()],
  });
  return true;
}
