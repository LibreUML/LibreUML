/** The wording and grouping of architecture findings, with the real locales. */
import { beforeAll, describe, expect, it } from 'vitest';
import i18next from 'i18next';
import en from '../../../../i18n/locales/en.json';
import es from '../../../../i18n/locales/es.json';
import { archProblemRows } from '../archProblemRows';
import { notationProblems, validateModel } from '../../../../core/architecture';
import type { ArchProblem, ArchitectureModel } from '../../../../core/architecture';

const i18n = i18next.createInstance();

const missing = (name: string): ArchProblem => ({
  code: 'ELEMENT_DESCRIPTION_MISSING', severity: 'warning', subjectId: name, params: { name }, message: '',
});

describe('archProblemRows', () => {
  beforeAll(() => i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }));
  const rows = (problems: ArchProblem[], language: string) => archProblemRows(problems, i18n.getFixedT(language), language);

  it('says one rule once, naming a few and counting the rest', () => {
    expect(rows(['A', 'B', 'C', 'D', 'E'].map(missing), 'en')).toEqual([
      { key: 'ELEMENT_DESCRIPTION_MISSING', severity: 'warning', message: '5 elements have no description: A, B, C and 2 more.' },
    ]);
    expect(rows([missing('A')], 'es')[0].message).toBe('Sin descripción: A. Di en una frase para qué sirve.');
  });

  it('words each other finding in the interface language, type names included', () => {
    const model: ArchitectureModel = {
      elements: { c: { id: 'c', viewpoint: 'C4', type: 'CONTAINER', name: 'App' } },
      relations: {},
    };
    expect(rows(validateModel(model), 'es')[0].message).toBe('«App» (Contenedor) debe estar dentro de otro elemento.');
  });

  it('has words for every finding the core can make, in both languages', () => {
    const element = (id: string, type: string, extra: object = {}) => ({ id, viewpoint: 'C4', type, name: id, ...extra });
    const relation = (id: string, sourceId: string, targetId: string, extra: object = {}) => ({ id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: 'uses', ...extra });
    const broken: ArchitectureModel = {
      elements: {
        unknownView: { ...element('unknownView', 'SYSTEM'), viewpoint: 'X' },
        unknownType: element('unknownType', 'THING'),
        orphan: element('orphan', 'CONTAINER', { parentId: 'nobody' }),
        inPerson: element('inPerson', 'CONTAINER', { parentId: 'person' }),
        person: element('person', 'PERSON'),
        s: element('s', 'SYSTEM', { external: true }),
        c: element('c', 'CONTAINER', { parentId: 's', external: true }),
        d: element('d', 'CONTAINER', { parentId: 's' }),
        loop: element('loop', 'CONTAINER', { parentId: 'loop' }),
      },
      scenarios: {
        story: {
          id: 'story', viewpoint: 'C4', name: 'Story',
          steps: [
            { id: 'a', sourceId: 'person', targetId: 'd', label: '' },
            { id: 'a', sourceId: 'c', targetId: 'nobody', label: 'x' },
            { id: 'b', sourceId: 's', targetId: 'c', label: 'x' },
          ],
        },
      },
      relations: {
        badView: { ...relation('badView', 's', 'person'), viewpoint: 'X' },
        badType: relation('badType', 's', 'person', { type: 'OWNS' }),
        gone: relation('gone', 's', 'nobody'),
        self: relation('self', 's', 's'),
        nested: relation('nested', 's', 'c'),
        blank: relation('blank', 'person', 's', { label: '' }),
        once: relation('once', 'person', 's'),
        twice: relation('twice', 'person', 's'),
        across: relation('across', 'c', 'd'),
      },
    };
    const all = [...validateModel(broken), ...notationProblems(broken)];
    expect(new Set(all.map((p) => p.code)).size).toBeGreaterThan(20);
    // Two findings of one code in one scenario are still two rows.
    const keys = rows(all, 'en').map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const language of ['en', 'es']) {
      for (const row of rows(all, language)) {
        // A missing key comes back as the key itself, a missing value as its braces.
        expect(row.message).not.toMatch(/architecture\.|\{\{/);
      }
    }
  });
});
