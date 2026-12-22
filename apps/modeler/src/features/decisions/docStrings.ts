/** The headings of an exported document, in the language picked for it. */
import type { DocStrings } from '../../core/decisions/markdown';

export const DOC_STRING_KEYS = [
  'context', 'decision', 'alternatives', 'consequences', 'appliesTo', 'diagrams', 'decided', 'status',
  'accepted', 'supersededBy', 'supersedes', 'altered', 'indexTitle', 'indexRules', 'colTitle',
  'storyNotice', 'storyHeading', 'storyHook', 'storyDecided', 'storyRejected', 'storyPrice',
  'storyClosing', 'storyData', 'storyDatum', 'storyValue', 'storyRecords', 'storyDates',
  'storyAffects', 'storyBefore', 'storyCheckFacts', 'storyCheckState', 'storyCheckVoice',
] as const satisfies readonly (keyof DocStrings)[];

export function docStrings(t: (key: string) => string): DocStrings {
  return Object.fromEntries(
    DOC_STRING_KEYS.map((key) => [key, t(`decisions.document.${key}`)]),
  ) as unknown as DocStrings;
}
