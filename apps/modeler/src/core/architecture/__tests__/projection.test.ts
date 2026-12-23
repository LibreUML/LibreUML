import { describe, expect, it } from 'vitest';
import { project } from '../projection';
import type { Projection } from '../projection';
import { addElement, addRelation, removeElement, retargetRelation } from '../repository';
import { must, expensesModel } from './fixtures';

function at(level: string, scope: string | null, model = expensesModel()): Projection {
  const r = project(model, 'C4', level, scope);
  if (!r.ok) throw new Error(`projection failed: ${r.reason}`);
  return r.projection;
}

const names = (xs: { name: string }[]) => xs.map((x) => x.name);

describe('context level', () => {
  const p = at('CONTEXT', null);

  it('shows people and systems, never the insides', () => {
    expect(names(p.members)).toEqual(['Copia de seguridad', 'Gastos', 'Notificaciones del teléfono', 'Usuario']);
  });

  it('lifts relations from the parts to the system that holds them', () => {
    const pairs = p.relations.map((r) => `${r.sourceId}>${r.targetId}`);
    expect(pairs).toEqual(['expenses>backup', 'expenses>notif', 'user>expenses']);
  });

  it('marks lifted relations as aggregated and keeps what is behind them', () => {
    const toExpenses = p.relations.find((r) => r.targetId === 'expenses')!;
    expect(toExpenses.aggregated).toBe(true);
    expect(toExpenses.relationIds).toEqual(['r1']);
    expect(toExpenses.labels).toEqual(['Registra movimientos']);
  });

  it('drops what happens entirely inside one system', () => {
    expect(p.relations.some((r) => r.relationIds.includes('r2'))).toBe(false);
  });
});

describe('context of one system', () => {
  // A second system the first does not talk to, and a person who only talks to it.
  const model = () => {
    let m = expensesModel();
    const add = (id: string, type: string, name: string) => {
      m = must(addElement(m, { id, viewpoint: 'C4', type, name })).model;
    };
    add('erp', 'SYSTEM', 'ERP');
    add('clerk', 'PERSON', 'Contable');
    m = must(addRelation(m, { id: 'r7', viewpoint: 'C4', type: 'USES', sourceId: 'clerk', targetId: 'erp', label: 'Usa' })).model;
    return m;
  };
  const p = at('SYSTEM_CONTEXT', 'expenses', model());

  it('draws the system as itself and only who talks to it or to its parts', () => {
    expect(p.focus).toBe(true);
    expect(names(p.members)).toEqual(['Gastos']);
    expect(names(p.neighbours)).toEqual(['Copia de seguridad', 'Notificaciones del teléfono', 'Usuario']);
  });

  it('draws the lines of the system, lifted from its parts', () => {
    expect(p.relations.map((r) => `${r.sourceId}>${r.targetId}`)).toEqual(['expenses>backup', 'expenses>notif', 'user>expenses']);
  });

  it('keeps someone the user placed on it, related or not', () => {
    const r = project(model(), 'C4', 'SYSTEM_CONTEXT', 'expenses', undefined, { pinned: ['clerk', 'app'] });
    if (!r.ok) throw new Error(r.reason);
    // A container is not something a context diagram shows.
    expect(names(r.projection.neighbours)).toContain('Contable');
    expect(names(r.projection.neighbours)).not.toContain('App móvil');
  });

  it('never takes its own subject off', () => {
    const r = project(model(), 'C4', 'SYSTEM_CONTEXT', 'expenses', undefined, { hidden: ['expenses', 'user'] });
    if (!r.ok) throw new Error(r.reason);
    expect(names(r.projection.members)).toEqual(['Gastos']);
    expect(names(r.projection.neighbours)).not.toContain('Usuario');
    expect(r.projection.relations.map((x) => x.targetId)).toEqual(['backup', 'notif']);
  });

  it('needs a system to be about', () => {
    expect(project(model(), 'C4', 'SYSTEM_CONTEXT', null)).toEqual({ ok: false, reason: 'SCOPE_REQUIRED' });
    expect(project(model(), 'C4', 'SYSTEM_CONTEXT', 'app')).toEqual({ ok: false, reason: 'SCOPE_TYPE_MISMATCH' });
  });
});

describe('container level', () => {
  const p = at('CONTAINER', 'expenses');

  it('shows the system\'s containers as content and the people and systems around as neighbours', () => {
    expect(names(p.members)).toEqual(['App móvil', 'Base local']);
    expect(names(p.neighbours)).toEqual(['Copia de seguridad', 'Notificaciones del teléfono', 'Usuario']);
    expect(p.scope?.name).toBe('Gastos');
  });

  it('keeps a lone direct relation as itself', () => {
    const r = p.relations.find((x) => x.relationIds.includes('r4'))!;
    expect(r.key).toBe('rel:r4');
    expect(r.aggregated).toBe(false);
  });

  it('lifts a relation from a component up to its container', () => {
    // r6: ledger → db, with ledger inside app.
    const r = p.relations.find((x) => x.relationIds.includes('r6'))!;
    expect([r.sourceId, r.targetId]).toEqual(['app', 'db']);
    expect(r.aggregated).toBe(true);
  });

  it('merges several relations between the same two things into one edge', () => {
    // r2 (app→db) and r6 (ledger→db, lifted) become one app→db edge.
    const edges = p.relations.filter((x) => x.sourceId === 'app' && x.targetId === 'db');
    expect(edges).toHaveLength(1);
    expect(edges[0].relationIds).toEqual(['r2', 'r6']);
    expect(edges[0].labels).toEqual(['Guarda', 'Lee y escribe']);
  });
});

