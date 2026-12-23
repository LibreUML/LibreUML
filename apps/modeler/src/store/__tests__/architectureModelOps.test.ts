/**
 * Architecture repository operations across BOTH store surfaces (ADR-0001).
 * The rules themselves are tested in core/architecture; this file proves the
 * wiring: same behaviour on the global model and on a standalone file's local
 * model, a refused operation writes nothing, and a removal is one undo step.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore, type ModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { undoManager } from '../../core/undo/instance';
import { mergeStandaloneModel } from '../../utils/mergeStandaloneModel';
import { migrateModel } from '../migrations/schema';
import { project, validateModel } from '../../core/architecture';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-arch-file';

// Type parity: useActiveSemanticModelOps treats the global store as
// ReturnType<typeof standaloneModelOps>, so names and signatures must match.
type ArchOpName =
  | 'addArchElement' | 'updateArchElement' | 'moveArchElement' | 'removeArchElement'
  | 'addArchRelation' | 'updateArchRelation' | 'removeArchRelation';
type StandaloneOps = ReturnType<typeof standaloneModelOps>;
export const _parityStoreToStandalone = (s: Pick<ModelStore, ArchOpName>): Pick<StandaloneOps, ArchOpName> => s;
export const _parityStandaloneToStore = (s: Pick<StandaloneOps, ArchOpName>): Pick<ModelStore, ArchOpName> => s;

function freshStandaloneFile() {
  const now = Date.now();
  useVFSStore.getState().loadProject({
    id: 'proj-arch',
    projectName: 'Test',
    version: '1.0.0',
    domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Arch.luml', type: 'FILE', parentId: null,
        diagramType: 'UNSPECIFIED', extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] },
        createdAt: now, updatedAt: now,
      } as never,
    },
    createdAt: now, updatedAt: now,
  } as never);
  ensureLocalModel(FILE_ID);
}

type Ops = StandaloneOps;
interface Surface { name: string; reset: () => void; model: () => SemanticModel; ops: () => Ops; global: boolean }

const SURFACES: Surface[] = [
  {
    name: 'model.store (global)',
    global: true,
    reset: () => {
      undoManager.clear();
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('test-arch');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState() as unknown as Ops,
  },
  {
    name: 'standaloneModelOps (localModel)',
    global: false,
    reset: freshStandaloneFile,
    model: () => getLocalModel(FILE_ID) as SemanticModel,
    ops: () => standaloneModelOps(FILE_ID),
  },
];

const vp = { viewpoint: 'C4' } as const;
const idOf = (r: { ok: boolean; id?: string }): string => {
  if (!r.ok || !r.id) throw new Error('expected an id');
  return r.id;
};

describe.each(SURFACES)('architecture ops — $name', (surface) => {
  beforeEach(() => surface.reset());

  const system = (name: string) => idOf(surface.ops().addArchElement({ ...vp, type: 'SYSTEM', name }));
  const container = (name: string, parentId: string) =>
    idOf(surface.ops().addArchElement({ ...vp, type: 'CONTAINER', name, parentId }));

  it('exposes every operation (surface parity)', () => {
    for (const op of [
      'addArchElement', 'updateArchElement', 'moveArchElement', 'removeArchElement',
      'addArchRelation', 'updateArchRelation', 'removeArchRelation',
    ] as const) expect(typeof surface.ops()[op], op).toBe('function');
  });

  it('adds an element to the model with the id it returns', () => {
    const id = system('Gastos');
    expect(surface.model().archElements![id]).toMatchObject({ id, type: 'SYSTEM', name: 'Gastos', viewpoint: 'C4' });
  });

  it('adds a nested element and keeps the parent link', () => {
    const s = system('Gastos');
    const c = container('App', s);
    expect(surface.model().archElements![c].parentId).toBe(s);
  });

  it('refuses what would break the model, says why, and writes nothing', () => {
    const before = JSON.stringify(surface.model());
    const r = surface.ops().addArchElement({ ...vp, type: 'CONTAINER', name: 'Orphan' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('PARENT_TYPE_NOT_ALLOWED');
    expect(JSON.stringify(surface.model())).toBe(before);
  });

  it('updates, moves and renames', () => {
    const a = system('A');
    const b = system('B');
    const c = container('App', a);
    expect(surface.ops().updateArchElement(c, { name: 'App móvil', technology: 'Kotlin' }).ok).toBe(true);
    expect(surface.ops().moveArchElement(c, b).ok).toBe(true);
    expect(surface.model().archElements![c]).toMatchObject({ name: 'App móvil', technology: 'Kotlin', parentId: b });
  });

  it('removing an element takes its parts and relations, and returns their ids', () => {
    const s = system('Gastos');
    const other = system('Notificaciones');
    const c = container('App', s);
    const rel = idOf(surface.ops().addArchRelation({ ...vp, type: 'USES', sourceId: c, targetId: other, label: 'Avisa' }));

    const r = surface.ops().removeArchElement(s);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.removedElementIds.sort()).toEqual([c, s].sort());
      expect(r.removedRelationIds).toEqual([rel]);
    }
    const m = surface.model();
    expect(Object.keys(m.archElements!)).toEqual([other]);
    expect(m.archRelations).toEqual({});
  });

  it('adds, edits and removes a relation', () => {
    const a = system('A');
    const b = system('B');
    const rel = idOf(surface.ops().addArchRelation({ ...vp, type: 'USES', sourceId: a, targetId: b, label: 'Llama' }));
    expect(surface.model().archRelations![rel]).toMatchObject({ sourceId: a, targetId: b, label: 'Llama' });
    expect(surface.ops().updateArchRelation(rel, { label: 'Consulta', technology: 'HTTPS' }).ok).toBe(true);
    expect(surface.model().archRelations![rel]).toMatchObject({ label: 'Consulta', technology: 'HTTPS' });
    expect(surface.ops().removeArchRelation(rel).ok).toBe(true);
    expect(surface.model().archRelations).toEqual({});
  });

  it('refuses a relation to something that is not there', () => {
    const a = system('A');
    const r = surface.ops().addArchRelation({ ...vp, type: 'USES', sourceId: a, targetId: 'ghost', label: 'x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('ENDPOINT_NOT_FOUND');
    expect(surface.model().archRelations ?? {}).toEqual({});
  });

  it('tells a scenario step by step, and drops the steps of a deleted element', () => {
    const a = system('A');
    const b = system('B');
    const sc = idOf(surface.ops().addArchScenario({ ...vp, name: 'Buy' }));
    const first = idOf(surface.ops().addArchStep(sc, { sourceId: a, targetId: b, label: 'Asks' }));
    const second = idOf(surface.ops().addArchStep(sc, { sourceId: b, targetId: a, label: 'Answers' }, 0));
    const steps = () => surface.model().archScenarios![sc].steps.map((s) => s.label);
    expect(steps()).toEqual(['Answers', 'Asks']);
    expect(surface.ops().moveArchStep(sc, first, 0).ok).toBe(true);
    expect(surface.ops().updateArchStep(sc, second, { label: 'Confirms' }).ok).toBe(true);
    expect(steps()).toEqual(['Asks', 'Confirms']);
    expect(surface.ops().updateArchScenario(sc, { name: 'Pay' }).ok).toBe(true);
    expect(surface.model().archScenarios![sc].name).toBe('Pay');
    expect(surface.ops().removeArchStep(sc, second).ok).toBe(true);
    expect(steps()).toEqual(['Asks']);

    const gone = surface.ops().removeArchElement(b);
    expect(gone.ok && gone.removedStepCount).toBe(1);
    expect(steps()).toEqual([]);
    expect(surface.ops().removeArchScenario(sc).ok).toBe(true);
    expect(surface.model().archScenarios).toEqual({});
  });

  it('gives no empty scenario collection to a repository that has none', () => {
    system('A');
    expect(surface.model()).not.toHaveProperty('archScenarios');
  });

  it('takes the language of whoever draws the first element, and keeps it', () => {
    system('Gastos');
    expect(surface.model().archLanguage).toBe('en');
    surface.ops().setArchLanguage('es');
    system('Backup');
    expect(surface.model().archLanguage).toBe('es');
  });

  it('touches nothing outside its two collections and their language', () => {
    const before = surface.model();
    const keys = (m: SemanticModel) => Object.keys(m).filter((k) => !['archElements', 'archRelations', 'archLanguage', 'updatedAt'].includes(k));
    const classesBefore = JSON.stringify(before.classes);
    system('Gastos');
    const after = surface.model();
    expect(keys(after).sort()).toEqual(keys(before).sort());
    expect(JSON.stringify(after.classes)).toBe(classesBefore);
  });

  it('what is built here can be projected and validated by the core', () => {
    const s = system('Gastos');
    const ext = idOf(surface.ops().addArchElement({ ...vp, type: 'SYSTEM', name: 'Backup', external: true }));
    const c = container('App', s);
    surface.ops().addArchRelation({ ...vp, type: 'USES', sourceId: c, targetId: ext, label: 'Copia' });
    const m = surface.model();
    const arch = { elements: m.archElements ?? {}, relations: m.archRelations ?? {} };
    expect(validateModel(arch)).toEqual([]);
    const ctx = project(arch, 'C4', 'CONTEXT', null);
    expect(ctx.ok && ctx.projection.relations.map((r) => `${r.sourceId}>${r.targetId}`)).toEqual([`${s}>${ext}`]);
  });
});

describe('undo (global store)', () => {
  const ops = () => useModelStore.getState();
  beforeEach(() => SURFACES[0].reset());

  it('a refused operation leaves no undo entry', () => {
    const before = undoManager.getUndoStack().length;
    ops().addArchElement({ ...vp, type: 'CONTAINER', name: 'Orphan' });
    expect(undoManager.getUndoStack().length).toBe(before);
  });

  it('undoes and redoes an addition', () => {
    const r = ops().addArchElement({ ...vp, type: 'SYSTEM', name: 'Gastos' });
    const id = idOf(r);
    undoManager.undo();
    expect(useModelStore.getState().model!.archElements?.[id]).toBeUndefined();
    undoManager.redo();
    expect(useModelStore.getState().model!.archElements?.[id]?.name).toBe('Gastos');
  });

  it('removing a system with parts and relations is ONE undo step', () => {
    const s = idOf(ops().addArchElement({ ...vp, type: 'SYSTEM', name: 'Gastos' }));
    const ext = idOf(ops().addArchElement({ ...vp, type: 'SYSTEM', name: 'Backup', external: true }));
    const c = idOf(ops().addArchElement({ ...vp, type: 'CONTAINER', name: 'App', parentId: s }));
    idOf(ops().addArchRelation({ ...vp, type: 'USES', sourceId: c, targetId: ext, label: 'Copia' }));
    const stepsBefore = undoManager.getUndoStack().length;

    ops().removeArchElement(s);
    expect(undoManager.getUndoStack().length).toBe(stepsBefore + 1);
    expect(Object.keys(useModelStore.getState().model!.archElements!)).toEqual([ext]);

    undoManager.undo();
    const m = useModelStore.getState().model!;
    expect(Object.keys(m.archElements!).sort()).toEqual([c, ext, s].sort());
    expect(Object.keys(m.archRelations!)).toHaveLength(1);
  });
});

describe('standalone isolation', () => {
  it('writes to the file\'s local model and never to the global one', () => {
    SURFACES[0].reset();
    freshStandaloneFile();
    standaloneModelOps(FILE_ID).addArchElement({ ...vp, type: 'SYSTEM', name: 'Local' });
    expect(Object.keys(getLocalModel(FILE_ID)!.archElements!)).toHaveLength(1);
    expect(useModelStore.getState().model!.archElements ?? {}).toEqual({});
  });
});

describe('add to project (merge of a standalone model)', () => {
  it('gives every element and relation a fresh id and keeps the links', () => {
    freshStandaloneFile();
    const ops = standaloneModelOps(FILE_ID);
    const s = idOf(ops.addArchElement({ ...vp, type: 'SYSTEM', name: 'Gastos' }));
    const ext = idOf(ops.addArchElement({ ...vp, type: 'SYSTEM', name: 'Backup', external: true }));
    const c = idOf(ops.addArchElement({ ...vp, type: 'CONTAINER', name: 'App', parentId: s }));
    const rel = idOf(ops.addArchRelation({ ...vp, type: 'USES', sourceId: c, targetId: ext, label: 'Copia' }));

    let n = 0;
    const merged = mergeStandaloneModel(getLocalModel(FILE_ID)!, null, () => `new-${++n}`);
    const elements = merged.elements.archElements!;
    const relations = merged.elements.archRelations!;

    expect(Object.keys(elements).every((k) => k.startsWith('new-'))).toBe(true);
    expect(Object.keys(elements)).not.toContain(s);
    const newApp = Object.values(elements).find((e) => e.name === 'App')!;
    const newExpenses = Object.values(elements).find((e) => e.name === 'Gastos')!;
    const newBackup = Object.values(elements).find((e) => e.name === 'Backup')!;
    expect(newApp.parentId).toBe(newExpenses.id);
    const newRel = Object.values(relations)[0];
    expect(newRel.id).toBe(merged.idMap.get(rel));
    expect([newRel.sourceId, newRel.targetId]).toEqual([newApp.id, newBackup.id]);
    expect(merged.mergedCount).toBeGreaterThanOrEqual(4);
  });
});

describe('persistence', () => {
  it('survives a save and load, and migrations leave it alone', () => {
    SURFACES[0].reset();
    const s = idOf(useModelStore.getState().addArchElement({ ...vp, type: 'SYSTEM', name: 'Gastos' }));
    const json = JSON.stringify(useModelStore.getState().model);
    const loaded = migrateModel(JSON.parse(json) as SemanticModel);
    expect(loaded.archElements?.[s]?.name).toBe('Gastos');
  });
});
