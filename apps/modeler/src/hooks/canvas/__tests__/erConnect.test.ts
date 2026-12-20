import { describe, it, expect } from 'vitest';
import { planErConnection, defaultParticipationCardinality } from '../erConnect';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

const model = (relations: SemanticModel['relations'] = {}) =>
  ({
    erEntities: { a: { id: 'a' }, b: { id: 'b' } },
    erRelationships: { r: { id: 'r' } },
    erAttributes: { at: { id: 'at' } },
    erSpecializations: {},
    classes: { c: { id: 'c' } },
    relations,
  }) as unknown as SemanticModel;

describe('planErConnection', () => {
  it('relationship → entity keeps the direction', () => {
    expect(planErConnection(model(), 'r', 'a')).toMatchObject({
      ok: true, relationshipId: 'r', entityId: 'a', swapped: false,
    });
  });

  it('entity → relationship is normalized and flagged as swapped', () => {
    expect(planErConnection(model(), 'a', 'r')).toMatchObject({
      ok: true, relationshipId: 'r', entityId: 'a', swapped: true,
    });
  });

  it('rejects entity–entity, relationship–relationship and attribute lines', () => {
    for (const [s, t] of [['a', 'b'], ['r', 'r'], ['at', 'a'], ['r', 'at']]) {
      expect(planErConnection(model(), s, t)).toEqual({ ok: false, reason: 'NEEDS_RELATIONSHIP_AND_ENTITY' });
    }
  });

  it('rejects non-ER elements', () => {
    expect(planErConnection(model(), 'c', 'r')).toEqual({ ok: false, reason: 'NOT_ER_ELEMENT' });
  });

  it('defaults cardinality by how many participations already exist (0,N → 1,1 → 0,N)', () => {
    const part = (id: string, ent: string) => ({
      id, kind: 'ER_PARTICIPATION' as const, sourceId: 'r', targetId: ent,
      erParticipation: { min: 0, max: null },
    });
    const first = planErConnection(model(), 'r', 'a');
    expect(first.ok && first.cardinality).toEqual({ min: 0, max: null });
    const second = planErConnection(model({ p1: part('p1', 'a') }), 'r', 'b');
    expect(second.ok && second.cardinality).toEqual({ min: 1, max: 1 });
    const third = planErConnection(model({ p1: part('p1', 'a'), p2: part('p2', 'b') }), 'r', 'a');
    expect(third.ok && third.cardinality).toEqual({ min: 0, max: null });
    expect(defaultParticipationCardinality(0)).toEqual({ min: 0, max: null });
  });
});
