/**
 * The register's problems, as rows of the Problems panel. Clicking one opens
 * the decision it is about.
 */
import { validateRegister } from '../../core/decisions';
import type { DecisionLink } from '../../core/decisions';
import type { SemanticModel, VFSFile, VFSFolder } from '../../core/domain/vfs/vfs.types';
import { readRegister } from '../../store/decisionOps';
import { useUiStore } from '../../store/uiStore';
import { MODEL_ELEMENT_COLLECTIONS } from '../../utils/mergeStandaloneModel';
import type { Problem } from '../diagram/hooks/useProjectProblems';

/** Whether a link still points at something. Nameless elements count too. */
function linkExists(
  model: SemanticModel,
  files: Readonly<Record<string, VFSFile | VFSFolder>>,
): (link: DecisionLink) => boolean {
  return ({ kind, id }) => {
    if (kind === 'diagram') return files[id]?.type === 'FILE';
    if (kind === 'relation') return !!(model.relations?.[id] ?? model.archRelations?.[id]);
    return MODEL_ELEMENT_COLLECTIONS.some(
      (c) => !!(model[c] as Record<string, unknown> | undefined)?.[id],
    );
  };
}

export function decisionProblems(
  model: SemanticModel | null | undefined,
  files: Readonly<Record<string, VFSFile | VFSFolder>>,
): Problem[] {
  if (!model?.decisions) return [];
  return validateRegister(readRegister(model), linkExists(model, files)).map((p) => ({
    id: `decision:${p.decisionId}:${p.code}:${p.message}`,
    severity: p.severity,
    category: 'validation' as const,
    message: p.message,
    open: () => useUiStore.getState().openDecision(p.decisionId),
  }));
}
