/**
 * What a change to a model implies, applied in the same undo step: whichever
 * command renamed a class, the types that name it and the lanes titled after it
 * follow; whichever moved something to another package, that package exists and
 * the diagrams that drew it in the old one stop doing so.
 */
import type { DiagramView, SemanticModel, VFSFile } from '../domain/vfs/vfs.types';
import { syncPackages, touchesPackages } from '../domain/vfs/packages';
import { misplaced, settleView } from '../domain/vfs/packageViews';
import { syncTypeReferences, touchesTypes } from '../domain/vfs/typeReferences';
import { syncLaneTitles, touchesLaneTitles } from '../domain/vfs/laneTitles';
import type { StoreKey } from './types';

type ModelState = { model?: SemanticModel | null };
type FilesState = { project?: { nodes: Record<string, unknown> } | null };

const fileIn = (state: unknown, id: string) => (state as FilesState).project?.nodes[id] as VFSFile | undefined;
const localModel = (file: VFSFile | undefined) => file?.localModel as SemanticModel | undefined;
const drawingOf = (file: VFSFile | undefined): DiagramView | undefined => {
  const content = file?.content;
  return content && typeof content === 'object' && 'nodes' in content ? content as DiagramView : undefined;
};

/** `draft` hands out the model to write on, only when there is something to write. */
function derive(old: SemanticModel | null | undefined, model: SemanticModel, draft: () => SemanticModel): void {
  if (old === model) return;
  if (touchesTypes(old, model)) syncTypeReferences(old, draft());
  if (touchesLaneTitles(old, model)) syncLaneTitles(old, draft());
  if (touchesPackages(old, model)) syncPackages(draft());
}

export function applyDerivedChanges(store: StoreKey, before: unknown, next: unknown, draft: unknown): void {
  if (store === 'model') {
    const model = (next as ModelState).model;
    if (model) derive((before as ModelState).model, model, () => (draft as ModelState).model!);
    return;
  }
  // A loose file carries its own model.
  for (const id of Object.keys((next as FilesState).project?.nodes ?? {})) {
    const file = fileIn(next, id);
    const model = localModel(file);
    const old = localModel(fileIn(before, id));
    if (!model || model === old) continue;
    derive(old, model, () => localModel(fileIn(draft, id))!);
    const drawing = drawingOf(file);
    if (drawing && touchesPackages(old, model) && misplaced(drawing.nodes, model).length > 0) {
      settleView(drawingOf(fileIn(draft, id))!.nodes, model);
    }
  }
}

/** The files of the project whose drawing a change to its model leaves behind. */
export function filesToSettle(before: unknown, next: unknown, files: unknown): string[] {
  const old = (before as ModelState).model;
  const model = (next as ModelState).model;
  if (!model || model === old || !touchesPackages(old, model)) return [];
  return Object.keys((files as FilesState).project?.nodes ?? {}).filter((id) => {
    const file = fileIn(files, id);
    const drawing = file?.standalone ? undefined : drawingOf(file);
    return !!drawing && misplaced(drawing.nodes, model).length > 0;
  });
}

export function settleFiles(draft: unknown, ids: string[], next: unknown): void {
  for (const id of ids) settleView(drawingOf(fileIn(draft, id))!.nodes, (next as ModelState).model!);
}
