/**
 * ER CRUD and cascades across BOTH store surfaces (ADR-0001).
 * Parameterised so a behaviour that holds on one surface only fails here.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore, type ModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import {
  buildErAttributeOwnerIndex,
  erDeleteCascadeIds,
  getErParticipations,
  applyUpdateErParticipation,
} from '../erModelOps';

const FILE_ID = 'standalone-er-file';

// Paridad de TIPOS (plan F2): useActiveSemanticModelOps trata el store global
// como ReturnType<typeof standaloneModelOps>, así que nombres y firmas deben
// coincidir. Si divergen, esto deja de compilar (tsc -b).
type ErOpName =
  | 'createErEntity' | 'updateErEntity' | 'deleteErEntity'
  | 'createErRelationship' | 'updateErRelationship' | 'deleteErRelationship'
  | 'addErAttribute' | 'updateErAttribute' | 'deleteErAttribute' | 'setErAttributes'
  | 'createErParticipation' | 'setErParticipation';
type StandaloneOps = ReturnType<typeof standaloneModelOps>;
export const _parityStoreToStandalone = (s: Pick<ModelStore, ErOpName>): Pick<StandaloneOps, ErOpName> => s;
export const _parityStandaloneToStore = (s: Pick<StandaloneOps, ErOpName>): Pick<ModelStore, ErOpName> => s;

function freshStandaloneFile() {
  const now = Date.now();
  useVFSStore.getState().loadProject({
    id: 'proj-er',
    projectName: 'Test',
    version: '1.0.0',
    domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Schema.luml', type: 'FILE', parentId: null,
        diagramType: 'ER_DIAGRAM', extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] },
        createdAt: now, updatedAt: now,
      } as never,
    },
    createdAt: now, updatedAt: now,
  } as never);
  ensureLocalModel(FILE_ID);
}

// Loose typing on purpose: both surfaces must accept the same calls.
type Ops = Record<string, (...args: never[]) => never>;
interface Surface { name: string; reset: () => void; model: () => SemanticModel; ops: () => Ops }

const SURFACES: Surface[] = [
  {
    name: 'model.store (global)',
    reset: () => { useModelStore.getState().resetModel(); useModelStore.getState().initModel('test-er'); },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState() as never,
  },
  {
    name: 'standaloneModelOps (localModel)',
    reset: freshStandaloneFile,
    model: () => getLocalModel(FILE_ID) as SemanticModel,
    ops: () => standaloneModelOps(FILE_ID) as never,
  },
];

const call = <T,>(fn: unknown, ...args: unknown[]): T => (fn as (...a: unknown[]) => T)(...args);

describe.each(SURFACES)('ER ops — $name', (surface) => {
  beforeEach(() => surface.reset());

  const entity = (name: string) => call<string>(surface.ops().createErEntity, { name });

  it('exposes every ER operation (surface parity)', () => {
    for (const op of [
      'createErEntity', 'updateErEntity', 'deleteErEntity',
      'createErRelationship', 'updateErRelationship', 'deleteErRelationship',
      'addErAttribute', 'updateErAttribute', 'deleteErAttribute', 'setErAttributes',
      'createErParticipation', 'setErParticipation',
    ]) expect(typeof surface.ops()[op], op).toBe('function');
  });

  it('creates an entity with kind and empty attribute list', () => {
    const id = entity('Student');
    const e = surface.model().erEntities![id];
    expect(e).toMatchObject({ id, name: 'Student', kind: 'ER_ENTITY', attributeIds: [] });
  });

  it('updates without losing identity', () => {
    const id = entity('Student');
    call(surface.ops().updateErEntity, id, { name: 'Pupil', isWeak: true, id: 'x', kind: 'nope' });
    const e = surface.model().erEntities![id];
    expect(e).toMatchObject({ id, kind: 'ER_ENTITY', name: 'Pupil', isWeak: true });
  });

  it('adds attributes in order and indexes their owner', () => {
    const id = entity('Student');
    const a1 = call<string>(surface.ops().addErAttribute, id, { name: 'id', isKey: true });
    const a2 = call<string>(surface.ops().addErAttribute, id, { name: 'name' });
    expect(surface.model().erEntities![id].attributeIds).toEqual([a1, a2]);
    expect(buildErAttributeOwnerIndex(surface.model()).get(a2)).toBe(id);
  });

  it('ignores attributes for a missing owner', () => {
    call(surface.ops().addErAttribute, 'ghost', { name: 'x' });
    expect(Object.keys(surface.model().erAttributes ?? {})).toHaveLength(0);
  });

  it('deleting an entity removes its attributes (nested too) and participations', () => {
    const s = entity('Student');
    const c = entity('Course');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    const a = call<string>(surface.ops().addErAttribute, s, { name: 'address' });
    const sub = call<string>(surface.ops().addErAttribute, a, { name: 'street' });
    const p1 = call<string>(surface.ops().createErParticipation, rel, s, { min: 0, max: null });
    const p2 = call<string>(surface.ops().createErParticipation, rel, c, { min: 1, max: 1 });

    call(surface.ops().deleteErEntity, s);

    const m = surface.model();
    expect(m.erEntities![s]).toBeUndefined();
    expect(m.erAttributes![a]).toBeUndefined();
    expect(m.erAttributes![sub]).toBeUndefined();
    expect(m.relations[p1]).toBeUndefined();
    expect(m.relations[p2]).toBeDefined();
    expect(m.erEntities![c]).toBeDefined();
    expect(m.erRelationships![rel]).toBeDefined();
  });

  it('deleting a relationship removes its attributes and participations but keeps entities', () => {
    const s = entity('Student');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    const a = call<string>(surface.ops().addErAttribute, rel, { name: 'grade' });
    const p = call<string>(surface.ops().createErParticipation, rel, s, { min: 0, max: null });

    call(surface.ops().deleteErRelationship, rel);

    const m = surface.model();
    expect(m.erRelationships![rel]).toBeUndefined();
    expect(m.erAttributes![a]).toBeUndefined();
    expect(m.relations[p]).toBeUndefined();
    expect(m.erEntities![s]).toBeDefined();
  });

  it('deleting a composite attribute removes sub-attributes and its slot in the owner', () => {
    const s = entity('Student');
    const keep = call<string>(surface.ops().addErAttribute, s, { name: 'id' });
    const comp = call<string>(surface.ops().addErAttribute, s, { name: 'address' });
    const sub = call<string>(surface.ops().addErAttribute, comp, { name: 'street' });

    call(surface.ops().deleteErAttribute, comp);

    const m = surface.model();
    expect(m.erAttributes![comp]).toBeUndefined();
    expect(m.erAttributes![sub]).toBeUndefined();
    expect(m.erEntities![s].attributeIds).toEqual([keep]);
  });

  it('deleting a sub-attribute leaves the composite intact without it', () => {
    const s = entity('Student');
    const comp = call<string>(surface.ops().addErAttribute, s, { name: 'address' });
    const sub = call<string>(surface.ops().addErAttribute, comp, { name: 'street' });
    call(surface.ops().deleteErAttribute, sub);
    expect(surface.model().erAttributes![comp].attributeIds).toEqual([]);
  });

  it('normalises participation direction (source = relationship, target = entity)', () => {
    const s = entity('Student');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    const p = call<string>(surface.ops().createErParticipation, rel, s, { min: 0, max: null }, 'learner');
    const r = surface.model().relations[p];
    expect(r).toMatchObject({ kind: 'ER_PARTICIPATION', sourceId: rel, targetId: s });
    expect(r.erParticipation).toEqual({ min: 0, max: null, role: 'learner' });
    expect(getErParticipations(surface.model(), rel).map((x) => x.id)).toEqual([p]);
  });

  it('swaps the ends when called as (entity, relationship)', () => {
    const s = entity('Student');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    const p = call<string>(surface.ops().createErParticipation, s, rel, { min: 1, max: 1 });
    expect(surface.model().relations[p]).toMatchObject({ sourceId: rel, targetId: s });
  });

  it('rejects participations with invalid cardinality or missing ends', () => {
    const s = entity('Student');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    call(surface.ops().createErParticipation, rel, s, { min: 3, max: 1 });
    call(surface.ops().createErParticipation, rel, 'ghost', { min: 0, max: 1 });
    call(surface.ops().createErParticipation, 'ghost', s, { min: 0, max: 1 });
    expect(Object.keys(surface.model().relations)).toHaveLength(0);
  });

  it('updates cardinality and role of a participation', () => {
    const s = entity('Student');
    const rel = call<string>(surface.ops().createErRelationship, { name: 'enrolls' });
    const p = call<string>(surface.ops().createErParticipation, rel, s, { min: 0, max: null }, 'a');
    call(surface.ops().setErParticipation, p, { cardinality: { min: 1, max: 1 } });
    expect(surface.model().relations[p].erParticipation).toEqual({ min: 1, max: 1, role: 'a' });
    call(surface.ops().setErParticipation, p, { cardinality: { min: 5, max: 2 } });
    expect(surface.model().relations[p].erParticipation).toEqual({ min: 1, max: 1, role: 'a' });
  });

  it('setErAttributes updates, creates, removes and reorders', () => {
    const s = entity('Student');
    const a = call<string>(surface.ops().addErAttribute, s, { name: 'id' });
    const b = call<string>(surface.ops().addErAttribute, s, { name: 'tmp' });
    const sub = call<string>(surface.ops().addErAttribute, b, { name: 'tmpSub' });

    call(surface.ops().setErAttributes, s, [
      { name: 'fresh' },
      { id: a, name: 'id', isKey: true },
    ]);

    const m = surface.model();
    const ids = m.erEntities![s].attributeIds;
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(a);
    expect(m.erAttributes![ids[0]].name).toBe('fresh');
    expect(m.erAttributes![a].isKey).toBe(true);
    expect(m.erAttributes![b]).toBeUndefined();
    expect(m.erAttributes![sub]).toBeUndefined();
  });

  it('is idempotent on repeated deletes', () => {
    const s = entity('Student');
    call(surface.ops().deleteErEntity, s);
    expect(() => call(surface.ops().deleteErEntity, s)).not.toThrow();
  });

  it('erDeleteCascadeIds lists the element and all nested attributes', () => {
    const s = entity('Student');
    const comp = call<string>(surface.ops().addErAttribute, s, { name: 'address' });
    const sub = call<string>(surface.ops().addErAttribute, comp, { name: 'street' });
    expect([...erDeleteCascadeIds(surface.model(), s)].sort()).toEqual([s, comp, sub].sort());
    expect(erDeleteCascadeIds(surface.model(), 'ghost').size).toBe(0);
  });
});

describe('applyUpdateErParticipation (pure)', () => {
  it('repairs a participation that lost its cardinality', () => {
    const model = {
      relations: { p: { id: 'p', kind: 'ER_PARTICIPATION', sourceId: 'r', targetId: 'e' } },
    } as unknown as SemanticModel;
    applyUpdateErParticipation(model, 'p', { role: 'x' });
    expect(model.relations.p.erParticipation).toBeUndefined();
    applyUpdateErParticipation(model, 'p', { cardinality: { min: 1, max: null } });
    expect(model.relations.p.erParticipation).toEqual({ min: 1, max: null });
  });
});
