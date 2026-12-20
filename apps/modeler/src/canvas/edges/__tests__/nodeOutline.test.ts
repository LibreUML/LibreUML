import { describe, it, expect } from 'vitest';
import { nodeOutlineOf } from '../nodeOutline';
import type { AnyNodeViewModel } from '../../../adapters/view-models/node.view-model';

const vm = (o: Record<string, unknown>) => o as unknown as AnyNodeViewModel;

describe('nodeOutlineOf', () => {
  it('mantiene el comportamiento previo: caso de uso → elipse, resto → rect', () => {
    expect(nodeOutlineOf(vm({ __brand: 'useCase', id: 'u' }))).toBe('ellipse');
    expect(nodeOutlineOf(vm({ __brand: 'actor', id: 'a' }))).toBe('rect');
    expect(nodeOutlineOf(vm({ id: 'c', sections: [] }))).toBe('rect');
    expect(nodeOutlineOf(undefined)).toBe('rect');
  });

  it('ER: óvalos → elipse; relación Chen → rombo; relación pata de gallo → rect', () => {
    expect(nodeOutlineOf(vm({ __brand: 'erAttribute' }))).toBe('ellipse');
    expect(nodeOutlineOf(vm({ __brand: 'erSpecialization' }))).toBe('ellipse');
    expect(nodeOutlineOf(vm({ __brand: 'erRelationship', notation: 'CHEN' }))).toBe('diamond');
    expect(nodeOutlineOf(vm({ __brand: 'erRelationship', notation: 'CROWS_FOOT' }))).toBe('rect');
    expect(nodeOutlineOf(vm({ __brand: 'erEntity', notation: 'CHEN' }))).toBe('rect');
  });
});
