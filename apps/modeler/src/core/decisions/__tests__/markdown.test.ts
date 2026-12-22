import { describe, expect, it } from 'vitest';
import en from '../../../i18n/locales/en.json';
import es from '../../../i18n/locales/es.json';
import { accept, addLink, attachSnapshot, createDraft, updateDraft } from '../register';
import { exportRegister, isoDay, sealedRecords, slug, storyDraft } from '../markdown';
import type { DocStrings } from '../markdown';
import type { DecisionRegister, DecisionResult, DecisionSections } from '../types';

const EN = en.decisions.document as DocStrings;

function must(r: DecisionResult) {
  if (!r.ok) throw new Error(r.error.code);
  return r.register;
}

const noon = (day: number) => new Date(2026, 11, day, 12).getTime();

function write(
  reg: DecisionRegister,
  id: string,
  text: Partial<DecisionSections>,
  opts: { day?: number; supersedes?: string; keepDraft?: boolean } = {},
) {
  reg = must(createDraft(reg, { id, now: 1, supersedes: opts.supersedes }));
  reg = must(updateDraft(reg, id, { context: 'C', decision: 'D', ...text }));
  return opts.keepDraft ? reg : must(accept(reg, id, { now: noon(opts.day ?? 20) }));
}

/** The author's own ADR-0019, as written by hand. */
const ADR_0019 = {
  title: 'Chen cardinality style is a per-diagram view setting',
  context: 'ADR-0017 fixed the Chen default to `(min,max)` and noted that the other styles had no control.',
  decision: '`DiagramView.erChenCardinalityStyle` is chosen per diagram from the palette, only while in Chen.',
  alternatives: '- **A global application setting.** A teacher may want two diagrams in two styles side by side.\n- **Storing the style in the model.** It is a presentation choice.',
  consequences: '- This removes the consequence of ADR-0017 that said the styles had no control.',
};

const AS_WRITTEN = `---
tags: [libreuml, adr]
type: adr
status: accepted
---

# ADR-0019 — Chen cardinality style is a per-diagram view setting

Decided: 2026-12-20 · Status: **accepted**

## Context

${ADR_0019.context}

## Decision

${ADR_0019.decision}

## Alternatives rejected

${ADR_0019.alternatives}

## Consequences

${ADR_0019.consequences}
`;

describe('exportRegister', () => {
  it("writes a record in the author's own template", () => {
    const reg = write({ decisions: {}, counter: 18 }, 'a', ADR_0019);
    const [index, file] = exportRegister(reg, EN, 'LibreUML');
    expect(file).toEqual({
      path: '0019-chen-cardinality-style-is-a-per-diagram-view-setting.md',
      content: AS_WRITTEN,
    });
    expect(index.path).toBe('README.md');
    expect(index.content).toContain('# LibreUML — Architecture Decision Records');
    expect(index.content).toContain(
      '| [0019](0019-chen-cardinality-style-is-a-per-diagram-view-setting.md) | Chen cardinality style is a per-diagram view setting | accepted | 2026-12-20 |',
    );
  });

  it('leaves drafts out and marks both ends of a replacement', () => {
    let reg = write({ decisions: {}, counter: 0 }, 'old', { title: 'Old | way' });
    reg = write(reg, 'new', { title: 'New way' }, { supersedes: 'old', day: 21 });
    reg = write(reg, 'draft', { title: 'Not yet' }, { keepDraft: true });
    const files = exportRegister(reg, EN, 'P');
    expect(files.map((f) => f.path)).toEqual(['README.md', '0001-old-way.md', '0002-new-way.md']);
    expect(files[0].content).toContain('| Old \\| way | superseded by ADR-0002 |');
    expect(files[1].content).toContain('status: superseded by ADR-0002');
    expect(files[2].content).toContain('Supersedes ADR-0001.');
    expect(sealedRecords(reg).map((d) => d.id)).toEqual(['old', 'new']);
  });

  it('lists what it applies to and ships the pictures it refers to', () => {
    let reg = write({ decisions: {}, counter: 0 }, 'a', { title: 'T' }, { keepDraft: true });
    reg = must(addLink(reg, 'a', { kind: 'element', id: 'x', label: 'Local base' }));
    reg = must(attachSnapshot(reg, 'a', { diagramId: 'd', name: 'Context [v1]', svg: '<svg/>', takenAt: 1 }));
    reg = must(accept(reg, 'a', { now: noon(22) }));
    const [, file, image] = exportRegister(reg, es.decisions.document as DocStrings, 'P');
    expect(file.content).toContain('## Afecta a\n\n- Local base');
    expect(file.content).toContain('![Context v1](images/0001-t-1-context-v1.svg)');
    expect(image).toEqual({ path: 'images/0001-t-1-context-v1.svg', content: '<svg/>' });
    expect(file.content).toContain('Decidida: 2026-12-22 · Estado: **aceptada**');
  });

  it('says so when a record was changed after it was accepted', () => {
    const reg = write({ decisions: {}, counter: 0 }, 'a', { title: 'T' });
    expect(exportRegister(reg, EN, 'P')[1].content).not.toContain('⚠');
    reg.decisions.a = { ...reg.decisions.a, decision: 'rewritten' };
    expect(exportRegister(reg, EN, 'P')[1].content).toContain(`> ⚠ ${EN.altered}`);
  });

  it('never gives two records the same file, and copes with odd titles', () => {
    let reg = write({ decisions: {}, counter: 0 }, 'a', { title: 'Same' });
    reg = write(reg, 'b', { title: 'Same' });
    // Only a hand-edited file can repeat a number.
    reg.decisions.b = { ...reg.decisions.b, number: 1 };
    expect(exportRegister(reg, EN, '¿?').slice(1).map((f) => f.path)).toEqual(['0001-same.md', '0001-same-2.md']);
    expect(slug('  Decisión: ¿SQLite o Room?  ')).toBe('decision-sqlite-o-room');
    expect(isoDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
  });
});

describe('storyDraft', () => {
  let reg = write({ decisions: {}, counter: 0 }, 'a', {
    title: 'Keep it local', context: 'No server.', decision: 'SQLite.', alternatives: 'A backend.', consequences: 'No sync.',
  });
  reg = write(reg, 'b', { title: 'Second', context: 'Why.', decision: 'That.' }, { day: 22 });
  reg = write(reg, 'c', { title: 'Unticked' });

  it('tells each chosen decision in order and backs it with facts', () => {
    const story = storyDraft(reg, ['b', 'a'], EN);
    expect(story.indexOf('**Keep it local**')).toBeLessThan(story.indexOf('**Second**'));
    expect(story).toContain('What I decided: SQLite.');
    expect(story).toContain('What I ruled out: A backend.');
    expect(story).toContain('What it costs: No sync.');
    expect(story).toContain('| Decisions | ADR-0001, ADR-0002 |');
    expect(story).toContain('| Decided | 2026-12-20 – 2026-12-22 |');
    expect(story).toContain('Nothing has been published');
    expect(story).not.toContain('Unticked');
    expect(story).not.toContain(EN.storyAffects);
  });

  it('writes nothing about nothing', () => {
    expect(storyDraft(reg, [], EN)).toBe('');
    expect(storyDraft(reg, ['nope'], EN)).toBe('');
  });
});
