/**
 * Operations on the register. Each returns a new register or an error and never
 * touches the one it was given.
 *
 * A draft is edited freely. An accepted decision is immutable: the only change
 * it ever receives is being marked as superseded when its replacement is
 * accepted. There is no operation that deletes one.
 */

import { computeSeal } from './seal';
import type {
  Decision,
  DecisionError,
  DecisionErrorCode,
  DecisionLink,
  DecisionLinkKind,
  DecisionRegister,
  DecisionResult,
  DecisionSections,
  DecisionSnapshot,
} from './types';

export interface NewDraft {
  id: string;
  now: number;
  title?: string;
  links?: DecisionLink[];
  supersedes?: string;
}

const fail = (code: DecisionErrorCode, message: string): { ok: false; error: DecisionError } => ({
  ok: false,
  error: { code, message },
});

const put = (register: DecisionRegister, d: Decision): DecisionResult => ({
  ok: true,
  register: { ...register, decisions: { ...register.decisions, [d.id]: d } },
});

function draftOf(register: DecisionRegister, id: string): Decision | { ok: false; error: DecisionError } {
  const d = register.decisions[id];
  if (!d) return fail('NOT_FOUND', 'That decision does not exist.');
  if (d.status !== 'DRAFT') return fail('SEALED', 'An accepted decision cannot be changed; supersede it.');
  return d;
}

/** The draft already being written to replace `id`, if any. */
export function pendingReplacementOf(register: DecisionRegister, id: string): Decision | undefined {
  return Object.values(register.decisions).find((d) => d.status === 'DRAFT' && d.supersedes === id);
}

export function createDraft(register: DecisionRegister, input: NewDraft): DecisionResult {
  if (register.decisions[input.id]) return fail('DUPLICATE_ID', 'That id is taken.');
  if (input.supersedes !== undefined) {
    const old = register.decisions[input.supersedes];
    if (!old) return fail('NOT_FOUND', 'The decision to supersede does not exist.');
    if (old.status === 'DRAFT') return fail('NOT_ACCEPTED', 'A draft is edited, not superseded.');
    if (old.status === 'SUPERSEDED') return fail('ALREADY_SUPERSEDED', 'That decision is already superseded.');
    if (pendingReplacementOf(register, old.id)) {
      return fail('SUPERSEDE_PENDING', 'A replacement for that decision is already being written.');
    }
  }
  return put(register, {
    id: input.id,
    status: 'DRAFT',
    createdAt: input.now,
    title: input.title ?? '',
    context: '',
    decision: '',
    alternatives: '',
    consequences: '',
    links: input.links ?? [],
    snapshots: [],
    ...(input.supersedes !== undefined && { supersedes: input.supersedes }),
  });
}

export function updateDraft(
  register: DecisionRegister,
  id: string,
  patch: Partial<DecisionSections>,
): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  return put(register, {
    ...d,
    title: patch.title ?? d.title,
    context: patch.context ?? d.context,
    decision: patch.decision ?? d.decision,
    alternatives: patch.alternatives ?? d.alternatives,
    consequences: patch.consequences ?? d.consequences,
  });
}

export function addLink(register: DecisionRegister, id: string, link: DecisionLink): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  if (d.links.some((l) => l.kind === link.kind && l.id === link.id)) return { ok: true, register };
  return put(register, { ...d, links: [...d.links, link] });
}

export function removeLink(
  register: DecisionRegister,
  id: string,
  kind: DecisionLinkKind,
  targetId: string,
): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  return put(register, { ...d, links: d.links.filter((l) => l.kind !== kind || l.id !== targetId) });
}

/** One picture per diagram: taking it again replaces the previous one. */
export function attachSnapshot(
  register: DecisionRegister,
  id: string,
  snapshot: DecisionSnapshot,
): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  const others = d.snapshots.filter((s) => s.diagramId !== snapshot.diagramId);
  return put(register, { ...d, snapshots: [...others, snapshot] });
}

export function removeSnapshot(register: DecisionRegister, id: string, diagramId: string): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  return put(register, { ...d, snapshots: d.snapshots.filter((s) => s.diagramId !== diagramId) });
}

export function deleteDraft(register: DecisionRegister, id: string): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  const decisions = { ...register.decisions };
  delete decisions[id];
  return { ok: true, register: { ...register, decisions } };
}

/** The number the next accepted decision will get. */
export function nextNumber(register: DecisionRegister): number {
  const used = Object.values(register.decisions).map((d) => d.number ?? 0);
  return Math.max(register.counter, ...used) + 1;
}

export interface Acceptance {
  now: number;
  /** Current name of a link's target; `undefined` keeps the label it has. */
  labelOf?: (link: DecisionLink) => string | undefined;
}

/**
 * Numbers, dates and seals a draft, and marks the decision it replaces. A
 * decision needs a title, a context and what was decided to be a record at all.
 */
export function accept(register: DecisionRegister, id: string, { now, labelOf }: Acceptance): DecisionResult {
  const d = draftOf(register, id);
  if ('ok' in d) return d;
  if (!d.title.trim() || !d.context.trim() || !d.decision.trim()) {
    return fail('INCOMPLETE', 'A decision needs a title, a context and the decision itself.');
  }
  const old = d.supersedes === undefined ? undefined : register.decisions[d.supersedes];
  if (d.supersedes !== undefined && !old) return fail('NOT_FOUND', 'The decision it supersedes does not exist.');
  if (old && old.status !== 'ACCEPTED') {
    return fail('ALREADY_SUPERSEDED', 'The decision it supersedes has already been replaced.');
  }

  const number = nextNumber(register);
  const accepted: Decision = {
    ...d,
    title: d.title.trim(),
    status: 'ACCEPTED',
    number,
    decidedAt: now,
    links: d.links.map((l) => ({ ...l, label: labelOf?.(l) ?? l.label })),
  };
  accepted.seal = computeSeal(accepted);

  const decisions = { ...register.decisions, [id]: accepted };
  if (old) decisions[old.id] = { ...old, status: 'SUPERSEDED', supersededBy: id };
  return { ok: true, register: { decisions, counter: number } };
}

/** Decisions about a target, newest first; superseded ones are left out unless asked. */
export function decisionsAbout(
  register: DecisionRegister,
  targetId: string,
  { includeSuperseded = false } = {},
): Decision[] {
  return Object.values(register.decisions)
    .filter((d) => (includeSuperseded || d.status !== 'SUPERSEDED') && d.links.some((l) => l.id === targetId))
    .sort(byRecency);
}

/** Drafts first (newest first), then numbered decisions from the latest down. */
export function byRecency(a: Decision, b: Decision): number {
  if (a.number === undefined && b.number === undefined) return b.createdAt - a.createdAt || a.id.localeCompare(b.id);
  if (a.number === undefined) return -1;
  if (b.number === undefined) return 1;
  return b.number - a.number;
}
