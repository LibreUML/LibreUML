import { describe, expect, it } from 'vitest';
import { creatableTypes, levelOpenedBy, parentForNew } from '../placement';
import { project } from '../projection';
import { must, tarroModel } from './fixtures';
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
    expect(parentForNew('C4', 'CONTAINER', 'tarro', 'CONTAINER')).toBe('tarro');
    expect(parentForNew('C4', 'CONTAINER', 'tarro', 'PERSON')).toBeNull();
    expect(parentForNew('C4', 'COMPONENT', 'app', 'COMPONENT')).toBe('app');
    // A component cannot be drawn on a context diagram.
    expect(parentForNew('C4', 'CONTEXT', null, 'COMPONENT')).toBeUndefined();
    expect(parentForNew('C4', 'NOPE', null, 'SYSTEM')).toBeUndefined();
  });

  it('knows which level opens from which type', () => {
    expect(levelOpenedBy('C4', 'SYSTEM')).toBe('CONTAINER');
    expect(levelOpenedBy('C4', 'CONTAINER')).toBe('COMPONENT');
    expect(levelOpenedBy('C4', 'COMPONENT')).toBeNull();
    expect(levelOpenedBy('C4', 'PERSON')).toBeNull();
  });
});

describe('projection with pinned neighbours', () => {
  it('keeps a neighbour the user placed even before anything relates it to the scope', () => {
    const m = must(addElement(tarroModel(), { id: 'lonely', viewpoint: 'C4', type: 'PERSON', name: 'Zed' })).model;
    const without = project(m, 'C4', 'CONTAINER', 'tarro');
    const withPin = project(m, 'C4', 'CONTAINER', 'tarro', undefined, { pinned: ['lonely'] });
    if (!without.ok || !withPin.ok) throw new Error('projection failed');
    expect(without.projection.neighbours.map((e) => e.id)).not.toContain('lonely');
    expect(withPin.projection.neighbours.map((e) => e.id)).toContain('lonely');
  });

  it('ignores a pin that does not belong on the level', () => {
    const m = tarroModel();
    const r = project(m, 'C4', 'CONTAINER', 'tarro', undefined, { pinned: ['ui', 'db', 'tarro', 'ghost'] });
    if (!r.ok) throw new Error('projection failed');
    // ui is a component (not a neighbour type), db is a member, tarro is the scope, ghost does not exist.
    expect(r.projection.neighbours.map((e) => e.id).sort()).toEqual(['backup', 'notif', 'user']);
  });
});
