import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Plus } from 'lucide-react';
import { byRecency, decisionRef } from '../../../core/decisions';
import type { DecisionStatus } from '../../../core/decisions';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useUiStore } from '../../../store/uiStore';
import { decisionOps } from '../../../store/decisionOps';
import StatusBadge from './StatusBadge';

type Filter = DecisionStatus | 'ALL';
const FILTERS: Filter[] = ['ALL', 'DRAFT', 'ACCEPTED', 'SUPERSEDED'];

/** The register of the open project. */
export default function DecisionsPanel() {
  const { t } = useTranslation();
  const project = useVFSStore((s) => s.project);
  const decisions = useModelStore((s) => s.model?.decisions);
  const open = useUiStore((s) => s.openDecision);
  const openExport = useUiStore((s) => s.openDecisionExport);
  const [filter, setFilter] = useState<Filter>('ALL');

  const all = useMemo(() => Object.values(decisions ?? {}).sort(byRecency), [decisions]);
  const shown = filter === 'ALL' ? all : all.filter((d) => d.status === filter);

  const create = () => {
    // A new project has no model until something is added to it.
    if (!useModelStore.getState().model && project) {
      useModelStore.getState().initModel(project.domainModelId);
    }
    const out = decisionOps.create();
    if (out.ok) open(out.id);
  };

  return (
    <div data-testid="decisions-panel" className="flex-1 flex flex-col overflow-hidden">
      <div className="px-3 py-3 border-b border-surface-border flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">{t('decisions.panelTitle')}</h3>
        {project && (
          <button type="button" onClick={create} className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-blue-600 hover:bg-blue-500 text-white">
            <Plus className="w-3.5 h-3.5" />{t('decisions.new')}
          </button>
        )}
      </div>
      {!project ? (
        <p className="p-4 text-xs text-text-muted">{t('decisions.needsProject')}</p>
      ) : (
        <>
          {all.length > 0 && (
            <div className="flex flex-wrap gap-1 px-2 py-2 border-b border-surface-border">
              {FILTERS.map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                  className={`px-2 py-0.5 rounded text-[11px] ${filter === f ? 'bg-surface-hover text-text-primary' : 'text-text-muted hover:text-text-primary'}`}>
                  {f === 'ALL' ? t('decisions.all') : t(`decisions.status.${f}`)}
                </button>
              ))}
            </div>
          )}
          <ul className="flex-1 overflow-y-auto py-1">
            {all.length === 0 && <li className="px-4 py-3 text-xs text-text-muted leading-relaxed">{t('decisions.empty')}</li>}
            {shown.map((d) => (
              <li key={d.id}>
                <button type="button" data-testid={`decision-row-${d.id}`} onClick={() => open(d.id)}
                  className="w-full text-left px-3 py-2 hover:bg-surface-hover">
                  <span className="flex items-center gap-2">
                    <span className="text-[11px] text-text-muted tabular-nums">{d.number !== undefined && decisionRef(d)}</span>
                    <StatusBadge decision={d} />
                  </span>
                  <span className={`block text-sm truncate ${d.status === 'SUPERSEDED' ? 'text-text-muted line-through' : 'text-text-primary'}`}>
                    {d.title || t('decisions.untitled')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {all.some((d) => d.status !== 'DRAFT') && (
            <button type="button" onClick={openExport} className="flex items-center justify-center gap-1.5 px-3 py-2 border-t border-surface-border text-xs text-text-muted hover:text-text-primary hover:bg-surface-hover">
              <Download className="w-3.5 h-3.5" />{t('decisions.export')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
