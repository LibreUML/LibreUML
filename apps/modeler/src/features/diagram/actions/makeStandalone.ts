/**
 * Takes a diagram out of the project: the file gets its own copy of everything
 * it draws, whatever the kind of diagram, and the project keeps the originals.
 */
import i18n from 'i18next';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { draftFile } from '../../../store/draftFile';
import { emptyFileModel } from '../../../store/emptyModel';
import { mergeElementsInto, useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useToastStore } from '../../../store/toast.store';
import { extractDiagramModel } from '../../../utils/extractDiagramModel';
import { mergeStandaloneModel } from '../../../utils/mergeStandaloneModel';
import { isDiagramView } from '../hooks/useVFSCanvasController';

export function makeStandalone(fileId: string): boolean {
  const file = useVFSStore.getState().project?.nodes[fileId] as VFSFile | undefined;
  if (!file || file.type !== 'FILE' || file.standalone) return false;

  const own = emptyFileModel(file.name);
  let content = file.content;
  let copied = 0;
  const model = useModelStore.getState().model;
  if (model && isDiagramView(file.content)) {
    const drawn = file.content as DiagramView;
    const { elements, packageNames, view } = mergeStandaloneModel(extractDiagramModel(drawn, model), drawn);
    mergeElementsInto(own, elements, packageNames);
    content = view!;
    copied = new Set(drawn.nodes.map((n) => n.elementId).filter(Boolean)).size;
  }

  undoTransaction({
    label: 'Make Standalone',
    scope: 'global',
    mutations: [{
      store: 'vfs',
      mutate: (draft) => {
        const node = draftFile(draft, fileId);
        if (!node) return;
        node.standalone = true;
        node.localModel = own;
        node.content = content;
        node.updatedAt = Date.now();
      },
    }],
  });
  useToastStore.getState().show(copied > 0
    ? i18n.t('toast.forked', { name: file.name, count: copied })
    : i18n.t('toast.nowStandalone', { name: file.name }));
  return true;
}
