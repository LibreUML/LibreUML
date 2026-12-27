import { describe, expect, it } from 'vitest';
import { buildObjectDiagramXmi } from '../objectDiagramXmiExporter';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

const cls = (id: string, name: string, attributeIds: string[] = []) =>
  ({ id, kind: 'CLASS', name, attributeIds, operationIds: [] });
const object = (id: string, classifierId?: string, slots: Record<string, string> = {}) =>
  ({ id, kind: 'OBJECT_INSTANCE', name: id, slots, ...(classifierId ? { classifierId } : {}) });

const model = {
  id: 'm', name: 'M', version: '1', createdAt: 0, updatedAt: 0, packages: {}, interfaces: {}, enums: {}, dataTypes: {},
  operations: {},
  classes: {
    person: cls('person', 'Person', ['born']), client: cls('client', 'Client'),
    order: cls('order', 'Order'), away: cls('away', 'Unrelated'),
  },
  attributes: { born: { id: 'born', kind: 'ATTRIBUTE', name: 'born', type: 'int', visibility: 'private' } },
  objectInstances: {
    ana: object('ana', 'client', { born: '1990 "about"' }),
    first: object('first', 'order'), second: object('second', 'order'),
    loose: object('loose'),
  },
  relations: {
    g: { id: 'g', kind: 'GENERALIZATION', sourceId: 'client', targetId: 'person' },
    places: { id: 'places', kind: 'ASSOCIATION', sourceId: 'person', targetId: 'order' },
    // Between classes that are in the file, but no link is one of it.
    returns: { id: 'returns', kind: 'ASSOCIATION', sourceId: 'person', targetId: 'order' },
    other: { id: 'other', kind: 'ASSOCIATION', sourceId: 'order', targetId: 'away' },
    // Drawn from the order: the ends must still be told apart.
    l: { id: 'l', kind: 'ASSOCIATION', sourceId: 'first', targetId: 'ana' },
    bad: { id: 'bad', kind: 'ASSOCIATION', sourceId: 'first', targetId: 'second' },
  },
} as unknown as SemanticModel;

const view: DiagramView = {
  diagramId: 'd', edges: [],
  nodes: ['ana', 'first', 'second', 'loose'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 0, y: 0 })),
};

const xmi = buildObjectDiagramXmi(model, view, 'Monday');
const doc = new DOMParser().parseFromString(xmi, 'application/xml');
const all = Array.from(doc.getElementsByTagName('*'));
const element = (id: string) => all.find((el) => el.getAttribute('xmi:id') === id);

describe('object diagram XMI', () => {
  it('writes each object with its class and the values of its slots', () => {
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(element('ana')!.getAttribute('classifier')).toBe('client');
    expect(element('loose')!.hasAttribute('classifier')).toBe(false);
    expect(element('ana_born')!.getAttribute('definingFeature')).toBe('born');
    expect(element('ana_born_value')!.getAttribute('value')).toBe('1990 "about"');
  });

  it('writes a link as an instance of the association, each object at its end', () => {
    expect(element('l')!.getAttribute('classifier')).toBe('places');
    expect(element('l_Source_value')!.getAttribute('instance')).toBe('ana');
    expect(element('l_Target_value')!.getAttribute('instance')).toBe('first');
  });

  it('writes a link no association allows as a dependency, having no end to fill', () => {
    expect(['xmi:type', 'client', 'supplier'].map((a) => element('bad')!.getAttribute(a))).toEqual(['uml:Dependency', 'first', 'second']);
    expect(element('other')).toBeUndefined();
    expect(element('returns')).toBeUndefined();
    expect(element('away')).toBeUndefined();
  });

  it('carries the classes and what they inherit, so that nothing points outside', () => {
    expect(element('client')).toBeDefined();
    expect(element('g')!.getAttribute('general')).toBe('person');
    const refs = all.flatMap((el) =>
      ['classifier', 'definingFeature', 'instance', 'general'].flatMap((a) => el.getAttribute(a) ?? []));
    expect(refs.filter((ref) => !element(ref))).toEqual([]);
  });
});
