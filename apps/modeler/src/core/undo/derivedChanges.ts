/**
 * What a change to a model implies, applied in the same undo step: whichever
 * command renamed a class, the types that name it follow.
 */
import type { SemanticModel, VFSFile } from '../domain/vfs/vfs.types';
import { syncTypeReferences, touchesTypes } from '../domain/vfs/typeReferences';
import type { StoreKey } from './types';

type ModelState = { model?: SemanticModel | null };
type FilesState = { project?: { nodes: Record<string, unknown> } | null };

const localModel = (node: unknown) => (node as VFSFile | undefined)?.localModel as SemanticModel | undefined;

export function applyDerivedChanges(store: StoreKey, before: unknown, next: unknown, draft: unknown): void {
  if (store === 'model') {
    const old = (before as ModelState).model;
    const model = (next as ModelState).model;
    if (model && old !== model && touchesTypes(old, model)) syncTypeReferences(old, (draft as ModelState).model!);
    return;
  }
  // A loose file carries its own model.
  const nodes = (next as FilesState).project?.nodes;
  for (const [id, node] of Object.entries(nodes ?? {})) {
    const model = localModel(node);
    if (!model) continue;
    const old = localModel((before as FilesState).project?.nodes[id]);
    if (old !== model && touchesTypes(old, model)) {
      syncTypeReferences(old, localModel((draft as FilesState).project!.nodes[id])!);
    }
  }
}
