import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../../../../i18n/config';
import en from '../../../../i18n/locales/en.json';
import es from '../../../../i18n/locales/es.json';
import { archErrorText } from '../controllers/archErrorText';
import type { ArchError } from '../../../../core/architecture';

/** A record, so that a new code does not compile until it is listed here. */
const CODES: Record<ArchError['code'], true> = {
  UNKNOWN_VIEWPOINT: true, UNKNOWN_ELEMENT_TYPE: true, UNKNOWN_RELATION_TYPE: true, DUPLICATE_ID: true,
  NOT_FOUND: true, PARENT_NOT_FOUND: true, PARENT_TYPE_NOT_ALLOWED: true, PARENT_CYCLE: true,
  EXTERNAL_NOT_ALLOWED: true, EXTERNAL_HAS_CHILDREN: true, ENDPOINT_NOT_FOUND: true, SELF_RELATION: true,
  VIEWPOINT_MISMATCH: true, INSTANCE_TARGET_INVALID: true, REPLICAS_INVALID: true,
};

describe('a refusal of the repository', () => {
  afterEach(() => i18n.changeLanguage('en'));

  it('is worded in both languages for every code', () => {
    for (const words of [en, es]) {
      expect(Object.keys(words.architecture.error).sort()).toEqual(Object.keys(CODES).sort());
    }
  });

  it('is said in the language of the app, not in the words of the core', async () => {
    await i18n.changeLanguage('es');
    const text = archErrorText({ code: 'SELF_RELATION', message: 'An element cannot relate to itself.' });
    expect(text).toBe('Un elemento no puede relacionarse consigo mismo.');
  });
});
