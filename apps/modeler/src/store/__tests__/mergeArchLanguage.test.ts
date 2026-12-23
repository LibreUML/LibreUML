/** Which language an architecture has once two repositories become one. */
import { describe, expect, it } from 'vitest';
import { mergeElementsInto } from '../model.store';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const repository = (extra: object = {}) => ({ updatedAt: 1, ...extra }) as unknown as SemanticModel;
const element = { a: { id: 'a', viewpoint: 'C4', type: 'SYSTEM', name: 'A' } };

describe('mergeElementsInto and the diagram language', () => {
  const merged = (target: SemanticModel, incoming: object) => {
    mergeElementsInto(target, incoming as Partial<SemanticModel>);
    return target.archLanguage;
  };

  it('keeps what the receiving repository chose or was drawn in', () => {
    expect(merged(repository({ archLanguage: 'en' }), { archLanguage: 'es', archElements: element })).toBe('en');
    expect(merged(repository({ archElements: element }), { archLanguage: 'es', archElements: element })).toBeUndefined();
  });

  it('adopts the arriving language when there was no architecture', () => {
    expect(merged(repository(), { archLanguage: 'es', archElements: element })).toBe('es');
    expect(merged(repository(), { archElements: element })).toBe('en');
    expect(merged(repository(), { classes: {} })).toBeUndefined();
  });
});
