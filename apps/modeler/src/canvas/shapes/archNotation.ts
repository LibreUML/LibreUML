/**
 * The words on an architecture drawing. They follow the language of the
 * repository, not of the interface, so a diagram reads the same to whoever
 * opens it — and needs no i18n instance to be drawn or exported.
 */
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import type { ArchLanguage, ReportStrings } from '../../core/architecture';

export type ArchNotation = typeof en.architecture.notation;

const LOCALES = { en, es };

export function archNotation(language: ArchLanguage = 'en'): ArchNotation {
  return LOCALES[language].architecture.notation;
}

export function reportStringsOf(language: ArchLanguage): ReportStrings {
  return LOCALES[language].architecture.report;
}
