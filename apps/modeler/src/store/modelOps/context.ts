/**
 * What an operation needs from the store that owns the model. The project model
 * and a standalone file's model differ only in these two functions; everything
 * an operation does to the model is written once, in this folder.
 */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

export interface OpsContext {
  /** Applies a change as one undo step of whoever owns the model. */
  commit(label: string, apply: (model: SemanticModel) => void): void;
  /** The model as it stands, for labels and for decisions taken before committing. */
  read(): SemanticModel | null;
}

export const newId = () => crypto.randomUUID();

/** Stamps the model as changed. */
export function touch(model: SemanticModel): void {
  model.updatedAt = Date.now();
}
