import { describe, expect, it } from 'vitest';
import { project } from '../projection';
import { addElement, addRelation, moveElement } from '../repository';
import { emptyArchitectureModel } from '../types';
import { validateModel } from '../validate';
import { getViewpoint, listViewpoints } from '../viewpoints';
import type { Viewpoint } from '../types';
import { must } from './fixtures';

/**
 * A second viewpoint, written only as data, to prove the core has no C4 in it.
 * Processes, data stores and external entities, with flows between them; a
 * process may be broken down into sub-processes.
 */
const FLOW: Viewpoint = {
  id: 'FLOW',
  elementTypes: {
    PROCESS: { parents: [null, 'PROCESS'], canBeExternal: false },
    STORE: { parents: [null], canBeExternal: false },
    ENTITY: { parents: [null], canBeExternal: true },
  },
  relationTypes: {
    FLOWS: {
      pairs: [
        ['PROCESS', 'PROCESS'],
        ['PROCESS', 'STORE'],
        ['STORE', 'PROCESS'],
        ['ENTITY', 'PROCESS'],
        ['PROCESS', 'ENTITY'],
      ],
    },
  },
  levels: {
    LEVEL0: { scopeType: null, memberTypes: ['PROCESS', 'STORE', 'ENTITY'], neighbourTypes: [] },
    LEVEL1: { scopeType: 'PROCESS', memberTypes: ['PROCESS'], neighbourTypes: ['STORE', 'ENTITY', 'PROCESS'] },
  },
  rules: { forbidHierarchicalRelations: false, labelRequired: false, externalIsAtomic: false },
};

const lookup = (id: string) => (id === 'FLOW' ? FLOW : getViewpoint(id));
const flow = { viewpoint: 'FLOW' } as const;

describe('a viewpoint is data', () => {
  it('ships C4 and nothing else is wired in', () => {
    expect(listViewpoints().map((v) => v.id)).toEqual(['C4']);
  });

  it('runs the same operations, projection and validation with no change to the core', () => {
    let m = emptyArchitectureModel();
    const add = (id: string, type: string, extra: object = {}) => {
      m = must(addElement(m, { ...flow, id, type, name: id, ...extra }, lookup)).model;
    };
    add('customer', 'ENTITY');
    add('orders', 'STORE');
    add('take', 'PROCESS');
    add('check', 'PROCESS', { parentId: 'take' });
    m = must(addRelation(m, { ...flow, id: 'f1', type: 'FLOWS', sourceId: 'customer', targetId: 'check', label: 'order' }, lookup)).model;
    m = must(addRelation(m, { ...flow, id: 'f2', type: 'FLOWS', sourceId: 'check', targetId: 'orders', label: 'save' }, lookup)).model;

    const level0 = project(m, 'FLOW', 'LEVEL0', null, lookup);
    expect(level0.ok && level0.projection.relations.map((r) => `${r.sourceId}>${r.targetId}`).sort()).toEqual(['customer>take', 'take>orders']);

    const level1 = project(m, 'FLOW', 'LEVEL1', 'take', lookup);
    expect(level1.ok && level1.projection.neighbours.map((n) => n.id).sort()).toEqual(['customer', 'orders']);

    expect(validateModel(m, lookup)).toEqual([]);
  });

  it('enforces its own pairs: a store cannot flow into a store', () => {
    let m = emptyArchitectureModel();
    m = must(addElement(m, { ...flow, id: 'a', type: 'STORE', name: 'a' }, lookup)).model;
    m = must(addElement(m, { ...flow, id: 'b', type: 'STORE', name: 'b' }, lookup)).model;
    m = must(addRelation(m, { ...flow, id: 'f', type: 'FLOWS', sourceId: 'a', targetId: 'b', label: 'x' }, lookup)).model;
    expect(validateModel(m, lookup).map((p) => p.code)).toEqual(['RELATION_PAIR_NOT_ALLOWED']);
  });

  it('applies its own rules: no label required, so none is reported', () => {
    let m = emptyArchitectureModel();
    m = must(addElement(m, { ...flow, id: 'e', type: 'ENTITY', name: 'e' }, lookup)).model;
    m = must(addElement(m, { ...flow, id: 'p', type: 'PROCESS', name: 'p' }, lookup)).model;
    m = must(addRelation(m, { ...flow, id: 'f', type: 'FLOWS', sourceId: 'e', targetId: 'p', label: '' }, lookup)).model;
    expect(validateModel(m, lookup)).toEqual([]);
  });

  it('detects a loop in a viewpoint where nesting a type in itself is legal', () => {
    let m = emptyArchitectureModel();
    m = must(addElement(m, { ...flow, id: 'a', type: 'PROCESS', name: 'a' }, lookup)).model;
    m = must(addElement(m, { ...flow, id: 'b', type: 'PROCESS', name: 'b', parentId: 'a' }, lookup)).model;
    const r = moveElement(m, 'a', 'b', lookup);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('PARENT_CYCLE');
  });

  it('does not know the viewpoint without the lookup', () => {
    const r = addElement(emptyArchitectureModel(), { ...flow, id: 'x', type: 'STORE', name: 'x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('UNKNOWN_VIEWPOINT');
  });
});
