/** Removes an actor, use case, entity or state from a standalone file: its model and its canvas. */
import i18n from '../../../i18n/config';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useToastStore } from '../../../store/toast.store';
import { standaloneModelOps } from '../../../store/standaloneModelOps';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';
import { stateVertexSubtree } from '../../../store/stateMachineModelOps';

export function deleteStandaloneElement(fileId: string, elementId: string): void {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const model = file?.localModel;
  if (!model) return;
  const element = model.actors?.[elementId] ?? model.useCases?.[elementId] ?? model.domainEntities?.[elementId]
    ?? model.stateVertices?.[elementId];
  if (!element) return;

  // A composite state takes what is inside it along.
  const removedIds = model.stateVertices?.[elementId] ? [...stateVertexSubtree(model, elementId)] : [elementId];

  const relationIds = new Set(
    Object.values(model.relations)
      .filter((r) => removedIds.includes(r.sourceId) || removedIds.includes(r.targetId))
      .map((r) => r.id),
  );
  const ops = standaloneModelOps(fileId);
  if (model.actors?.[elementId]) ops.deleteActor(elementId);
  else if (model.useCases?.[elementId]) ops.deleteUseCase(elementId);
  else if (model.stateVertices?.[elementId]) ops.deleteStateVertex(elementId);
  else ops.deleteDomainEntity(elementId);
  for (const id of removedIds) useVFSStore.getState().purgeElementFromAllDiagrams(id, relationIds);
  useToastStore.getState().show(i18n.t('toast.deletedStandalone', { name: element.name }));
}
