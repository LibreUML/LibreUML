/** What a class diagram says, said again in XMI: nothing it knows is lost on the way. */
import { describe, expect, it } from 'vitest';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { buildClassDiagramXmi } from '../classDiagramXmiExporter';

type Fields = Record<string, unknown>;
const cls = (id: string, name: string, extra: Fields = {}) => ({ id, kind: 'CLASS', name, attributeIds: [], operationIds: [], ...extra });
const attribute = (id: string, type: string, extra: Fields = {}) => ({ id, kind: 'ATTRIBUTE', name: id, type, visibility: 'private', ...extra });
const model = (parts: Fields): SemanticModel => ({
  id: 'm', name: '', version: '1', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {}, relations: {}, ...parts,
}) as unknown as SemanticModel;
const byIds = (...all: { id: string }[]) => Object.fromEntries(all.map((e) => [e.id, e]));

function write(parts: Fields, view: DiagramView | null = null) {
  const xml = buildClassDiagramXmi(model(parts), view, 'Shop');
  const all = [...new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('*')];
  const byId = (id: string) => all.find((e) => e.getAttribute('xmi:id') === id)!;
  return { xml, byId, get: (id: string, ...names: string[]) => names.map((n) => byId(id)?.getAttribute(n) ?? null) };
}

describe('class diagram XMI', () => {
  it('puts each class in its package, and a package in the one around it', () => {
    const { byId } = write({
      packages: byIds({ id: 'p', kind: 'PACKAGE', name: 'shop.sales' } as never),
      classes: byIds(cls('a', 'Order', { packageName: 'shop.sales' }), cls('b', 'Clock')),
    });

    expect([byId('a').parentElement, byId('p').parentElement, byId('b').parentElement].map((e) => e!.getAttribute('name')))
      .toEqual(['sales', 'shop', 'Shop']);
  });

  it('names an association and its ends as the model does, with their multiplicity', () => {
    const { byId, get } = write({
      classes: byIds(cls('c', 'Customer'), cls('o', 'Order')),
      relations: byIds({
        id: 'r', kind: 'ASSOCIATION', name: 'places', sourceId: 'c', targetId: 'o',
        sourceEnd: { elementId: 'c', role: 'buyer', multiplicity: '1' }, targetEnd: { elementId: 'o', multiplicity: '1..*', isNavigable: true },
      } as never),
    });

    expect(get('r', 'name', 'navigableOwnedEnd')).toEqual(['places', 'r_endTarget']);
    expect([get('r_endSource', 'name', 'type'), get('r_endTarget', 'name', 'type')]).toEqual([['buyer', 'c'], [null, 'o']]);
    expect([...byId('r_endTarget').children].map((e) => e.getAttribute('value'))).toEqual(['1', '*']);
  });

  it('marks as composite the end that is the part: the diamond is drawn at the target', () => {
    const { get } = write({
      classes: byIds(cls('line', 'Line'), cls('order', 'Order')),
      relations: byIds({ id: 'r', kind: 'COMPOSITION', sourceId: 'line', targetId: 'order' } as never),
    });

    expect([get('r_endSource', 'type', 'aggregation'), get('r_endTarget', 'type', 'aggregation')]).toEqual([['line', 'composite'], ['order', null]]);
  });

  it('keeps the kind of every other line', () => {
    const line = (kind: string, sourceId: string, targetId: string) => ({ id: kind, kind, sourceId, targetId });
    const { byId } = write({
      classes: byIds(cls('a', 'A'), cls('b', 'B')), interfaces: byIds({ id: 'i', kind: 'INTERFACE', name: 'I', operationIds: [] } as never),
      relations: byIds(line('GENERALIZATION', 'a', 'b'), line('REALIZATION', 'a', 'i'), line('USAGE', 'b', 'i'), line('DEPENDENCY', 'b', 'a')),
    });

    expect(['GENERALIZATION', 'REALIZATION', 'USAGE', 'DEPENDENCY'].map((id) => byId(id).getAttribute('xmi:type')))
      .toEqual(['uml:Generalization', 'uml:InterfaceRealization', 'uml:Usage', 'uml:Dependency']);
  });

  it('writes what a member has besides its name', () => {
    const { byId, get } = write({
      classes: byIds(cls('c', 'C', { attributeIds: ['count', 'tags'], operationIds: ['find'], documentation: 'Counts' })),
      attributes: byIds(attribute('count', 'int', { isStatic: true, defaultValue: '0', visibility: 'protected' }), attribute('tags', 'String[]')),
      operations: byIds({ id: 'find', kind: 'OPERATION', name: 'find', visibility: 'package', returnType: 'C[]', parameters: [{ name: 'by', type: 'Map<K, V>' }] } as never),
    });

    expect(get('count', 'visibility', 'isStatic', 'type')).toEqual(['protected', 'true', 'PT_int']);
    expect(byId('count_default').textContent!.trim()).toBe('0');
    expect(get('tags', 'type')).toEqual(['PT_String']);
    expect(get('tags_upper', 'value')).toEqual(['*']);
    expect(get('find_return', 'type', 'direction')).toEqual(['c', 'return']);
    // A type that is no class of the diagram is declared, whatever its name.
    expect(get(get('find_in0', 'type')[0]!, 'name')).toEqual(['Map<K, V>']);
    expect(byId('c_doc').textContent!.trim()).toBe('Counts');
  });

  describe('a class with parameters', () => {
    const parameters = (extra: Fields) => {
      const { xml } = write({ classes: byIds(cls('box', 'Box', extra)) });
      return [...xml.matchAll(/ownedParameteredElement [^>]*name="([^"]*)"/g)].map((m) => m[1]);
    };

    it('writes one template parameter for each', () => {
      expect(parameters({ generics: '<K, V extends Map<K, V>>' })).toEqual(['K', 'V extends Map&lt;K, V&gt;']);
      expect(parameters({ generics: '<K, V>', stereotypes: ['<T>'] })).toEqual(['K', 'V']);
      expect(parameters({ stereotypes: ['<T>'] })).toEqual(['T']);
    });

    it('does not take a stereotype for one: it is a keyword', () => {
      expect(parameters({ stereotypes: ['entity'] })).toEqual([]);
      expect(write({ classes: byIds(cls('box', 'Box', { stereotypes: ['entity'] })) }).get('box_keyword0', 'key')).toEqual(['entity']);
    });
  });

  describe('two classes with one name', () => {
    const house = (typeRefs?: Record<string, string>) => ({
      attributes: byIds(attribute('owner', 'Person', { typeRefs })),
      operations: byIds({ id: 'sell', kind: 'OPERATION', name: 'sell', returnType: 'Person', parameters: [{ name: 'to', type: 'Person' }], typeRefs } as never),
    });
    const typesOf = (people: string[], refs?: Record<string, string>) => {
      const { get } = write({ classes: byIds(...people.map((id) => cls(id, 'Person')), cls('house', 'House', { attributeIds: ['owner'], operationIds: ['sell'] })), ...house(refs) });
      return ['owner', 'sell_in0', 'sell_return'].map((id) => get(id, 'type')[0]);
    };

    it('names the one each member means', () => {
      expect(typesOf(['p1', 'p2'], { Person: 'p2' })).toEqual(['p2', 'p2', 'p2']);
    });
    it('does not take the other when that one is not in the file', () => {
      expect(typesOf(['p1'], { Person: 'p2' })).toEqual(['PT_Person', 'PT_Person', 'PT_Person']);
    });
    it('goes by name in a model without references', () => {
      expect(typesOf(['p1'])).toEqual(['p1', 'p1', 'p1']);
    });
  });

  it('takes only what the diagram draws, with its notes', () => {
    const view = { diagramId: 'd', edges: [], nodes: [{ id: 'v', elementId: 'a', x: 0, y: 0 }, { id: 'n', elementId: '', x: 0, y: 0, content: 'Why' }] } as DiagramView;
    const { byId } = write({
      classes: byIds(cls('a', 'A'), cls('b', 'B')), relations: byIds({ id: 'r', kind: 'DEPENDENCY', sourceId: 'a', targetId: 'b' } as never),
    }, view);

    expect([byId('a'), byId('b'), byId('r')].map(Boolean)).toEqual([true, false, false]);
    expect(byId('n').textContent!.trim()).toBe('Why');
  });
});
