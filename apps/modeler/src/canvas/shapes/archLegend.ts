/**
 * The key of an architecture diagram: what each colour and line on it means.
 * Only what is actually drawn is listed, so it never explains something absent.
 * The wording matches the tags on the shapes.
 */
import type { ArchLanguage } from '../../core/architecture';
import { archFill } from './ArchElementShape';
import { archNotation } from './archNotation';

export interface ArchLegendRow {
  label: string;
  /** A filled box for an element, a line for a relationship. */
  fill?: string;
  dashed?: boolean;
}

const KINDS = [
  { type: 'PERSON', external: false, word: 'PERSON' },
  { type: 'PERSON', external: true, word: 'PERSON_EXTERNAL' },
  { type: 'SYSTEM', external: false, word: 'SYSTEM' },
  { type: 'SYSTEM', external: true, word: 'SYSTEM_EXTERNAL' },
  { type: 'CONTAINER', external: false, word: 'CONTAINER' },
  { type: 'COMPONENT', external: false, word: 'COMPONENT' },
  { type: 'INFRA_NODE', external: false, word: 'INFRA_NODE' },
] as const;

/** The grey of a deployment node's outline. */
const FRAME_KEY = '#8a93a6';

export function archLegendRows(
  elements: readonly { elementType: string; external: boolean }[],
  lines: readonly { dashed: boolean; step?: boolean }[],
  language: ArchLanguage = 'en',
): ArchLegendRow[] {
  const words = archNotation(language).legend;
  const rows: ArchLegendRow[] = KINDS.filter((k) =>
    elements.some((e) => e.elementType === k.type && e.external === k.external),
  ).map((k) => ({ label: words[k.word], fill: archFill({ elementType: k.type, external: k.external }).fill }));
  if (elements.some((e) => e.elementType === 'DEPLOYMENT_NODE')) rows.push({ label: words.DEPLOYMENT_NODE, fill: FRAME_KEY });
  if (lines.some((l) => !l.dashed && !l.step)) rows.push({ label: words.relation, dashed: false });
  if (lines.some((l) => l.step)) rows.push({ label: words.step, dashed: false });
  if (lines.some((l) => l.dashed)) rows.push({ label: words.summary, dashed: true });
  return rows;
}
