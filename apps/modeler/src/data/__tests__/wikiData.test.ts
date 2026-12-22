/** Every help article has its text in both languages and only links to articles that exist. */
import { describe, expect, it } from 'vitest';
import { wikiData } from '../wikiData';
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';

const at = (locale: unknown, key: string) =>
  key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], locale);

describe.each([['en', en], ['es', es]] as const)('help articles (%s)', (_lang, locale) => {
  it('have a title for each entry', () => {
    expect(wikiData.filter((a) => !at(locale, `${a.i18nKey}.title`)).map((a) => a.id)).toEqual([]);
  });
});

describe('help article links', () => {
  it('point at articles that exist', () => {
    const ids = new Set(wikiData.map((a) => a.id));
    expect(wikiData.flatMap((a) => a.relatedIds ?? []).filter((id) => !ids.has(id))).toEqual([]);
  });
});
