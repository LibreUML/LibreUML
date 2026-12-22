import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { impactOf } from '../../../../core/architecture';
import type { ArchitectureModel, ImpactEntry } from '../../../../core/architecture';
import type { TraceTarget } from '../../../../store/archTraceOps';

function List({ entries, model, testId }: { entries: ImpactEntry[]; model: ArchitectureModel; testId: string }) {
  return (
    <ul data-testid={testId} className="mt-1 space-y-0.5">
      {entries.map(({ element, via, distance }) => (
        <li key={element.id} className="text-sm text-[#cbd5e1]" style={{ paddingLeft: (distance - 1) * 12 }}>
          <span className="font-medium">{element.name}</span>
          <span className="text-[#64748b]">
            {' '}— {via.label || '…'} → {model.elements[via.targetId]?.name}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * What changing this element would reach: a number and a list, with what the
 * model states kept apart from what it only suggests.
 */
export default function ArchitectureImpact({ model, elementId, targets = [] }: {
  model: ArchitectureModel;
  elementId: string;
  targets?: readonly TraceTarget[];
}) {
  const { t } = useTranslation();
  const { affected, possibly } = useMemo(() => impactOf(model, elementId), [model, elementId]);
  // The use cases served by this element or by anything that stops working with it.
  const traced = new Set(
    [elementId, ...affected.map((a) => a.element.id)].flatMap((id) => model.elements[id]?.traces ?? []),
  );
  const useCases = targets.filter((x) => x.kind === 'useCases' && traced.has(x.id));

  return (
    <section data-testid="arch-impact" className="border-t border-[#2a3358] pt-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">{t('architecture.impact.title')}</h4>
      {affected.length === 0 ? (
        <p className="mt-1 text-sm text-[#64748b]">{t('architecture.impact.none')}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-[#e2e8f0]">{t('architecture.impact.affected', { total: affected.length })}</p>
          <List entries={affected} model={model} testId="arch-impact-affected" />
        </>
      )}
      {useCases.length > 0 && (
        <p data-testid="arch-impact-usecases" className="mt-2 text-sm text-[#cbd5e1]">
          {t('architecture.impact.useCases', { total: useCases.length })} {useCases.map((x) => x.name).join(', ')}
        </p>
      )}
      {possibly.length > 0 && (
        <>
          <p className="mt-2 text-sm text-amber-300/80">{t('architecture.impact.possibly', { total: possibly.length })}</p>
          <List entries={possibly} model={model} testId="arch-impact-possibly" />
        </>
      )}
    </section>
  );
}
