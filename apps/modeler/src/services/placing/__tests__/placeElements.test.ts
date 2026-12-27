import { describe, expect, it } from 'vitest';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';
import { emptyModel } from '../../../store/emptyModel';
import { placeElements } from '../placeElements';

const make = (parts: Record<string, Record<string, object>>): SemanticModel => Object.assign(emptyModel('m'), Object.fromEntries(
  Object.entries(parts).map(([key, all]) => [key, Object.fromEntries(Object.entries(all).map(([id, e]) => [id, { id, ...e }]))]),
)) as SemanticModel;
const original = (id: string) => id.replace('x:', '');

describe('an element the model already has', () => {
  it('is found by the id it left with, whatever it is called now', () => {
    const target = make({ actors: { a: { kind: 'ACTOR', name: 'Client' }, b: { kind: 'ACTOR', name: 'Buyer' } } });
    const { ids, matched } = placeElements(target, make({ actors: { 'x:a': { kind: 'ACTOR', name: 'Buyer' } } }), original);
    expect(ids.get('x:a')).toBe('a');
    expect([...matched]).toEqual(['x:a']);
    expect(target.actors.a.name).toBe('Client');
  });

  it('is not guessed when two have the name, nor taken twice', () => {
    const target = make({ actors: { a: { kind: 'ACTOR', name: 'Buyer' }, b: { kind: 'ACTOR', name: 'Buyer' } }, useCases: { u: { kind: 'USECASE', name: 'Pay' } } });
    const { matched } = placeElements(target, make({
      actors: { 'x:1': { kind: 'ACTOR', name: 'Buyer' } }, useCases: { 'x:2': { kind: 'USECASE', name: 'Pay' }, 'x:3': { kind: 'USECASE', name: 'Pay' } },
    }), original);
    expect([...matched]).toEqual(['x:2']);
    expect(Object.keys(target.actors)).toHaveLength(3);
    expect(Object.keys(target.useCases)).toHaveLength(2);
  });

  it('gains what it did not say, and keeps what it said and where it is', () => {
    const target = make({
      classes: { c: { kind: 'CLASS', name: 'Customer', attributeIds: [], operationIds: [] } },
      actors: { a: { kind: 'ACTOR', name: 'Customer', documentation: 'mine' } },
      components: { w: { kind: 'COMPONENT', name: 'Web' }, k: { kind: 'COMPONENT', name: 'Cart' } },
    });
    placeElements(target, make({
      classes: { 'x:c': { kind: 'CLASS', name: 'Customer', attributeIds: [], operationIds: [] } },
      actors: { 'x:a': { kind: 'ACTOR', name: 'Customer', documentation: 'theirs', classId: 'x:c' } },
      components: { 'x:w': { kind: 'COMPONENT', name: 'Web' }, 'x:k': { kind: 'COMPONENT', name: 'Cart', parentComponentId: 'x:w', documentation: 'new' } },
    }), original);
    expect(target.actors.a).toMatchObject({ documentation: 'mine', classId: 'c' });
    expect(target.components.k).toMatchObject({ documentation: 'new' });
    expect(target.components.k).not.toHaveProperty('parentComponentId');
  });

  it('two objects are the same with one name and one class', () => {
    const objects = (id: string, classId: string) => ({ [id]: { kind: 'OBJECT_INSTANCE', name: 'ana', classifierId: classId, slots: {} } });
    const classes = (id: string) => ({ [id]: { kind: 'CLASS', name: 'Person', attributeIds: [], operationIds: [] } });
    const target = make({ classes: { ...classes('c'), d: { kind: 'CLASS', name: 'Dog', attributeIds: [], operationIds: [] } }, objectInstances: objects('o', 'c') });
    placeElements(target, make({ classes: classes('x:c'), objectInstances: objects('x:o', 'x:c') }));
    expect(Object.keys(target.objectInstances)).toEqual(['o']);
    placeElements(target, make({ classes: { 'x:d': { kind: 'CLASS', name: 'Dog', attributeIds: [], operationIds: [] } }, objectInstances: objects('x:p', 'x:d') }));
    expect(Object.keys(target.objectInstances)).toHaveLength(2);
  });
});
