/**
 * erConnect.ts — pure decision for "the user drew a line in an ER diagram".
 *
 * An ER line is always a participation between ONE relationship and ONE
 * entity (plan C2). The line may be drawn in either direction, so this
 * normalizes it: the persisted IRRelation always has source = relationship and
 * target = entity, and `swapped` tells the caller to swap the view anchors too.
 */
import type { SemanticModel, ErCardinality } from '../../core/domain/vfs/vfs.types';
import {
  DEFAULT_SOURCE_CARDINALITY,
  DEFAULT_TARGET_CARDINALITY,
} from '../../core/domain/er/erCardinality';

export type ErConnectPlan =
  | {
      ok: true;
      relationshipId: string;
      entityId: string;
      swapped: boolean;
      cardinality: ErCardinality;
    }
  | { ok: false; reason: 'NOT_ER_ELEMENT' | 'NEEDS_RELATIONSHIP_AND_ENTITY' };

/**
 * Default look-here cardinality of a new participation, by how many the
 * relationship already has: 1st (0,N), 2nd (1,1), further ones (0,N) again —
 * so a fresh binary relationship reads one-to-many out of the box.
 */
export function defaultParticipationCardinality(existing: number): ErCardinality {
  return existing === 1 ? DEFAULT_TARGET_CARDINALITY : DEFAULT_SOURCE_CARDINALITY;
}

export function planErConnection(
  model: SemanticModel,
  sourceElementId: string,
  targetElementId: string,
): ErConnectPlan {
  const isEr = (id: string) =>
    !!(model.erEntities?.[id] || model.erRelationships?.[id] || model.erAttributes?.[id] || model.erSpecializations?.[id]);
  if (!isEr(sourceElementId) || !isEr(targetElementId)) return { ok: false, reason: 'NOT_ER_ELEMENT' };

  let relationshipId: string;
  let entityId: string;
  let swapped = false;
  if (model.erRelationships?.[sourceElementId] && model.erEntities?.[targetElementId]) {
    relationshipId = sourceElementId;
    entityId = targetElementId;
  } else if (model.erEntities?.[sourceElementId] && model.erRelationships?.[targetElementId]) {
    relationshipId = targetElementId;
    entityId = sourceElementId;
    swapped = true;
  } else {
    return { ok: false, reason: 'NEEDS_RELATIONSHIP_AND_ENTITY' };
  }

  const existing = Object.values(model.relations ?? {}).filter(
    (r) => r.kind === 'ER_PARTICIPATION' && r.sourceId === relationshipId,
  ).length;
  return { ok: true, relationshipId, entityId, swapped, cardinality: defaultParticipationCardinality(existing) };
}
