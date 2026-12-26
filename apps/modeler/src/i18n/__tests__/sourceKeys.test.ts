/**
 * Every wording the source asks for exists. A missing key shows the user either
 * the key itself or the English written as a fallback, whatever their language.
 *
 * Only keys written out literally can be checked; built ones (`a.${b}`) are not.
 */
import { describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import es from '../locales/es.json';

const sources = import.meta.glob(['../../**/*.{ts,tsx}', '!../../**/__test*__/**'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

const flatten = (value: object, prefix = ''): string[] =>
  Object.entries(value).flatMap(([key, v]) =>
    v && typeof v === 'object' ? flatten(v, `${prefix}${key}.`) : [prefix + key]);

/** `t('a.b'` or `i18n.t("a.b"` — a call, not a word ending in t. */
const CALL = /(?<![\w.])(?:i18n\.)?t\(\s*(['"`])([\w-]+(?:\.[\w-]+)+)\1/g;
const PLURALS = ['', '_one', '_other', '_zero', '_plural'];

const used = new Map<string, string>();
for (const [file, source] of Object.entries(sources)) {
  for (const match of source.matchAll(CALL)) used.set(match[2], file);
}

describe.each([['en', en], ['es', es]])('%s has every key the source asks for', (_language, locale) => {
  const keys = new Set(flatten(locale));

  it('and none is missing', () => {
    // The scan must be seeing the source at all.
    expect(used.size).toBeGreaterThan(500);
    const missing = [...used]
      .filter(([key]) => !PLURALS.some((suffix) => keys.has(key + suffix)))
      .map(([key, file]) => `${key}  (${file})`);
    expect(missing).toEqual([]);
  });
});
