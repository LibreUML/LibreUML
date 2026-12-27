/**
 * What a change to a model implies, applied in the same undo step: whichever
 * command renamed a class, the types that name it and the lanes titled after it
 * follow.
 */
import type { SemanticModel, VFSFile } from '../domain/vfs/vfs.types';
import { syncTypeReferences, touchesTypes } from '../domain/vfs/typeReferences';
import { syncLaneTitles, touchesLaneTitles } from '../domain/vfs/laneTitles';
import type { StoreKey } from './types';

type ModelState = { model?: SemanticModel | null };
type FilesState = { project?: { nodes: Record<string, unknown> } | null };

const localModel = (node: unknown) => (node as VFSFile | undefined)?.localModel as SemanticModel | undefined;

/** `draft` hands out the model to write on, only when there is something to write. */
function derive(old: SemanticModel | null | undefined, model: SemanticModel, draft: () => SemanticModel): void {
  if (old === model) return;
  if (touchesTypes(old, model)) syncTypeReferences(old, draft());
  if (touchesLaneTitles(old, model)) syncLaneTitles(old, draft());
}

export function applyDerivedChanges(store: StoreKey, before: unknown, next: unknown, draft: unknown): void {
  if (store === 'model') {
    const model = (next as ModelState).model;
    if (model) derive((before as ModelState).model, model, () => (draft as ModelState).model!);
    return;
  }
  // A loose file carries its own model.
  const nodes = (next as FilesState).project?.nodes;
  for (const [id, node] of Object.entries(nodes ?? {})) {
    const model = localModel(node);
    if (!model) continue;
    const old = localModel((before as FilesState).project?.nodes[id]);
    derive(old, model, () => localModel((draft as FilesState).project!.nodes[id])!);
  }
}
