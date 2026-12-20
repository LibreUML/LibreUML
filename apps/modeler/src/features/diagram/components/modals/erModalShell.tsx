import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface Props {
  /** Small prefix label before the title, e.g. "Entity:". */
  label: string;
  accent: string;
  title: ReactNode;
  onClose: () => void;
  onSave: () => void;
  saveDisabled?: boolean;
  children: ReactNode;
  testId: string;
}

/** Shared chrome of the three ER property modals (portal, header, footer). */
export default function ErModalShell({ label, accent, title, onClose, onSave, saveDisabled, children, testId }: Props) {
  const { t } = useTranslation();
  return createPortal(
    <div
      data-testid={testId}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-md flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#2a3358] shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-xs font-mono shrink-0" style={{ color: accent }}>{label}</span>
            {title}
          </div>
          <button onClick={onClose} aria-label={t('common.close', { defaultValue: 'Close' })}
            className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0] transition-colors ml-2 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-4 space-y-4 overflow-y-auto">{children}</div>
        <div className="flex justify-end gap-3 px-4 pb-4 shrink-0">
          <button onClick={onClose} className="px-3 py-1.5 text-sm text-[#94a3b8] bg-[#1e2738] hover:bg-[#2a3358] rounded-lg transition-colors">
            {t('er.modal.cancel')}
          </button>
          <button onClick={onSave} disabled={saveDisabled}
            className="px-3 py-1.5 text-sm text-white bg-[#0d9488] hover:bg-[#0f766e] disabled:opacity-50 rounded-lg transition-colors">
            {t('er.modal.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
