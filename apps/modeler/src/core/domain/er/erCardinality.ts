/**
 * erCardinality.ts — pure helpers for ER participation constraints.
 *
 * Semantics ("look-here", Elmasri/Navathe): an ErCardinality stored on a
 * participation says how many instances of the relationship ONE instance of
 * THAT entity takes part in. `max: null` means N (unbounded).
 */
import type { ErCardinality } from '../vfs/vfs.types';

export type CrowsFootGlyph =
  | 'ONE'
  | 'MANY'
  | 'EXACTLY_ONE'
  | 'ZERO_OR_ONE'
  | 'ONE_OR_MANY'
  | 'ZERO_OR_MANY';

export type ChenCardinalityStyle = 'MINMAX' | 'MINMAX_ACROSS' | 'RATIO';

export const ER_CARDINALITY_PRESETS: readonly ErCardinality[] = [
  { min: 0, max: 1 },
  { min: 1, max: 1 },
  { min: 0, max: null },
  { min: 1, max: null },
];

/** Default for the source participant when linking A→B (the "one" side, optional). */
export const DEFAULT_SOURCE_CARDINALITY: ErCardinality = { min: 0, max: null };
/** Default for the target participant (exactly one). */
export const DEFAULT_TARGET_CARDINALITY: ErCardinality = { min: 1, max: 1 };

/** min is a non-negative integer; max is null (N) or an integer >= max(1, min). */
export function isValidErCardinality(c: ErCardinality): boolean {
  if (!Number.isInteger(c.min) || c.min < 0) return false;
  if (c.max === null) return true;
  return Number.isInteger(c.max) && c.max >= 1 && c.max >= c.min;
}

/** "(0,N)", "(1,1)", "(2,5)". */
export function formatErCardinality(c: ErCardinality): string {
  return `(${c.min},${c.max === null ? 'N' : c.max})`;
}

/**
 * Accepts "(0,N)", "0,n", "(1, M)", "1..*", "0..1", "1", "N", "M", "*".
 * A bare "1" means (1,1); a bare "N"/"M"/"*" means (0,N). Invalid → null.
 */
export function parseErCardinality(text: string): ErCardinality | null {
  const s = text.trim().replace(/^\(|\)$/g, '').replace(/\s+/g, '').toUpperCase();
  if (!s) return null;
  const isMany = (v: string) => v === 'N' || v === 'M' || v === '*';
  let result: ErCardinality | null = null;

  const pair = /^(\d+)(?:,|\.\.)(\d+|N|M|\*)$/.exec(s);
  if (pair) {
    const min = Number(pair[1]);
    result = { min, max: isMany(pair[2]) ? null : Number(pair[2]) };
  } else if (/^\d+$/.test(s)) {
    result = { min: Number(s), max: Number(s) };
  } else if (isMany(s)) {
    result = { min: 0, max: null };
  }
  return result && isValidErCardinality(result) ? result : null;
}

/** Total participation: every instance must take part (min >= 1). */
export function isTotalParticipation(c: ErCardinality): boolean {
  return c.min >= 1;
}

/** True when the pair maps exactly onto a crow's foot glyph (min 0|1, max 1|N). */
export function isStandardCrowsFoot(c: ErCardinality): boolean {
  return (c.min === 0 || c.min === 1) && (c.max === 1 || c.max === null);
}

/** Closest crow's foot glyph. Non-standard pairs also get a "(min,max)" text elsewhere. */
export function crowsFootGlyphFor(c: ErCardinality): CrowsFootGlyph {
  const one = c.max === 1;
  if (c.min === 0) return one ? 'ZERO_OR_ONE' : 'ZERO_OR_MANY';
  return one ? 'EXACTLY_ONE' : 'ONE_OR_MANY';
}

/**
 * Label next to an entity in Chen notation.
 *  - MINMAX: look-here, the entity's own (min,max).
 *  - MINMAX_ACROSS: binary only, the other participant's (min,max).
 *  - RATIO: "1"/"N" look-across (binary); look-here max for n-ary.
 */
export function chenLabelFor(
  self: ErCardinality,
  others: readonly ErCardinality[],
  style: ChenCardinalityStyle,
): string {
  const binary = others.length === 1;
  switch (style) {
    case 'MINMAX':
      return formatErCardinality(self);
    case 'MINMAX_ACROSS':
      return binary ? formatErCardinality(others[0]) : formatErCardinality(self);
    case 'RATIO':
      // A 1/N/M ratio of three or more ends is "per combination of the others",
      // which look-here pairs cannot give; those keep their (min,max).
      return binary ? (others[0].max === 1 ? '1' : 'N') : formatErCardinality(self);
  }
}
