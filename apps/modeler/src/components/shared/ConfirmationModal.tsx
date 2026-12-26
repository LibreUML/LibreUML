import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** What the red button does, when "Confirm" is too vague. */
  confirmLabel?: string;
  /** A choice that goes with the confirmation, shown under the message. */
  children?: ReactNode;
}

export default function ConfirmationModal({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmLabel,
  children,
}: ConfirmationModalProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const messageId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  // The safe answer has the focus, so Enter on its own never destroys anything.
  useEffect(() => { if (isOpen) cancel.current?.focus(); }, [isOpen]);
  if (!isOpen) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}
      className="fixed inset-0 z-100 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="bg-surface-primary border border-surface-border p-6 rounded-xl shadow-2xl w-96 max-w-full m-4 transform scale-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center gap-3 mb-4 text-red-400">
          <div className="p-2 bg-red-400/10 rounded-full">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 id={titleId} className="text-lg font-bold text-text-primary">{title}</h3>
        </div>
        
        <p id={messageId} className="text-text-secondary text-sm mb-6 leading-relaxed">
          {message}
        </p>
        {children && <div className="-mt-3 mb-6">{children}</div>}

        <div className="flex justify-end gap-3">
          <button
            ref={cancel}
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-md transition-colors"
          >
           {t('modals.confirmation.cancel')}
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-md shadow-lg shadow-red-500/20 transition-all"
          >
            {confirmLabel ?? t('modals.confirmation.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}