import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import { decisionRef, decisionsAbout } from '../../../core/decisions';
import type { DecisionLink } from '../../../core/decisions';
import { useModelStore } from '../../../store/model.store';
import { useUiStore } from '../../../store/uiStore';
import { decisionOps, readRegister } from '../../../store/decisionOps';
import { useLinkTargets } from '../useLinkTargets';
import StatusBadge from './StatusBadge';

/** The decisions about one thing, and a way to write a new one already linked to it. */
export function DecisionsAbout({ target }: { target: DecisionLink }) {
  const { t } = useTranslation();
  const open = useUiStore((s) => s.openDecision);
  const model = useModelStore((s) => s.model);
  const about = useMemo(
    () => decisionsAbout(readRegister(model), target.id, { includeSuperseded: true }),
    [model, target.id],
  );

  const create = () => {
    const out = decisionOps.create({ links: [target] });
    if (out.ok) open(out.id);
  };

  return (
    <section data-testid="decisions-about">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">{t('decisions.about')}</h4>
      {about.length === 0 && <p className="mt-1 text-sm text-[#64748b]">{t('decisions.noneAbout')}</p>}
      <ul className="mt-1 space-y-0.5">
        {about.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => open(d.id)} className="w-full flex items-center gap-2 px-1.5 py-1 rounded text-left text-sm text-[#e2e8f0] hover:bg-[#1e2738]">
              <StatusBadge decision={d} />
              {d.number !== undefined && <span className="text-[#94a3b8] shrink-0">{decisionRef(d)}</span>}
              <span className="truncate">{d.title || t('decisions.untitled')}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={create} className="mt-1.5 flex items-center gap-1.5 text-sm text-[#7C83FF] hover:underline">
        <Plus className="w-3.5 h-3.5" />{t('decisions.newAboutThis')}
      </button>
    </section>
  );
}

/** Reached from the canvas selection toolbar, for any element on any diagram. */
export default function DecisionsAboutModal() {
  const { t } = useTranslation();
  const activeModal = useUiStore((s) => s.activeModal);
  const editingId = useUiStore((s) => s.editingId);
  const close = useUiStore((s) => s.closeModals);
  const { list } = useLinkTargets();
  const target = activeModal === 'decisions-about' ? list.find((x) => x.id === editingId) : undefined;
  if (!target) return null;

  return createPortal(
    <div
      data-testid="decisions-about-modal"
      className="fixed inset-0 z-[9997] flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.key === 'Escape' && close()}
    >
      <div role="dialog" aria-modal="true" className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#2a3358]">
          <span className="text-[#e2e8f0] text-base font-semibold truncate">{target.label}</span>
          <button type="button" autoFocus onClick={close} aria-label={t('decisions.close')} className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4">
          <DecisionsAbout target={{ kind: target.kind, id: target.id, label: target.label }} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
