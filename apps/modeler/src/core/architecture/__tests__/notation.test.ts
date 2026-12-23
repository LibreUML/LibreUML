import { describe, expect, it } from 'vitest';
import { notationLanguageOf, notationProblems, toArchLanguage } from '../notation';
import type { ArchitectureModel } from '../types';

const element = (id: string, type: string, extra: object = {}) => ({ id, viewpoint: 'C4', type, name: id, ...extra });
const relation = (id: string, sourceId: string, targetId: string, extra: object = {}) => ({
  id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: 'Reads orders from', ...extra,
});
const model = (elements: ReturnType<typeof element>[], relations: ReturnType<typeof relation>[] = []): ArchitectureModel => ({
  elements: Object.fromEntries(elements.map((e) => [e.id, e])),
  relations: Object.fromEntries(relations.map((r) => [r.id, r])),
});
const found = (m: ArchitectureModel) => notationProblems(m).map((p) => `${p.code}:${p.subjectId}`).sort();

const described = { description: 'does a thing' };
const built = { ...described, technology: 'Kotlin' };

describe('the language of the notation', () => {
  it('follows the interface language family', () => {
    expect([toArchLanguage('es-CO'), toArchLanguage('ES'), toArchLanguage('en-US'), toArchLanguage('fr'), toArchLanguage(undefined)])
      .toEqual(['es', 'es', 'en', 'en', 'en']);
  });

  it('is what was chosen; else English for what is already drawn; else that of whoever starts', () => {
    expect(notationLanguageOf({ archLanguage: 'es', archElements: {} }, 'en')).toBe('es');
    expect(notationLanguageOf({ archElements: { a: {} } }, 'es')).toBe('en');
    expect(notationLanguageOf({ archElements: {} }, 'es')).toBe('es');
    expect(notationLanguageOf(null, 'es')).toBe('es');
  });
});

describe('notationProblems', () => {
  it('asks every element what it is for', () => {
    const m = model([element('p', 'PERSON'), element('s', 'SYSTEM', { description: '   ' }), element('ok', 'SYSTEM', described)]);
    expect(found(m)).toEqual(['ELEMENT_DESCRIPTION_MISSING:p', 'ELEMENT_DESCRIPTION_MISSING:s']);
  });

  it('asks containers and components, not systems, what they are built with', () => {
    const m = model([
      element('s', 'SYSTEM', described),
      element('c', 'CONTAINER', { ...described, parentId: 's' }),
      element('k', 'COMPONENT', { ...described, parentId: 'c' }),
    ]);
    expect(found(m)).toEqual(['ELEMENT_TECHNOLOGY_MISSING:c', 'ELEMENT_TECHNOLOGY_MISSING:k']);
  });

  it('asks for a protocol only where the talk leaves a container', () => {
    const parts = [
      element('u', 'PERSON', described),
      element('s', 'SYSTEM', described),
      element('a', 'CONTAINER', { ...built, parentId: 's' }),
      element('b', 'CONTAINER', { ...built, parentId: 's' }),
      element('a1', 'COMPONENT', { ...built, parentId: 'a' }),
      element('a2', 'COMPONENT', { ...built, parentId: 'a' }),
    ];
    const m = model(parts, [
      relation('across', 'a', 'b'),
      relation('fromInside', 'a1', 'b'),
      relation('inside', 'a1', 'a2'),
      relation('person', 'u', 'a'),
      relation('said', 'b', 'a', { technology: 'HTTPS' }),
    ]);
    expect(found(m)).toEqual(['RELATION_TECHNOLOGY_MISSING:across', 'RELATION_TECHNOLOGY_MISSING:fromInside']);
  });

  it('marks a verb that says nothing, in either language', () => {
    const two = [element('x', 'SYSTEM', described), element('y', 'SYSTEM', described)];
    const m = model(two, [
      relation('en', 'x', 'y', { label: '  Uses ' }),
      relation('es', 'y', 'x', { label: 'Conecta   con' }),
      relation('fine', 'x', 'y', { label: 'Uses the payment API of' }),
      relation('empty', 'y', 'x', { label: '' }),
    ]);
    expect(found(m)).toEqual(['RELATION_LABEL_VAGUE:en', 'RELATION_LABEL_VAGUE:es']);
  });
});
