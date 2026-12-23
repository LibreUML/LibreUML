import { describe, expect, it } from 'vitest';
import {
  addElement,
  addRelation,
  moveElement,
  removeElement,
  removeRelation,
  updateElement,
  updateRelation,
  relationsLostBy,
} from '../repository';
import { emptyArchitectureModel } from '../types';
import { must, expensesModel } from './fixtures';

const base = { viewpoint: 'C4' } as const;

describe('addElement', () => {
  it('adds roots and nested elements', () => {
    let m = emptyArchitectureModel();
    m = must(addElement(m, { ...base, id: 's', type: 'SYSTEM', name: 'S' })).model;
    m = must(addElement(m, { ...base, id: 'c', type: 'CONTAINER', name: 'C', parentId: 's' })).model;
    expect(Object.keys(m.elements)).toEqual(['s', 'c']);
    expect(m.elements.c.parentId).toBe('s');
  });

  it('does not touch the model it was given', () => {
    const before = emptyArchitectureModel();
    addElement(before, { ...base, id: 's', type: 'SYSTEM', name: 'S' });
    expect(before.elements).toEqual({});
  });

  it.each([
    ['a container with no parent', { type: 'CONTAINER' }, 'PARENT_TYPE_NOT_ALLOWED'],
    ['a component directly in a system', { type: 'COMPONENT', parentId: 'expenses' }, 'PARENT_TYPE_NOT_ALLOWED'],
    ['a container in a person', { type: 'CONTAINER', parentId: 'user' }, 'PARENT_TYPE_NOT_ALLOWED'],
    ['a parent that does not exist', { type: 'CONTAINER', parentId: 'nope' }, 'PARENT_NOT_FOUND'],
    ['an unknown type', { type: 'WIDGET' }, 'UNKNOWN_ELEMENT_TYPE'],
    ['an unknown viewpoint', { type: 'SYSTEM', viewpoint: 'NOPE' }, 'UNKNOWN_VIEWPOINT'],
    ['an external container', { type: 'CONTAINER', parentId: 'expenses', external: true }, 'EXTERNAL_NOT_ALLOWED'],
    ['a child of an external system', { type: 'CONTAINER', parentId: 'notif' }, 'EXTERNAL_HAS_CHILDREN'],
    ['a reused id', { id: 'expenses', type: 'SYSTEM' }, 'DUPLICATE_ID'],
  ])('refuses %s', (_label, over, code) => {
    const input = { id: 'x', name: 'X', ...base, ...over };
    const result = addElement(expensesModel(), input as Parameters<typeof addElement>[1]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(code);
  });
});

describe('updateElement', () => {
  it('changes only what the patch names', () => {
    const m = must(updateElement(expensesModel(), 'app', { name: 'App Android', description: 'La app' })).model;
    expect(m.elements.app).toMatchObject({ name: 'App Android', description: 'La app', technology: 'Kotlin' });
  });

  it('clears a field set to undefined', () => {
    const m = must(updateElement(expensesModel(), 'app', { technology: undefined })).model;
    expect('technology' in m.elements.app).toBe(false);
  });

  it('refuses to make a system with parts external', () => {
    const r = updateElement(expensesModel(), 'expenses', { external: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('EXTERNAL_HAS_CHILDREN');
  });

  it('refuses external on a type that cannot be', () => {
    const r = updateElement(expensesModel(), 'db', { external: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('EXTERNAL_NOT_ALLOWED');
  });

  it('reports a missing element', () => {
    const r = updateElement(expensesModel(), 'ghost', { name: 'x' });
    expect(r.ok).toBe(false);
  });
});

describe('moveElement', () => {
  it('moves a container to another system', () => {
    let m = expensesModel();
    m = must(addElement(m, { ...base, id: 'other', type: 'SYSTEM', name: 'Otro' })).model;
    m = must(moveElement(m, 'db', 'other')).model;
    expect(m.elements.db.parentId).toBe('other');
  });

  it('refuses a parent of the wrong type', () => {
    const r = moveElement(expensesModel(), 'db', 'user');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('PARENT_TYPE_NOT_ALLOWED');
  });

  it('refuses to leave the root when the type needs a parent', () => {
    const r = moveElement(expensesModel(), 'db', null);
    expect(r.ok).toBe(false);
  });

  it('refuses to move something into itself', () => {
    const r = moveElement(expensesModel(), 'expenses', 'expenses');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('PARENT_CYCLE');
  });
});

describe('removeElement', () => {
  it('takes the parts and the relations with it, and says which', () => {
    const r = must(removeElement(expensesModel(), 'expenses'));
    expect(r.removedElementIds.sort()).toEqual(['app', 'db', 'expenses', 'ledger', 'ui']);
    expect(r.removedRelationIds.sort()).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
    expect(Object.keys(r.model.elements).sort()).toEqual(['backup', 'notif', 'user']);
    expect(r.model.relations).toEqual({});
  });

  it('leaves what is not involved', () => {
    const r = must(removeElement(expensesModel(), 'ledger'));
    // r5 (ui→ledger) and r6 (ledger→db) touched it; the other four did not.
    expect(Object.keys(r.model.relations).sort()).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(r.model.elements.app).toBeDefined();
  });

  it('can tell beforehand what would be lost', () => {
    // The app's own four, plus r5 and r6 that belong to the components inside it.
    expect(relationsLostBy(expensesModel(), 'app').map((r) => r.id).sort()).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
    expect(relationsLostBy(expensesModel(), 'user').map((r) => r.id)).toEqual(['r1']);
  });
});

describe('relations', () => {
  const rel = { ...base, id: 'rx', type: 'USES', label: 'x' };

  it('adds a relation between two elements', () => {
    const m = must(addRelation(expensesModel(), { ...rel, sourceId: 'user', targetId: 'expenses' })).model;
    expect(m.relations.rx.label).toBe('x');
  });

  it('accepts an empty label: a missing verb is reported, not refused', () => {
    const r = addRelation(expensesModel(), { ...rel, label: '', sourceId: 'user', targetId: 'expenses' });
    expect(r.ok).toBe(true);
  });

  it.each([
    ['a missing end', { sourceId: 'user', targetId: 'ghost' }, 'ENDPOINT_NOT_FOUND'],
    ['itself', { sourceId: 'user', targetId: 'user' }, 'SELF_RELATION'],
    ['an unknown type', { type: 'EATS', sourceId: 'user', targetId: 'expenses' }, 'UNKNOWN_RELATION_TYPE'],
    ['a reused id', { id: 'r1', sourceId: 'user', targetId: 'expenses' }, 'DUPLICATE_ID'],
  ])('refuses a relation with %s', (_label, over, code) => {
    const r = addRelation(expensesModel(), { ...rel, ...over });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe(code);
  });

  it('edits and removes', () => {
    let m = must(updateRelation(expensesModel(), 'r1', { label: 'Anota', technology: 'Toque' })).model;
    expect(m.relations.r1).toMatchObject({ label: 'Anota', technology: 'Toque' });
    m = must(removeRelation(m, 'r1')).model;
    expect(m.relations.r1).toBeUndefined();
    expect(removeRelation(m, 'r1').ok).toBe(false);
  });
});
