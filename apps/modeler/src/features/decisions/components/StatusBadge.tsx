import { useTranslation } from 'react-i18next';
import type { Decision, DecisionStatus } from '../../../core/decisions';

const CLASS: Record<DecisionStatus, string> = {
  DRAFT: 'bg-amber-500/15 text-amber-400',
  ACCEPTED: 'bg-emerald-500/15 text-emerald-400',
  SUPERSEDED: 'bg-slate-500/20 text-slate-400',
};

export default function StatusBadge({ decision }: { decision: Decision }) {
  const { t } = useTranslation();
  return (
    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${CLASS[decision.status]}`}>
      {t(`decisions.status.${decision.status}`)}
    </span>
  );
}
