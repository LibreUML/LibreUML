/**
 * An activity node that belongs to another one (a pin of an action, an
 * expansion node of a region) has no palette tool: it is created from its
 * owner's menu, with its place on the diagram, as one undo step.
 */
import { applyCreateActivityNode, getOrCreateActivityId } from '../../../store/activityModelOps';
import type { StoreMutation } from '../../../core/undo/types';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { ActivityNodeKind, IRActivityNode, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../hooks/useVFSCanvasController';
import { draftFile } from '../../../store/draftFile';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

export interface OwnedActivityNodeInput {
  fileId: string;
  isStandalone: boolean;
  label: string;
  activityType: ActivityNodeKind;
  owner: Pick<IRActivityNode, 'ownerActionId'> | Pick<IRActivityNode, 'ownerRegionId'>;
  position: { x: number; y: number };
  /** The diagram's nodes: they say which activity this diagram draws. */
  viewNodes: readonly ViewNode[];
}

export function addOwnedActivityNode({
  fileId, isStandalone, label, activityType, owner, position, viewNodes,
}: OwnedActivityNodeInput): string {
  const nodeId = crypto.randomUUID();
  const viewNode: ViewNode = { id: crypto.randomUUID(), elementId: nodeId, ...position };

  const create = (model: SemanticModel) => {
    const activityId = getOrCreateActivityId(model, viewNodes, 'Activity');
    applyCreateActivityNode(model, nodeId, { activityType, activityId, name: '', ...owner });
  };

  undoTransaction({
    label,
    scope: isStandalone ? fileId : 'global',
    mutations: [
      // The project model is its own store; a standalone file carries its model.
      ...(isStandalone ? [] : [{
        store: 'model',
        mutate: (draft) => {
          if (draft.model) create(draft.model);
        },
      }] satisfies StoreMutation[]),
      {
        store: 'vfs',
        mutate: (draft) => {
          const file = draftFile(draft, fileId);
          if (!file || !isDiagramView(file.content)) return;
          if (isStandalone) {
            if (!file.localModel) return;
            create(file.localModel);
          }
          file.content.nodes = [...file.content.nodes, viewNode];
        },
      },
    ],
  });
  return nodeId;
}
