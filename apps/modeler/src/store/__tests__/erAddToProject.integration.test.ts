/**
 * "Add to Project" for an ER standalone: its private model folds into the
 * global one with ids remapped, participations still pointing at the right
 * entity/relationship, attribute ownership intact, and the view resolving.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { mergeStandaloneModel } from '../../utils/mergeStandaloneModel';
import type { SemanticModel, DiagramView } from '../../core/domain/vfs/vfs.types';

function emptyModel(): SemanticModel {
  return {
    id: 'global', name: 'Shared', version: '1.0.0',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
    attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
    objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    lifelines: {}, messages: {}, interactionFragments: {}, gates: {}, relations: {},
    createdAt: 1, updatedAt: 1,
  } as SemanticModel;
}

function erStandalone(): { model: SemanticModel; view: DiagramView } {
  const model = emptyModel();
  model.erEntities = {
    e1: { id: 'e1', kind: 'ER_ENTITY', name: 'Student', attributeIds: ['a1'] },
    e2: { id: 'e2', kind: 'ER_ENTITY', name: 'Course', attributeIds: [] },
  };
  model.erAttributes = {
    a1: { id: 'a1', kind: 'ER_ATTRIBUTE', name: 'address', attributeIds: ['a2'] },
    a2: { id: 'a2', kind: 'ER_ATTRIBUTE', name: 'street' },
  };
  model.erRelationships = { r1: { id: 'r1', kind: 'ER_RELATIONSHIP', name: 'enrolls', attributeIds: [] } };
  model.relations = {
    p1: { id: 'p1', kind: 'ER_PARTICIPATION', sourceId: 'r1', targetId: 'e1', erParticipation: { min: 0, max: null } },
    p2: { id: 'p2', kind: 'ER_PARTICIPATION', sourceId: 'r1', targetId: 'e2', erParticipation: { min: 1, max: 1, role: 'taught' } },
  } as SemanticModel['relations'];
  const view = {
    diagramId: 'er', erNotation: 'CHEN',
    nodes: [
      { id: 'vE1', elementId: 'e1', x: 0, y: 0 },
      { id: 'vR1', elementId: 'r1', x: 200, y: 0 },
      { id: 'vE2', elementId: 'e2', x: 400, y: 0 },
      { id: 'vA1', elementId: 'a1', x: 10, y: -60, parentPackageId: 'vE1' },
    ],
    edges: [{ id: 've1', relationId: 'p1', waypoints: [] }, { id: 've2', relationId: 'p2', waypoints: [] }],
  } as DiagramView;
  return { model, view };
}

describe('Add to Project — ER standalone (integration)', () => {
  beforeEach(() => {
    useModelStore.getState().loadModel(emptyModel());
  });

  it('merges every ER element and remaps ownership, participations and the view', () => {
    const { model: local, view } = erStandalone();
    const { elements, packageNames, view: newView, idMap } = mergeStandaloneModel(local, view);
    useModelStore.getState().mergeModelElements(elements, packageNames);
    const g = useModelStore.getState().model!;

    expect(Object.keys(g.erEntities ?? {})).toHaveLength(2);
    expect(Object.keys(g.erAttributes ?? {})).toHaveLength(2);
    expect(Object.keys(g.erRelationships ?? {})).toHaveLength(1);

    const [e1, e2, r1, a1, a2] = ['e1', 'e2', 'r1', 'a1', 'a2'].map((id) => idMap.get(id)!);
    // Attribute ownership + composite nesting follow the new ids.
    expect(g.erEntities![e1].attributeIds).toEqual([a1]);
    expect(g.erAttributes![a1].attributeIds).toEqual([a2]);
    // Participations keep relationship → entity, with their cardinality and role.
    const parts = Object.values(g.relations).filter((r) => r.kind === 'ER_PARTICIPATION');
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.sourceId === r1)).toBe(true);
    expect(parts.map((p) => p.targetId).sort()).toEqual([e1, e2].sort());
    expect(parts.find((p) => p.targetId === e2)!.erParticipation).toEqual({ min: 1, max: 1, role: 'taught' });
    // The remapped view resolves and keeps the parented oval + notation.
    expect(newView!.erNotation).toBe('CHEN');
    for (const vn of newView!.nodes) {
      const id = vn.elementId;
      expect(g.erEntities![id] ?? g.erRelationships![id] ?? g.erAttributes![id]).toBeTruthy();
    }
    expect(newView!.nodes.find((n) => n.elementId === a1)!.parentPackageId).toBe(
      newView!.nodes.find((n) => n.elementId === e1)!.id,
    );
    for (const e of newView!.edges) expect(g.relations[e.relationId]).toBeTruthy();
  });

  it('does not clobber pre-existing global ER elements', () => {
    const g = emptyModel();
    g.erEntities = { existing: { id: 'existing', kind: 'ER_ENTITY', name: 'Pre', attributeIds: [] } };
    useModelStore.getState().loadModel(g);
    const { model: local, view } = erStandalone();
    const { elements, packageNames } = mergeStandaloneModel(local, view);
    useModelStore.getState().mergeModelElements(elements, packageNames);
    const out = useModelStore.getState().model!;
    expect(Object.keys(out.erEntities!)).toHaveLength(3);
    expect(out.erEntities!.existing.name).toBe('Pre');
  });
});
