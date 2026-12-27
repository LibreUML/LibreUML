/** Two classes with one name: the exported type is the one the member means. */
import { describe, it, expect } from 'vitest';
import { XmiConverterService } from '../xmiConverter.service';
import { irAttributeToClassAttribute, irOperationToClassMethod } from '../vfsExport.service';
import type { DomainNode } from '../../core/domain/models/nodes';

const person = (id: string) =>
  ({ id, type: 'CLASS', name: 'Persona', attributes: [], methods: [], createdAt: 0, updatedAt: 0 }) as unknown as DomainNode;

const house = (typeRefs?: Record<string, string>) => ({
  id: 'casa', type: 'CLASS', name: 'Casa', createdAt: 0, updatedAt: 0,
  attributes: [irAttributeToClassAttribute({ id: 'dueno', kind: 'ATTRIBUTE', name: 'dueno', type: 'Persona', visibility: 'private', typeRefs })],
  methods: [irOperationToClassMethod({
    id: 'op', kind: 'OPERATION', name: 'vender', returnType: 'Persona', visibility: 'public',
    parameters: [{ name: 'a', type: 'Persona' }], typeRefs,
  })],
}) as unknown as DomainNode;

const out = (nodes: DomainNode[]) => XmiConverterService.exportToXmi('d', 'T', nodes, [], new Map());
const typesOf = (xml: string) =>
  ['xmi:id="dueno"', 'xmi:id="op_in0"', 'xmi:id="op_return"'].map((id) =>
    xml.split('\n').find((line) => line.includes(id))?.match(/ type="([^"]+)"/)?.[1]);

describe('XMI types by reference', () => {
  it('names the class each member means, not the first with that name', () => {
    expect(typesOf(out([person('p1'), person('p2'), house({ Persona: 'p2' })]))).toEqual(['p2', 'p2', 'p2']);
  });

  it('does not fall back to a namesake when the one it means is not exported', () => {
    expect(typesOf(out([person('p1'), house({ Persona: 'p2' })]))).toEqual([undefined, undefined, undefined]);
  });

  it('goes by name in a file without references', () => {
    expect(typesOf(out([person('p1'), house()]))).toEqual(['p1', 'p1', 'p1']);
  });
});
