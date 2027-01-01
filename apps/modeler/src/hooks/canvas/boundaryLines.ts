/** A system boundary only frames: no line leaves it, and only a note's reaches it. */
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

export const boundaryLineAllowed = (
  model: SemanticModel | null | undefined,
  sourceId: string,
  targetId: string,
  fromNote: boolean,
): boolean => !model?.systemBoundaries?.[sourceId] && (fromNote || !model?.systemBoundaries?.[targetId]);
