import { describe, expect, it } from 'vitest';
import {
  accept,
  addLink,
  attachSnapshot,
  createDraft,
  decisionsAbout,
  deleteDraft,
  emptyDecisionRegister,
  isSealIntact,
  nextNumber,
  removeLink,
  removeSnapshot,
  updateDraft,
  validateRegister,
} from '..';
import type { Decision, DecisionRegister, DecisionResult } from '..';

function must(result: DecisionResult): DecisionRegister {
  if (!result.ok) throw new Error(`fixture failed: ${result.error.code}`);
  return result.register;
}

const code = (result: DecisionResult) => (result.ok ? 'ok' : result.error.code);
const sections = { title: 'Own the canvas', context: 'Because X.', decision: 'We do Y.' };

/** A register with one accepted decision `a` about element `e1`. */
function withAccepted(): DecisionRegister {
  let r = must(createDraft(emptyDecisionRegister(), { id: 'a', now: 1 }));
  r = must(updateDraft(r, 'a', sections));
  r = must(addLink(r, 'a', { kind: 'element', id: 'e1', label: 'Old name' }));
  return must(accept(r, 'a', { now: 100 }));
}

function draftIn(r: DecisionRegister, id: string, extra: object = {}): DecisionRegister {
  return must(updateDraft(must(createDraft(r, { id, now: 2, ...extra })), id, sections));
}

describe('drafts', () => {
  it('start empty, unnumbered and unsealed, and are edited freely', () => {
    let r = must(createDraft(emptyDecisionRegister(), { id: 'a', now: 1, title: 'T' }));
    expect(r.decisions.a).toMatchObject({ status: 'DRAFT', title: 'T', context: '', links: [], snapshots: [] });
    expect(r.decisions.a.number).toBeUndefined();
    expect(r.decisions.a.seal).toBeUndefined();
    r = must(updateDraft(r, 'a', { context: 'c', consequences: 'k' }));
    expect(r.decisions.a).toMatchObject({ title: 'T', context: 'c', consequences: 'k' });
    expect(Object.keys(must(deleteDraft(r, 'a')).decisions)).toEqual([]);
  });

  it('never change the register they were given', () => {
    const before = emptyDecisionRegister();
    createDraft(before, { id: 'a', now: 1 });
    expect(before).toEqual({ decisions: {}, counter: 0 });
  });

  it('keep one link per target and one picture per diagram', () => {
    let r = draftIn(emptyDecisionRegister(), 'a');
    const link = { kind: 'element' as const, id: 'e1', label: 'A' };
    r = must(addLink(must(addLink(r, 'a', link)), 'a', link));
    r = must(addLink(r, 'a', { kind: 'diagram', id: 'e1', label: 'D' }));
    expect(r.decisions.a.links).toHaveLength(2);
    r = must(removeLink(r, 'a', 'element', 'e1'));
    expect(r.decisions.a.links.map((l) => l.kind)).toEqual(['diagram']);

    r = must(attachSnapshot(r, 'a', { diagramId: 'd', name: 'D', svg: '<a/>', takenAt: 1 }));
    r = must(attachSnapshot(r, 'a', { diagramId: 'd', name: 'D', svg: '<b/>', takenAt: 2 }));
    expect(r.decisions.a.snapshots.map((s) => s.svg)).toEqual(['<b/>']);
    expect(must(removeSnapshot(r, 'a', 'd')).decisions.a.snapshots).toEqual([]);
  });
});

describe('accepting', () => {
  it('numbers, dates and seals, keeping the target names of that moment', () => {
    let r = draftIn(emptyDecisionRegister(), 'a');
    r = must(addLink(r, 'a', { kind: 'element', id: 'e1', label: 'Old name' }));
    r = must(addLink(r, 'a', { kind: 'element', id: 'e2', label: 'Gone' }));
    r = must(accept(r, 'a', { now: 100, labelOf: (l) => (l.id === 'e1' ? 'New name' : undefined) }));
    const a = r.decisions.a;
    expect(a).toMatchObject({ status: 'ACCEPTED', number: 1, decidedAt: 100 });
    expect(a.links.map((l) => l.label)).toEqual(['New name', 'Gone']);
    expect(isSealIntact(a)).toBe(true);
    expect(r.counter).toBe(1);
  });

  it.each(['title', 'context', 'decision'] as const)('refuses a draft without a %s', (field) => {
    const r = must(updateDraft(draftIn(emptyDecisionRegister(), 'a'), 'a', { [field]: '   ' }));
    expect(code(accept(r, 'a', { now: 1 }))).toBe('INCOMPLETE');
  });

  it('never reuses a number, even when the counter was lost', () => {
    const r = withAccepted();
    expect(nextNumber(r)).toBe(2);
    expect(nextNumber({ ...r, counter: 0 })).toBe(2);
    expect(nextNumber({ ...r, counter: 7 })).toBe(8);
    const second = must(accept(draftIn(r, 'b'), 'b', { now: 5 }));
    expect(second.decisions.b.number).toBe(2);
  });

  it('closes the record: nothing may change or delete it', () => {
    const r = withAccepted();
    const link = { kind: 'element' as const, id: 'e2', label: 'B' };
    const picture = { diagramId: 'd', name: 'D', svg: '<a/>', takenAt: 1 };
    expect([
      code(updateDraft(r, 'a', { title: 'x' })),
      code(addLink(r, 'a', link)),
      code(removeLink(r, 'a', 'element', 'e1')),
      code(attachSnapshot(r, 'a', picture)),
      code(removeSnapshot(r, 'a', 'd')),
      code(deleteDraft(r, 'a')),
      code(accept(r, 'a', { now: 9 })),
    ]).toEqual(Array(7).fill('SEALED'));
  });
});

