/** Removes an actor, use case or entity from a standalone file: its model and its canvas. */
import i18n from '../../../i18n/config';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useToastStore } from '../../../store/toast.store';
import { standaloneModelOps } from '../../../store/standaloneModelOps';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';

export function deleteStandaloneElement(fileId: string, elementId: string): void {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  const model = file?.localModel;
  if (!model) return;
  const element = model.actors?.[elementId] ?? model.useCases?.[elementId] ?? model.domainEntities?.[elementId];
  if (!element) return;

  const relationIds = new Set(
    Object.values(model.relations)
      .filter((r) => r.sourceId === elementId || r.targetId === elementId)
      .map((r) => r.id),
  );
  const ops = standaloneModelOps(fileId);
  if (model.actors?.[elementId]) ops.deleteActor(elementId);
  else if (model.useCases?.[elementId]) ops.deleteUseCase(elementId);
  else ops.deleteDomainEntity(elementId);
  useVFSStore.getState().purgeElementFromAllDiagrams(elementId, relationIds);
  useToastStore.getState().show(i18n.t('toast.deletedStandalone', { name: element.name }));
}
