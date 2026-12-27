/**
 * One undo step over a diagram and the model it is drawn from, wherever that
 * model lives: in the project, or in the file itself when it stands alone.
 */
import { undoTransaction } from '../core/undo/undoBridge';
import type { StoreMutation } from '../core/undo/types';
import type { DiagramView, SemanticModel, VFSFile } from '../core/domain/vfs/vfs.types';
import { draftFile, draftView } from './draftFile';
import { emptyFileModel, emptyModel } from './emptyModel';
import { useModelStore } from './model.store';
import { useVFSStore } from './project-vfs.store';

const fileOf = (fileId: string): VFSFile | undefined => {
  const node = useVFSStore.getState().project?.nodes[fileId];
  return node?.type === 'FILE' ? node : undefined;
};

/** The model a file is drawn from. */
export function modelOfFile(fileId: string): SemanticModel | null {
  const file = fileOf(fileId);
  if (!file) return null;
  return file.standalone ? file.localModel ?? null : useModelStore.getState().model;
}

export interface DiagramEdit {
  fileId: string;
  label: string;
  /** Omitted when only the drawing changes: the step then belongs to the file. */
  model?: (model: SemanticModel) => void;
  view?: (view: DiagramView) => void;
  affectedElementIds?: string[];
}

export function editDiagram({ fileId, label, model, view, affectedElementIds }: DiagramEdit): void {
  const file = fileOf(fileId);
  if (!file) return;
  const standalone = file.standalone === true;
  const domainModelId = useVFSStore.getState().project!.domainModelId;

  const onVfs: StoreMutation = {
    store: 'vfs',
    mutate: (draft) => {
      const node = draftFile(draft, fileId);
      if (!node) return;
      if (standalone && model) {
        node.localModel ??= emptyFileModel(node.name);
        model(node.localModel);
        node.localModel.updatedAt = Date.now();
      }
      const drawing = draftView(draft, fileId);
      if (drawing) view?.(drawing);
      node.updatedAt = Date.now();
      draft.project!.updatedAt = node.updatedAt;
    },
  };
  const onModel: StoreMutation[] = model && !standalone ? [{
    store: 'model',
    mutate: (draft) => {
      draft.model ??= emptyModel(undefined, domainModelId);
      model(draft.model);
      draft.model.updatedAt = Date.now();
    },
  }] : [];

  undoTransaction({
    label,
    scope: onModel.length > 0 ? 'global' : fileId,
    mutations: [...onModel, ...(view || standalone ? [onVfs] : [])],
    affectedElementIds,
  });
}