describe('superseding', () => {
  it('leaves the old decision standing until the new one is accepted', () => {
    let r = draftIn(withAccepted(), 'b', { supersedes: 'a' });
    expect(r.decisions.a.status).toBe('ACCEPTED');
    r = must(accept(r, 'b', { now: 200 }));
    expect(r.decisions.a).toMatchObject({ status: 'SUPERSEDED', supersededBy: 'b', number: 1 });
    expect(r.decisions.b).toMatchObject({ status: 'ACCEPTED', supersedes: 'a', number: 2 });
    // Marking it superseded is the one allowed change: the seal still holds.
    expect(isSealIntact(r.decisions.a)).toBe(true);
    expect(validateRegister(r, () => true).map((p) => p.code)).toEqual(['ACCEPTED_WITHOUT_LINKS']);
  });

  it('allows one replacement at a time, of an accepted decision only', () => {
    let r = draftIn(withAccepted(), 'b', { supersedes: 'a' });
    expect(code(createDraft(r, { id: 'c', now: 3, supersedes: 'a' }))).toBe('SUPERSEDE_PENDING');
    expect(code(createDraft(r, { id: 'c', now: 3, supersedes: 'b' }))).toBe('NOT_ACCEPTED');
    expect(code(createDraft(r, { id: 'c', now: 3, supersedes: 'zzz' }))).toBe('NOT_FOUND');
    r = must(accept(r, 'b', { now: 200 }));
    expect(code(createDraft(r, { id: 'c', now: 3, supersedes: 'a' }))).toBe('ALREADY_SUPERSEDED');
  });

  it('refuses to accept a replacement for something already replaced', () => {
    // Two drafts for the same decision can only come from a merge or a hand edit.
    let r = draftIn(withAccepted(), 'b', { supersedes: 'a' });
    r = { ...r, decisions: { ...r.decisions, c: { ...r.decisions.b, id: 'c' } } };
    r = must(accept(r, 'b', { now: 200 }));
    expect(code(accept(r, 'c', { now: 300 }))).toBe('ALREADY_SUPERSEDED');
  });
});

describe('looking things up', () => {
  it('lists the decisions about a target, drafts first, superseded on request', () => {
    let r = draftIn(withAccepted(), 'b', { supersedes: 'a', links: [{ kind: 'element', id: 'e1', label: 'x' }] });
    r = must(accept(r, 'b', { now: 200 }));
    r = draftIn(r, 'c', { links: [{ kind: 'element', id: 'e1', label: 'x' }] });
    expect(decisionsAbout(r, 'e1').map((d) => d.id)).toEqual(['c', 'b']);
    expect(decisionsAbout(r, 'e1', { includeSuperseded: true }).map((d) => d.id)).toEqual(['c', 'b', 'a']);
    expect(decisionsAbout(r, 'nothing')).toEqual([]);
  });
});

describe('validateRegister', () => {
  const tamper = (edit: (d: Decision) => void): DecisionRegister => {
    const r = structuredClone(withAccepted());
    edit(r.decisions.a);
    return r;
  };
  const codes = (r: DecisionRegister, exists = () => true) => validateRegister(r, exists).map((p) => p.code);

  it('is silent about a sound register', () => {
    expect(codes(withAccepted())).toEqual([]);
  });

  it.each<[string, (d: Decision) => void]>([
    ['the title', (d) => { d.title += '!'; }],
    ['the context', (d) => { d.context += '!'; }],
    ['the decision', (d) => { d.decision += '!'; }],
    ['the alternatives', (d) => { d.alternatives += '!'; }],
    ['the consequences', (d) => { d.consequences += '!'; }],
    ['a link', (d) => { d.links[0].id = 'e9'; }],
    ['the date', (d) => { d.decidedAt = 1; }],
  ])('raises the alarm when %s was edited by hand', (_what, edit) => {
    expect(codes(tamper(edit))).toEqual(['SEAL_BROKEN']);
  });

  it('flags a target that is gone, by the name it had', () => {
    const problems = validateRegister(withAccepted(), () => false);
    expect(problems.map((p) => p.code)).toEqual(['LINK_TARGET_MISSING']);
    expect(problems[0].message).toBe('ADR-0001 is about "Old name", which no longer exists.');
  });

  it('flags a superseded mark that nothing backs, and repeated numbers', () => {
    expect(codes(tamper((d) => { d.status = 'SUPERSEDED'; }))).toEqual(['SUPERSEDE_INCONSISTENT']);
    const r = withAccepted();
    const twin = { ...r.decisions.a, id: 'twin' };
    expect(codes({ ...r, decisions: { ...r.decisions, twin } })).toEqual(['NUMBER_DUPLICATE']);
  });
});
