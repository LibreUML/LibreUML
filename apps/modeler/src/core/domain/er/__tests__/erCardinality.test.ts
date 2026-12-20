import { describe, it, expect } from 'vitest';
import {
  isValidErCardinality, formatErCardinality, parseErCardinality,
  isTotalParticipation, isStandardCrowsFoot, crowsFootGlyphFor, chenLabelFor,
  ER_CARDINALITY_PRESETS,
} from '../erCardinality';

describe('isValidErCardinality', () => {
  it('accepts well-formed pairs', () => {
    expect(isValidErCardinality({ min: 0, max: 1 })).toBe(true);
    expect(isValidErCardinality({ min: 1, max: null })).toBe(true);
    expect(isValidErCardinality({ min: 2, max: 5 })).toBe(true);
    for (const p of ER_CARDINALITY_PRESETS) expect(isValidErCardinality(p)).toBe(true);
  });
  it('rejects malformed pairs', () => {
    expect(isValidErCardinality({ min: -1, max: 1 })).toBe(false);
    expect(isValidErCardinality({ min: 2, max: 1 })).toBe(false);
    expect(isValidErCardinality({ min: 0, max: 0 })).toBe(false);
    expect(isValidErCardinality({ min: 1.5, max: 2 })).toBe(false);
  });
});

describe('formatErCardinality', () => {
  it('writes N for unbounded', () => {
    expect(formatErCardinality({ min: 0, max: null })).toBe('(0,N)');
    expect(formatErCardinality({ min: 1, max: 1 })).toBe('(1,1)');
    expect(formatErCardinality({ min: 2, max: 5 })).toBe('(2,5)');
  });
});

describe('parseErCardinality', () => {
  it.each([
    ['(0,N)', { min: 0, max: null }],
    ['0,n', { min: 0, max: null }],
    ['(1, M)', { min: 1, max: null }],
    ['1..*', { min: 1, max: null }],
    ['0..1', { min: 0, max: 1 }],
    ['1', { min: 1, max: 1 }],
    ['N', { min: 0, max: null }],
    ['M', { min: 0, max: null }],
    ['*', { min: 0, max: null }],
  ])('parses %s', (text, expected) => {
    expect(parseErCardinality(text)).toEqual(expected);
  });
  it.each(['', 'abc', '(3,1)'])('rejects %j', (text) => {
    expect(parseErCardinality(text)).toBeNull();
  });
});

describe('crow\'s foot mapping', () => {
  it('maps the four standard combinations', () => {
    expect(crowsFootGlyphFor({ min: 0, max: 1 })).toBe('ZERO_OR_ONE');
    expect(crowsFootGlyphFor({ min: 1, max: 1 })).toBe('EXACTLY_ONE');
    expect(crowsFootGlyphFor({ min: 0, max: null })).toBe('ZERO_OR_MANY');
    expect(crowsFootGlyphFor({ min: 1, max: null })).toBe('ONE_OR_MANY');
  });
  it('maps non-standard pairs to the nearest glyph and flags them', () => {
    expect(crowsFootGlyphFor({ min: 2, max: 5 })).toBe('ONE_OR_MANY');
    expect(isStandardCrowsFoot({ min: 2, max: 5 })).toBe(false);
    expect(isStandardCrowsFoot({ min: 1, max: null })).toBe(true);
  });
  it('detects total participation', () => {
    expect(isTotalParticipation({ min: 1, max: 1 })).toBe(true);
    expect(isTotalParticipation({ min: 0, max: null })).toBe(false);
  });
});

describe('chenLabelFor', () => {
  const self = { min: 0, max: null as number | null };
  const other = { min: 1, max: 1 };
  it('binary', () => {
    expect(chenLabelFor(self, [other], 'MINMAX')).toBe('(0,N)');
    expect(chenLabelFor(self, [other], 'MINMAX_ACROSS')).toBe('(1,1)');
    expect(chenLabelFor(self, [other], 'RATIO')).toBe('1');
    expect(chenLabelFor(other, [self], 'RATIO')).toBe('N');
  });
  it('n-ary falls back to look-here (also in the ratio style)', () => {
    const others = [other, { min: 0, max: 1 }];
    expect(chenLabelFor(self, others, 'MINMAX')).toBe('(0,N)');
    expect(chenLabelFor(self, others, 'MINMAX_ACROSS')).toBe('(0,N)');
    expect(chenLabelFor(self, others, 'RATIO')).toBe('(0,N)');
    expect(chenLabelFor(other, others, 'RATIO')).toBe('(1,1)');
  });
});
