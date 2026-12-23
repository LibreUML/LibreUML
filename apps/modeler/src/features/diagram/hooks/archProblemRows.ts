/**
 * What the Problems panel says about an architecture: the core's findings worded
 * in the interface's language. Notation suggestions come one row per rule, so a
 * model drawn without descriptions does not bury everything else.
 */
import type { TFunction } from 'i18next';
import { toArchLanguage } from '../../../core/architecture';
import type { ArchProblem, ProblemCode, ProblemSeverity } from '../../../core/architecture';
import { archNotation } from '../../../canvas/shapes/archNotation';

const GROUPED: ReadonlySet<ProblemCode> = new Set([
  'ELEMENT_DESCRIPTION_MISSING',
  'ELEMENT_TECHNOLOGY_MISSING',
  'RELATION_TECHNOLOGY_MISSING',
  'RELATION_LABEL_VAGUE',
  'NODE_EMPTY',
]);
/** Enough to know where to look; the rest are counted. */
const NAMED = 3;
const TYPE_PARAMS = ['type', 'parentType', 'sourceType', 'targetType'];

export interface ArchProblemRow {
  /** Stable among the rows of one diagram. */
  key: string;
  severity: ProblemSeverity;
  message: string;
  /** Set when the finding is about one step of a scenario. */
  step?: { id: string; unbacked: boolean };
}

export function archProblemRows(problems: readonly ArchProblem[], t: TFunction, uiLanguage: string | undefined): ArchProblemRow[] {
  const typeWords = archNotation(toArchLanguage(uiLanguage)).type as Record<string, string>;
  const worded = (params: Record<string, string> = {}) =>
    Object.fromEntries(Object.entries(params).map(([k, v]) => [k, TYPE_PARAMS.includes(k) ? typeWords[v] ?? v : v]));

  const groups = new Map<ProblemCode, ArchProblem[]>();
  const rows: ArchProblemRow[] = [];
  for (const p of problems) {
    if (GROUPED.has(p.code)) {
      groups.set(p.code, [...(groups.get(p.code) ?? []), p]);
    } else {
      rows.push({
        key: `${p.code}:${p.subjectId}${p.stepId ? `:${p.stepId}` : ''}`,
        severity: p.severity,
        message: t(`architecture.problems.${p.code}`, worded(p.params)),
        ...(p.stepId ? { step: { id: p.stepId, unbacked: p.code === 'STEP_WITHOUT_RELATION' } } : {}),
      });
    }
  }

  for (const [code, found] of groups) {
    const all = found.map((p) => p.params?.name ?? `${p.params?.from} → ${p.params?.to}`);
    const shown = all.slice(0, NAMED).join(', ');
    const names = all.length > NAMED ? t('architecture.problems.more', { names: shown, count: all.length - NAMED }) : shown;
    rows.push({ key: code, severity: found[0].severity, message: t(`architecture.problems.${code}`, { count: all.length, names }) });
  }
  return rows;
}
