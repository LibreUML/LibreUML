/** The frame of a properties dialog: title, fields, cancel and save. */
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  testId: string;
  /** What is being edited, e.g. "State". */
  kicker: string;
  title: ReactNode;
  onClose: () => void;
  onSave: () => void;
  children: ReactNode;
}

export default function PropsModalShell({ testId, kicker, title, onClose, onSave, children }: Props) {
  const { t } = useTranslation();
  return createPortal(
    <div data-testid={testId} className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      {/* A form, so that Enter in any field saves. */}
      <form
        className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-md flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#2a3358] shrink-0">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[#f59e0b] font-mono">{kicker}</p>
            {title}
          </div>
          <button type="button" onClick={onClose} aria-label={t('common.close')}
            className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0] transition-colors ml-2 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-4 space-y-4 overflow-y-auto">{children}</div>
        <div className="flex justify-end gap-2 px-4 pb-4 shrink-0">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded text-xs text-[#94a3b8] hover:bg-[#1e2738] transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="px-3 py-1.5 rounded text-xs font-medium bg-[#7C83FF] hover:bg-[#9499ff] text-white transition-colors">
            {t('common.save')}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

const FIELD = 'w-full bg-[#0f1623] border border-[#2a3358] rounded px-3 py-2 text-sm text-[#e2e8f0] placeholder-[#475569] focus:outline-none focus:border-[#7C83FF] transition-colors';

export function TextField({ label, value, onChange, placeholder, autoFocus }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-[#94a3b8] mb-1.5">{label}</span>
      <input className={FIELD} value={value} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function SelectField({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-[#94a3b8] mb-1.5">{label}</span>
      <select className={FIELD} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
