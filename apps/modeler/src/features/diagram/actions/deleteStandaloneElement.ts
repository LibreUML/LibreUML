/** Removes an actor, use case, entity, state, node or artifact from a standalone file: model and canvas. */
import i18n from '../../../i18n/config';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useToastStore } from '../../../store/toast.store';
import { standaloneModelOps } from '../../../store/standaloneModelOps';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';
import { heldElement } from '../hooks/controllers/boxNesting';

export function deleteStandaloneElement(fileId: string, elementId: string): void {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const model = file?.localModel;
  if (!model) return;
  const held = heldElement(model, elementId);
  const element = model.actors?.[elementId] ?? model.useCases?.[elementId] ?? model.domainEntities?.[elementId] ?? held;
  if (!element) return;

  // A composite state or a node takes what is inside it along.
  const removedIds = held ? [...held.removed] : [elementId];

  const relationIds = new Set(
    Object.values(model.relations)
      .filter((r) => removedIds.includes(r.sourceId) || removedIds.includes(r.targetId))
      .map((r) => r.id),
  );
  const ops = standaloneModelOps(fileId);
  if (model.actors?.[elementId]) ops.deleteActor(elementId);
  else if (model.useCases?.[elementId]) ops.deleteUseCase(elementId);
  else if (model.stateVertices?.[elementId]) ops.deleteStateVertex(elementId);
  else if (held) ops.deleteDeploymentElement(elementId);
  else ops.deleteDomainEntity(elementId);
  for (const id of removedIds) useVFSStore.getState().purgeElementFromAllDiagrams(id, relationIds);
  useToastStore.getState().show(i18n.t('toast.deletedStandalone', { name: element.name }));
}
