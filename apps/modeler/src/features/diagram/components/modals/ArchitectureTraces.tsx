import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import type { TraceTarget } from '../../../../store/archTraceOps';

/** What this element serves and what it is made of, picked by name. */
export default function ArchitectureTraces({ targets, value, onChange }: {
  targets: readonly TraceTarget[];
  value: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  if (targets.length === 0 && value.length === 0) return null;

  const byId = new Map(targets.map((x) => [x.id, x]));
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? targets.filter((x) => !value.includes(x.id) && x.name.toLowerCase().includes(needle)).slice(0, 6)
    : [];
  const add = (id: string) => { onChange([...value, id]); setQuery(''); };

  return (
    <section data-testid="arch-traces">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-1.5">{t('architecture.traces.title')}</h4>
      <ul className="flex flex-wrap gap-1.5 mb-1.5">
        {value.map((id) => {
          const target = byId.get(id);
          const name = target?.name ?? t('architecture.traces.gone');
          return (
            <li key={id} className="flex items-center gap-1 px-2 py-1 rounded border border-[#2a3358] text-xs text-[#e2e8f0]">
              {name}
              {target && <span className="text-[#64748b]">{t(`architecture.traces.kind.${target.kind}`)}</span>}
              <button type="button" aria-label={t('architecture.traces.remove', { name })} onClick={() => onChange(value.filter((x) => x !== id))} className="text-[#64748b] hover:text-red-400">
                <X className="w-3 h-3" />
              </button>
            </li>
          );
        })}
      </ul>
      <input
        aria-label={t('architecture.traces.add')}
        placeholder={t('architecture.traces.hint')}
        className="w-full px-2.5 py-1.5 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7C83FF]"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter picks the first match here instead of saving the dialog half done.
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (matches[0]) add(matches[0].id);
        }}
      />
      {matches.length > 0 && (
        <ul className="mt-1 border border-[#2a3358] rounded divide-y divide-[#2a3358]">
          {matches.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => add(x.id)} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-sm text-[#e2e8f0] hover:bg-[#1e2738]">
                <Plus className="w-3 h-3 shrink-0" />
                <span className="truncate">{x.name}</span>
                <span className="ml-auto text-xs text-[#64748b] shrink-0">{t(`architecture.traces.kind.${x.kind}`)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
