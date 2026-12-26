import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ErCardinality } from '../../../../core/domain/vfs/vfs.types';
import {
  ER_CARDINALITY_PRESETS,
  formatErCardinality,
  isValidErCardinality,
  parseErCardinality,
} from '../../../../core/domain/er/erCardinality';
import { useResetOn } from '../../../../hooks/useResetOn';

interface Props {
  value: ErCardinality;
  onChange: (value: ErCardinality) => void;
  /** Hide the preset buttons (compact rows in the relationship modal). */
  compact?: boolean;
  /** Lets the modal block "Save" while the typed cardinality is invalid. */
  onValidityChange?: (valid: boolean) => void;
}

const inputCls =
  'w-14 px-2 py-1 bg-[#0f1419] border rounded text-[#e2e8f0] text-sm text-center focus:outline-none transition-colors';

/**
 * Min / max editor for a participation. `max` accepts a number or N/M/*
 * (unbounded). Invalid input is shown in red and is NOT propagated, so the
 * caller can only ever hold a valid cardinality.
 */
export default function ErCardinalityFields({ value, onChange, compact, onValidityChange }: Props) {
  const { t } = useTranslation();
  const [min, setMin] = useState(String(value.min));
  const [max, setMax] = useState(value.max === null ? 'N' : String(value.max));

  useResetOn([value.min, value.max], () => {
    setMin(String(value.min));
    setMax(value.max === null ? 'N' : String(value.max));
  });

  const commit = (nextMin: string, nextMax: string) => {
    const parsed = parseErCardinality(`${nextMin},${nextMax}`);
    if (parsed) onChange(parsed);
  };
  const minInvalid = !/^\d+$/.test(min);
  const parsed = parseErCardinality(`${min},${max}`);
  const maxInvalid = !parsed || !isValidErCardinality(parsed);
  const invalid = minInvalid || maxInvalid;

  useEffect(() => {
    onValidityChange?.(!invalid);
    // The callback identity is irrelevant: only report when validity flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalid]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="text-xs text-[#94a3b8]">{t('er.modal.min')}</label>
        <input
          aria-label={t('er.modal.min')}
          value={min}
          onChange={(e) => { setMin(e.target.value); commit(e.target.value, max); }}
          className={`${inputCls} ${minInvalid ? 'border-red-500' : 'border-[#2a3358] focus:border-[#0d9488]'}`}
        />
        <label className="text-xs text-[#94a3b8]">{t('er.modal.max')}</label>
        <input
          aria-label={t('er.modal.max')}
          value={max}
          onChange={(e) => { setMax(e.target.value); commit(min, e.target.value); }}
          className={`${inputCls} ${maxInvalid ? 'border-red-500' : 'border-[#2a3358] focus:border-[#0d9488]'}`}
        />
      </div>
      {invalid && <p role="alert" className="text-xs text-red-400">{t('er.modal.invalidCardinality')}</p>}
      {!compact && (
        <div className="flex gap-1.5 flex-wrap">
          {ER_CARDINALITY_PRESETS.map((p) => (
            <button
              key={formatErCardinality(p)}
              type="button"
              onClick={() => onChange(p)}
              className="px-2 py-0.5 text-xs font-mono rounded bg-[#1e2738] text-[#cbd5e1] hover:bg-[#2a3358] transition-colors"
            >
              {formatErCardinality(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