describe('component level', () => {
  const p = at('COMPONENT', 'app');

  it('shows the container\'s components, with the containers, people and systems that talk to it', () => {
    expect(names(p.members)).toEqual(['Libro de movimientos', 'Pantallas']);
    expect(names(p.neighbours)).toEqual(['Base local', 'Copia de seguridad', 'Notificaciones del teléfono', 'Usuario']);
  });

  it('draws the relations between its components and what is around', () => {
    const pairs = p.relations.map((r) => `${r.sourceId}>${r.targetId}`);
    expect(pairs).toEqual(['ui>ledger', 'ledger>db']);
  });

  it('lists a neighbour that only talks to the container itself, without an arrow to draw', () => {
    // r1 is user → app (the scope). The user is listed; the arrow is not, because the scope is a boundary here.
    expect(names(p.neighbours)).toContain('Usuario');
    expect(p.relations.some((r) => r.relationIds.includes('r1'))).toBe(false);
  });
});

describe('consistency between levels', () => {
  it('every neighbour of the container level is connected to the system at the context level', () => {
    const context = at('CONTEXT', null);
    const container = at('CONTAINER', 'expenses');
    for (const n of container.neighbours) {
      const connected = context.relations.some(
        (r) => (r.sourceId === 'expenses' && r.targetId === n.id) || (r.targetId === 'expenses' && r.sourceId === n.id),
      );
      expect(connected, `${n.name} is a neighbour but not linked to the system in the context`).toBe(true);
    }
  });

  it('a relation added deep inside appears, lifted, at every level above', () => {
    let m = expensesModel();
    m = must(addRelation(m, { id: 'rz', viewpoint: 'C4', type: 'USES', sourceId: 'ui', targetId: 'user', label: 'Muestra' })).model;
    const ctx = at('CONTEXT', null, m);
    expect(ctx.relations.some((r) => r.relationIds.includes('rz') && r.sourceId === 'expenses' && r.targetId === 'user')).toBe(true);
    const cont = at('CONTAINER', 'expenses', m);
    expect(cont.relations.some((r) => r.relationIds.includes('rz') && r.sourceId === 'app' && r.targetId === 'user')).toBe(true);
  });

  it('removing a system leaves no trace of it in any projection', () => {
    const m = must(removeElement(expensesModel(), 'notif')).model;
    const ctx = at('CONTEXT', null, m);
    expect(names(ctx.members)).not.toContain('Notificaciones del teléfono');
    expect(ctx.relations.every((r) => r.sourceId !== 'notif' && r.targetId !== 'notif')).toBe(true);
  });
});

describe('asking for something that cannot be shown', () => {
  const m = expensesModel();
  it.each([
    ['an unknown viewpoint', ['NOPE', 'CONTEXT', null], 'UNKNOWN_VIEWPOINT'],
    ['an unknown level', ['C4', 'GALAXY', null], 'UNKNOWN_LEVEL'],
    ['a level that needs a scope, with none', ['C4', 'CONTAINER', null], 'SCOPE_REQUIRED'],
    ['a scope that does not exist', ['C4', 'CONTAINER', 'ghost'], 'SCOPE_NOT_FOUND'],
    ['a scope of the wrong type', ['C4', 'CONTAINER', 'user'], 'SCOPE_TYPE_MISMATCH'],
  ] as const)('refuses %s', (_label, [vp, level, scope], reason) => {
    const r = project(m, vp, level, scope);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });
});

describe('determinism', () => {
  it('gives the same order however the model was built', () => {
    const a = at('CONTAINER', 'expenses');
    const reversed = expensesModel();
    reversed.elements = Object.fromEntries(Object.entries(reversed.elements).reverse());
    reversed.relations = Object.fromEntries(Object.entries(reversed.relations).reverse());
    expect(at('CONTAINER', 'expenses', reversed)).toEqual(a);
  });
});

describe('hidden elements', () => {
  const hide = (level: string, scope: string | null, hidden: string[]) => {
    const r = project(expensesModel(), 'C4', level, scope, undefined, { hidden });
    if (!r.ok) throw new Error(r.reason);
    return r.projection;
  };

  it('are not drawn, and neither are their lines, but stay in the model', () => {
    const p = hide('CONTEXT', null, ['user']);
    expect(names(p.members)).not.toContain('Usuario');
    expect(p.relations.some((r) => r.sourceId === 'user' || r.targetId === 'user')).toBe(false);
    expect(p.relations.length).toBeGreaterThan(0);
  });

  it('do not pass their lines up to what contains them', () => {
    const full = at('CONTAINER', 'expenses');
    const id = full.members[0].id;
    const p = hide('CONTAINER', 'expenses', [id]);
    expect(p.members.map((m) => m.id)).not.toContain(id);
    expect(p.relations).toEqual(full.relations.filter((r) => r.sourceId !== id && r.targetId !== id));
  });
});

describe('moving the ends of a relation', () => {
  const model = expensesModel();
  const rel = Object.values(model.relations)[0];

  it('reverses it and keeps its words', () => {
    const next = must(retargetRelation(model, rel.id, { sourceId: rel.targetId, targetId: rel.sourceId }));
    expect(next.model.relations[rel.id]).toMatchObject({ sourceId: rel.targetId, targetId: rel.sourceId, label: rel.label });
  });

  it('refuses a pair a new relation would be refused for, and leaves the model alone', () => {
    const out = retargetRelation(model, rel.id, { targetId: rel.sourceId });
    expect(out).toMatchObject({ ok: false, error: { code: 'SELF_RELATION' } });
    expect(model.relations[rel.id].targetId).toBe(rel.targetId);
  });
});
