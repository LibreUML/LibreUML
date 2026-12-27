import { describe, expect, it } from 'vitest';
import { buildComponentDiagramXmi } from '../componentDiagramXmiExporter';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

const component = (id: string, name: string, parentComponentId?: string) =>
  ({ id, kind: 'COMPONENT', name, providedInterfaces: [], requiredInterfaces: [], ...(parentComponentId ? { parentComponentId } : {}) });

const model = {
  id: 'm', name: 'M', version: '1', createdAt: 0, updatedAt: 0, packages: {}, classes: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: { charge: { id: 'charge', kind: 'OPERATION', name: 'charge', parameters: [], visibility: 'public' } },
  interfaces: {
    pay: { id: 'pay', kind: 'INTERFACE', name: 'Payments', operationIds: ['charge'] },
    other: { id: 'other', kind: 'INTERFACE', name: 'Unrelated', operationIds: [] },
  },
  components: {
    shop: component('shop', 'Shop'), cart: component('cart', 'Cart', 'shop'),
    billing: component('billing', 'Billing'), away: component('away', 'Unrelated'),
  },
  relations: {
    p: { id: 'p', kind: 'REALIZATION', sourceId: 'billing', targetId: 'pay' },
    u: { id: 'u', kind: 'USAGE', sourceId: 'cart', targetId: 'pay' },
    d: { id: 'd', kind: 'DEPENDENCY', sourceId: 'shop', targetId: 'billing', name: 'bills with' },
    x: { id: 'x', kind: 'DEPENDENCY', sourceId: 'away', targetId: 'shop' },
  },
} as unknown as SemanticModel;

const view: DiagramView = {
  diagramId: 'd', edges: [],
  nodes: ['shop', 'billing'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 0, y: 0 })),
};

const xmi = buildComponentDiagramXmi(model, view, 'Modules');
const doc = new DOMParser().parseFromString(xmi, 'application/xml');
const all = Array.from(doc.getElementsByTagName('*'));
const element = (id: string) => all.find((el) => el.getAttribute('xmi:id') === id);

describe('component diagram XMI', () => {
  it('nests the parts in their component, drawn or not', () => {
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    expect(element('cart')!.parentElement).toBe(element('shop'));
    expect(element('away')).toBeUndefined();
    expect(element('other')).toBeUndefined();
  });

  it('writes what each component provides, requires and depends on', () => {
    expect(element('p')!.parentElement).toBe(element('billing'));
    expect(element('p')!.getAttribute('contract')).toBe('pay');
    expect(element('u')!.getAttribute('xmi:type')).toBe('uml:Usage');
    expect(element('d')!.getAttribute('name')).toBe('bills with');
    expect(element('x')).toBeUndefined();
  });

  it('carries the interface with its operations, so that nothing points outside', () => {
    expect(element('charge')!.parentElement).toBe(element('pay'));
    const refs = all.flatMap((el) => ['client', 'supplier', 'contract'].flatMap((a) => el.getAttribute(a) ?? []));
    expect(refs.filter((ref) => !element(ref))).toEqual([]);
  });
});
