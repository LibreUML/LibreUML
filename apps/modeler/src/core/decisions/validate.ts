/**
 * What is wrong or worth a look in the register. A report only: nothing here
 * refuses anything.
 */

import { isSealIntact } from './seal';
import type { Decision, DecisionLink, DecisionProblem, DecisionRegister } from './types';

export const decisionRef = (d: Decision): string =>
  d.number === undefined ? `"${d.title || 'Untitled draft'}"` : `ADR-${String(d.number).padStart(4, '0')}`;

export function validateRegister(
  register: DecisionRegister,
  exists: (link: DecisionLink) => boolean,
): DecisionProblem[] {
  const problems: DecisionProblem[] = [];
  const byNumber = new Map<number, string>();
  const ordered = Object.values(register.decisions).sort(
    (a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.createdAt - b.createdAt,
  );

  for (const d of ordered) {
    const add = (code: DecisionProblem['code'], severity: DecisionProblem['severity'], message: string) =>
      problems.push({ code, severity, decisionId: d.id, message });

    if (d.status !== 'DRAFT') {
      if (!isSealIntact(d)) {
        add('SEAL_BROKEN', 'error', `${decisionRef(d)} was changed after it was accepted.`);
      }
      if (d.number !== undefined) {
        if (byNumber.has(d.number)) add('NUMBER_DUPLICATE', 'error', `Two decisions are numbered ${decisionRef(d)}.`);
        byNumber.set(d.number, d.id);
      }
    }

    if (d.status === 'SUPERSEDED') {
      const next = d.supersededBy === undefined ? undefined : register.decisions[d.supersededBy];
      if (!next || next.status === 'DRAFT' || next.supersedes !== d.id) {
        add('SUPERSEDE_INCONSISTENT', 'error', `${decisionRef(d)} is marked superseded, but nothing supersedes it.`);
      }
      continue; // History: what it was about may be long gone.
    }

    if (d.status === 'ACCEPTED' && d.links.length === 0) {
      add('ACCEPTED_WITHOUT_LINKS', 'warning', `${decisionRef(d)} is not linked to anything in the model.`);
    }
    for (const link of d.links) {
      if (!exists(link)) {
        add('LINK_TARGET_MISSING', 'warning', `${decisionRef(d)} is about "${link.label}", which no longer exists.`);
      }
    }
  }
  return problems;
}
