import { describe, expect, it } from 'vitest';
import { creatableTypes, levelsOpenedBy, parentForNew } from '../placement';
import { project } from '../projection';
import { must, expensesModel } from './fixtures';
import { addElement } from '../repository';

describe('placement', () => {
  it('lists what each C4 level can create', () => {
    expect(creatableTypes('C4', 'CONTEXT').sort()).toEqual(['PERSON', 'SYSTEM']);
    expect(creatableTypes('C4', 'CONTAINER').sort()).toEqual(['CONTAINER', 'PERSON', 'SYSTEM']);
    expect(creatableTypes('C4', 'COMPONENT').sort()).toEqual(['COMPONENT', 'CONTAINER', 'PERSON', 'SYSTEM']);
    expect(creatableTypes('C4', 'NOPE')).toEqual([]);
    expect(creatableTypes('NOPE', 'CONTEXT')).toEqual([]);
  });

  it('puts a level\'s own members under the scope and neighbours at the top', () => {
    expect(parentForNew('C4', 'CONTEXT', null, 'SYSTEM')).toBeNull();
    expect(parentForNew('C4', 'CONTAINER', 'expenses', 'CONTAINER')).toBe('expenses');
    expect(parentForNew('C4', 'CONTAINER', 'expenses', 'PERSON')).toBeNull();
    expect(parentForNew('C4', 'COMPONENT', 'app', 'COMPONENT')).toBe('app');
    // A component cannot be drawn on a context diagram.
    expect(parentForNew('C4', 'CONTEXT', null, 'COMPONENT')).toBeUndefined();
    expect(parentForNew('C4', 'NOPE', null, 'SYSTEM')).toBeUndefined();
  });

  it('knows which levels open from which type', () => {
    expect(levelsOpenedBy('C4', { type: 'SYSTEM' })).toEqual(['SYSTEM_CONTEXT', 'CONTAINER']);
    expect(levelsOpenedBy('C4', { type: 'CONTAINER' })).toEqual(['COMPONENT']);
    expect(levelsOpenedBy('C4', { type: 'COMPONENT' })).toEqual([]);
    expect(levelsOpenedBy('C4', { type: 'PERSON' })).toEqual([]);
  });

  it('opens nothing from a system that is not ours to take apart', () => {
    expect(levelsOpenedBy('C4', { type: 'SYSTEM', external: true })).toEqual([]);
  });

  it('creates a new system beside the subject of a context diagram, never inside it', () => {
    expect(creatableTypes('C4', 'SYSTEM_CONTEXT').sort()).toEqual(['PERSON', 'SYSTEM']);
    expect(parentForNew('C4', 'SYSTEM_CONTEXT', 'shop', 'SYSTEM')).toBeNull();
    expect(parentForNew('C4', 'SYSTEM_CONTEXT', 'shop', 'CONTAINER')).toBeUndefined();
  });
});

describe('projection with pinned neighbours', () => {
  it('keeps a neighbour the user placed even before anything relates it to the scope', () => {
    const m = must(addElement(expensesModel(), { id: 'lonely', viewpoint: 'C4', type: 'PERSON', name: 'Zed' })).model;
    const without = project(m, 'C4', 'CONTAINER', 'expenses');
    const withPin = project(m, 'C4', 'CONTAINER', 'expenses', undefined, { pinned: ['lonely'] });
    if (!without.ok || !withPin.ok) throw new Error('projection failed');
    expect(without.projection.neighbours.map((e) => e.id)).not.toContain('lonely');
    expect(withPin.projection.neighbours.map((e) => e.id)).toContain('lonely');
  });

  it('ignores a pin that does not belong on the level', () => {
    const m = expensesModel();
    const r = project(m, 'C4', 'CONTAINER', 'expenses', undefined, { pinned: ['ui', 'db', 'expenses', 'ghost'] });
    if (!r.ok) throw new Error('projection failed');
    // ui is a component (not a neighbour type), db is a member, expenses is the scope, ghost does not exist.
    expect(r.projection.neighbours.map((e) => e.id).sort()).toEqual(['backup', 'notif', 'user']);
  });
});
