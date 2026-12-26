/**
 * What the delete key does to the selected nodes. Most are only taken off the
 * diagram; lanes, ER attribute ovals and architecture views need more care.
 */
import {
  isActivityPartitionViewModel,
  isErAttributeViewModel,
  type ActivityPartitionViewModel,
} from '../../../adapters/view-models/node.view-model';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { applyDeleteErAttribute } from '../../../store/erModelOps';
import type { DiagramView } from '../../../core/domain/vfs/vfs.types';
import type { KonvaNodeChange } from '../../../canvas/types/canvas.types';
import type { KonvaCanvasControllerResult } from '../../../canvas/hooks/useKonvaCanvasController';
import { saveErElementProps } from '../hooks/controllers/erCommands';
import { hideFromDiagram } from '../hooks/controllers/architectureDiagram';

export function deleteSelectedNodes({
  nodeIds, shapes, diagramView, diagramType, removeFromDiagram,
}: {
  nodeIds: string[];
  shapes: KonvaCanvasControllerResult['shapes'];
  diagramView: DiagramView | null | undefined;
  diagramType: string | undefined;
  removeFromDiagram: (changes: KonvaNodeChange[]) => void;
}): void {
  // A lane isn't a plain ViewNode removal: the generic path clears
  // children's parentPackageId but never re-derives the row's x, which
  // would leave a gap where the deleted lane used to be. Route it through
  // its own onDelete (model cleanup + reparent + relayout) instead.
  const rest: string[] = [];
  for (const id of nodeIds) {
    const shape = shapes.find((s) => s.id === id);
    if (shape && isActivityPartitionViewModel(shape.data)) {
      (shape.data as ActivityPartitionViewModel).onDelete?.();
    } else {
      rest.push(id);
    }
  }
  // ER: a selection made only of attribute ovals deletes the attributes (an
  // oval removed just from the view would come back). Mixed selections keep
  // the usual "remove from diagram".
  const onlyOvals = rest.length > 0 && rest.every((id) => {
    const data = shapes.find((s) => s.id === id)?.data;
    return !!data && isErAttributeViewModel(data);
  });
  const tabId = useWorkspaceStore.getState().activeTabId;
  if (onlyOvals && tabId) {
    // One undo step however many ovals were selected.
    const attributeIds = rest
      .map((id) => diagramView?.nodes.find((n) => n.id === id)?.elementId)
      .filter((id): id is string => !!id);
    saveErElementProps(tabId, 'Delete Attribute', (model) => {
      attributeIds.forEach((id) => applyDeleteErAttribute(model, id));
    });
  } else if (rest.length > 0 && tabId && diagramType === 'ARCHITECTURE_DIAGRAM') {
    // Off this diagram only, and one undo step however many were selected.
    hideFromDiagram(tabId, rest);
  } else if (rest.length > 0) {
    removeFromDiagram(rest.map((id): KonvaNodeChange => ({ type: 'remove', id })));
  }
}
