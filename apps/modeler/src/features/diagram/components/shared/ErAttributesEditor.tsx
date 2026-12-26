import { Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** One editable attribute row; `id` is stable so sub-attributes survive a save. */
export interface ErAttrRow {
  id: string;
  name: string;
  dataType: string;
  isKey: boolean;
  isPartialKey: boolean;
  isMultivalued: boolean;
  isDerived: boolean;
  isNullable: boolean;
  /** Sub-attributes are kept by the store when the id is known; shown read-only. */
  subCount: number;
}

export function emptyErAttrRow(): ErAttrRow {
  return {
    id: crypto.randomUUID(), name: '', dataType: '', isKey: false, isPartialKey: false,
    isMultivalued: false, isDerived: false, isNullable: true, subCount: 0,
  };
}

interface Props {
  rows: ErAttrRow[];
  onChange: (rows: ErAttrRow[]) => void;
  /** Weak entities expose the partial-key (discriminator) toggle. */
  showPartialKey?: boolean;
  /** Relationship attributes cannot be keys. */
  allowKey?: boolean;
}

const toggleCls = (on: boolean) =>
  `px-1.5 py-0.5 text-[10px] font-bold rounded border transition-colors ${
    on ? 'bg-[#0d9488] border-[#0d9488] text-white' : 'border-[#2a3358] text-[#64748b] hover:text-[#cbd5e1]'
  }`;

export default function ErAttributesEditor({ rows, onChange, showPartialKey = true, allowKey = true }: Props) {
  const { t } = useTranslation();
  const patch = (id: string, p: Partial<ErAttrRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const move = (id: string, dir: -1 | 1) => {
    const i = rows.findIndex((r) => r.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
          {t('er.modal.attributes')}
        </label>
        <button
          type="button"
          onClick={() => onChange([...rows, emptyErAttrRow()])}
          className="flex items-center gap-1 text-xs text-[#0d9488] hover:text-[#14b8a6] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> {t('er.modal.addAttribute')}
        </button>
      </div>
      <div className="space-y-2">
        {rows.length === 0 && <p className="text-xs text-[#64748b]">{t('er.modal.noAttributes')}</p>}
        {rows.map((r) => (
          <div key={r.id} className="rounded border border-[#2a3358] p-2 space-y-1.5" data-testid="er-attr-row">
            <div className="flex items-center gap-1.5">
              <input
                aria-label={t('er.modal.attributeName')}
                value={r.name}
                placeholder={t('er.modal.attributeName')}
                onChange={(e) => patch(r.id, { name: e.target.value })}
                className="flex-1 min-w-0 px-2 py-1 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#0d9488]"
              />
              <input
                aria-label={t('er.modal.dataType')}
                value={r.dataType}
                placeholder={t('er.modal.dataType')}
                onChange={(e) => patch(r.id, { dataType: e.target.value })}
                className="w-24 px-2 py-1 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#0d9488]"
              />
              <button type="button" aria-label={t('ui.up')} onClick={() => move(r.id, -1)} className="p-1 text-[#64748b] hover:text-[#e2e8f0]"><ChevronUp className="w-3.5 h-3.5" /></button>
              <button type="button" aria-label={t('ui.down')} onClick={() => move(r.id, 1)} className="p-1 text-[#64748b] hover:text-[#e2e8f0]"><ChevronDown className="w-3.5 h-3.5" /></button>
              <button type="button" aria-label={t('er.modal.removeAttribute')} onClick={() => onChange(rows.filter((x) => x.id !== r.id))} className="p-1 text-[#64748b] hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {allowKey && (
                <button type="button" aria-pressed={r.isKey} title={t('er.modal.key')} onClick={() => patch(r.id, { isKey: !r.isKey, isPartialKey: false, isNullable: r.isKey })} className={toggleCls(r.isKey)}>PK</button>
              )}
              {showPartialKey && allowKey && (
                <button type="button" aria-pressed={r.isPartialKey} title={t('er.modal.partialKey')} onClick={() => patch(r.id, { isPartialKey: !r.isPartialKey, isKey: false })} className={toggleCls(r.isPartialKey)}>PPK</button>
              )}
              <button type="button" aria-pressed={r.isMultivalued} title={t('er.modal.multivalued')} onClick={() => patch(r.id, { isMultivalued: !r.isMultivalued })} className={toggleCls(r.isMultivalued)}>{'{ }'}</button>
              <button type="button" aria-pressed={r.isDerived} title={t('er.modal.derived')} onClick={() => patch(r.id, { isDerived: !r.isDerived })} className={toggleCls(r.isDerived)}>/</button>
              <button type="button" aria-pressed={r.isNullable} title={t('er.modal.nullable')} onClick={() => patch(r.id, { isNullable: !r.isNullable })} className={toggleCls(r.isNullable)}>NULL</button>
              {r.subCount > 0 && (
                <span className="text-[10px] text-[#64748b]">{t('er.modal.subAttributes', { count: r.subCount })}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
