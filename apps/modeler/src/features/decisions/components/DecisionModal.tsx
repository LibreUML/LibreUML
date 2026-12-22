import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Camera, Plus, Trash2, X } from 'lucide-react';
import { decisionRef, isSealIntact } from '../../../core/decisions';
import type { Decision, DecisionSections } from '../../../core/decisions';
import { useModelStore } from '../../../store/model.store';
import { useUiStore } from '../../../store/uiStore';
import { useToastStore } from '../../../store/toast.store';
import { decisionOps } from '../../../store/decisionOps';
import { linkKey } from '../linkTargets';
import { useLinkTargets } from '../useLinkTargets';
import { captureOpenDiagram, openDiagramFile } from '../snapshot';
import StatusBadge from './StatusBadge';

const FIELD =
  'w-full px-2.5 py-1.5 bg-[#0f1419] border border-[#2a3358] rounded text-[#e2e8f0] text-sm focus:outline-none focus:border-[#7C83FF]';
const LABEL = 'block text-xs font-semibold uppercase tracking-wide text-[#94a3b8] mb-1.5';
const SECONDARY = 'px-3 py-1.5 text-sm text-[#94a3b8] bg-[#1e2738] hover:bg-[#2a3358] rounded-lg';
const PRIMARY = 'px-3 py-1.5 text-sm text-white bg-[#4f46e5] hover:bg-[#4338ca] disabled:opacity-50 rounded-lg';

const BODY_SECTIONS = ['context', 'decision', 'alternatives', 'consequences'] as const;

export default function DecisionModal() {
  const activeModal = useUiStore((s) => s.activeModal);
  const editingId = useUiStore((s) => s.editingId);
  const decision = useModelStore((s) => (editingId ? s.model?.decisions?.[editingId] : undefined));
  if (activeModal !== 'decision' || !decision) return null;
  return decision.status === 'DRAFT'
    ? <DraftEditor key={decision.id} decision={decision} />
    : <Record key={decision.id} decision={decision} />;
}

function Frame({ heading, children, footer }: {
  heading: React.ReactNode; children: React.ReactNode; footer: React.ReactNode;
}) {
  const { t } = useTranslation();
  const close = useUiStore((s) => s.closeModals);
  return createPortal(
    <div
      data-testid="decision-modal"
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.key === 'Escape' && close()}
    >
      <div role="dialog" aria-modal="true" className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-[#2a3358]">
          <div className="flex items-center gap-2 min-w-0 text-[#e2e8f0] text-base font-semibold">{heading}</div>
          <button type="button" onClick={close} aria-label={t('decisions.close')} className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-4 space-y-4 overflow-y-auto">{children}</div>
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[#2a3358]">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

function sectionsOf(d: Decision): DecisionSections {
  const { title, context, decision, alternatives, consequences } = d;
  return { title, context, decision, alternatives, consequences };
}

function DraftEditor({ decision }: { decision: Decision }) {
  const { t } = useTranslation();
  const close = useUiStore((s) => s.closeModals);
  const [text, setText] = useState<DecisionSections>(() => sectionsOf(decision));
  const [confirming, setConfirming] = useState<'accept' | 'delete' | null>(null);
  const { byKey } = useLinkTargets();
  const old = useModelStore((s) => (decision.supersedes ? s.model?.decisions?.[decision.supersedes] : undefined));

  // Text is committed when the dialog goes away, however it goes: a draft is
  // never lost to a click outside. Refused (accepted or deleted meanwhile) is fine.
  const latest = useRef(text);
  useEffect(() => { latest.current = text; }, [text]);
  useEffect(() => () => { decisionOps.update(decision.id, latest.current); }, [decision.id]);

  const set = (field: keyof DecisionSections, value: string) => {
    setConfirming(null);
    setText((s) => ({ ...s, [field]: value }));
  };
  const complete = !!(text.title.trim() && text.context.trim() && text.decision.trim());

  const accept = () => {
    decisionOps.update(decision.id, text);
    const out = decisionOps.accept(decision.id, (link) => byKey.get(linkKey(link))?.label);
    if (out.ok) useToastStore.getState().show(`✅ ${t('decisions.toast.accepted')}`);
  };

  return (
    <Frame
      heading={<><StatusBadge decision={decision} /><span className="truncate">{text.title || t('decisions.untitled')}</span></>}
      footer={
        confirming === 'delete' ? (
          <>
            <span className="text-sm text-[#e2e8f0]">{t('decisions.confirmDelete')}</span>
            <div className="flex gap-2">
              <button type="button" className={SECONDARY} onClick={() => setConfirming(null)}>{t('decisions.cancel')}</button>
              <button type="button" className="px-3 py-1.5 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg" onClick={() => { decisionOps.deleteDraft(decision.id); close(); }}>
                {t('decisions.deleteDraft')}
              </button>
            </div>
          </>
        ) : confirming === 'accept' ? (
          <>
            <span className="text-sm text-[#e2e8f0]">
              {t(decision.links.length === 0 ? 'decisions.confirmAcceptUnlinked' : 'decisions.confirmAccept')}
            </span>
            <div className="flex gap-2 shrink-0">
              <button type="button" className={SECONDARY} onClick={() => setConfirming(null)}>{t('decisions.cancel')}</button>
              <button type="button" className={PRIMARY} onClick={accept}>{t('decisions.acceptNow')}</button>
            </div>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setConfirming('delete')} className="flex items-center gap-1.5 text-sm text-red-400 hover:text-red-300">
              <Trash2 className="w-3.5 h-3.5" />{t('decisions.deleteDraft')}
            </button>
            <div className="flex items-center gap-2">
              {!complete && <span className="text-xs text-[#64748b]">{t('decisions.needsMore')}</span>}
              <button type="button" className={SECONDARY} onClick={close}>{t('decisions.saveDraft')}</button>
              <button type="button" className={PRIMARY} disabled={!complete} onClick={() => setConfirming('accept')}>
                {t('decisions.accept')}
              </button>
            </div>
          </>
        )
      }
    >
      {old && <p className="text-xs text-amber-400">{t('decisions.willSupersede', { ref: decisionRef(old), title: old.title })}</p>}
      <div>
        <label className={LABEL} htmlFor="adr-title">{t('decisions.section.title')}</label>
        <input id="adr-title" autoFocus className={FIELD} placeholder={t('decisions.hint.title')} value={text.title} onChange={(e) => set('title', e.target.value)} />
      </div>
      {BODY_SECTIONS.map((field) => (
        <div key={field}>
          <label className={LABEL} htmlFor={`adr-${field}`}>{t(`decisions.section.${field}`)}</label>
          <textarea id={`adr-${field}`} rows={3} className={FIELD} placeholder={t(`decisions.hint.${field}`)} value={text[field]} onChange={(e) => set(field, e.target.value)} />
        </div>
      ))}
      <Links decision={decision} />
      <Snapshots decision={decision} />
    </Frame>
  );
}

function Record({ decision }: { decision: Decision }) {
  const { t, i18n } = useTranslation();
  const close = useUiStore((s) => s.closeModals);
  const open = useUiStore((s) => s.openDecision);
  const decisions = useModelStore((s) => s.model?.decisions);
  const older = decision.supersedes ? decisions?.[decision.supersedes] : undefined;
  const newer = decision.supersededBy ? decisions?.[decision.supersededBy] : undefined;
  const pending = Object.values(decisions ?? {}).find((d) => d.status === 'DRAFT' && d.supersedes === decision.id);

  const supersede = () => {
    if (pending) return open(pending.id);
    const out = decisionOps.create({ supersedes: decision.id, title: decision.title, links: decision.links });
    if (out.ok) open(out.id);
  };

  const related = (label: string, d: Decision) => (
    <button type="button" className="text-xs text-[#7C83FF] hover:underline text-left" onClick={() => open(d.id)}>
      {t(label, { ref: decisionRef(d), title: d.title })}
    </button>
  );

  return (
    <Frame
      heading={<><StatusBadge decision={decision} /><span className="shrink-0">{decisionRef(decision)}</span><span className="truncate">{decision.title}</span></>}
      footer={
        <>
          <span className="text-xs text-[#64748b]">
            {t('decisions.decidedOn', { date: new Date(decision.decidedAt ?? 0).toLocaleDateString(i18n.language) })}
            {' · '}{t('decisions.immutable')}
          </span>
          <div className="flex gap-2 shrink-0">
            <button type="button" className={SECONDARY} onClick={close}>{t('decisions.close')}</button>
            {decision.status === 'ACCEPTED' && (
              <button type="button" className={PRIMARY} onClick={supersede}>
                {t(pending ? 'decisions.openReplacement' : 'decisions.supersede')}
              </button>
            )}
          </div>
        </>
      }
    >
      {!isSealIntact(decision) && <p role="alert" className="text-sm text-red-400">{t('decisions.sealBroken')}</p>}
      <div className="flex flex-col gap-1">
        {older && related('decisions.supersedesRef', older)}
        {newer && related('decisions.supersededByRef', newer)}
      </div>
      {BODY_SECTIONS.filter((f) => decision[f].trim()).map((field) => (
        <section key={field}>
          <h4 className={LABEL}>{t(`decisions.section.${field}`)}</h4>
          <p className="text-sm text-[#e2e8f0] whitespace-pre-wrap">{decision[field]}</p>
        </section>
      ))}
      <Links decision={decision} />
      <Snapshots decision={decision} />
    </Frame>
  );
}

function Links({ decision }: { decision: Decision }) {
  const { t } = useTranslation();
  const editable = decision.status === 'DRAFT';
  const { list, byKey } = useLinkTargets();
  const [query, setQuery] = useState('');
  const linked = new Set(decision.links.map(linkKey));
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? list.filter((x) => !linked.has(linkKey(x)) && x.label.toLowerCase().includes(needle)).slice(0, 8)
    : [];

  return (
    <section data-testid="decision-links">
      <h4 className={LABEL}>{t('decisions.section.links')}</h4>
      {decision.links.length === 0 && <p className="text-sm text-[#64748b]">{t('decisions.noLinks')}</p>}
      <ul className="flex flex-wrap gap-1.5">
        {decision.links.map((link) => {
          const current = byKey.get(linkKey(link));
          return (
            <li key={linkKey(link)} className={`flex items-center gap-1 px-2 py-1 rounded border text-xs ${current ? 'border-[#2a3358] text-[#e2e8f0]' : 'border-red-500/40 text-[#94a3b8]'}`}>
              {/* The record shows the name it was decided under; a draft shows today's. */}
              <span>{editable ? current?.label ?? link.label : link.label}</span>
              {current
                ? <span className="text-[#64748b]">{t(`decisions.targetType.${current.type}`)}</span>
                : <span className="text-red-400">{t('decisions.gone')}</span>}
              {editable && (
                <button type="button" aria-label={t('decisions.removeLink', { name: link.label })} onClick={() => decisionOps.unlink(decision.id, link.kind, link.id)} className="text-[#64748b] hover:text-red-400">
                  <X className="w-3 h-3" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {editable && (
        <div className="mt-2">
          <input className={FIELD} aria-label={t('decisions.addLink')} placeholder={t('decisions.addLinkHint')} value={query} onChange={(e) => setQuery(e.target.value)} />
          {needle && (
            <ul className="mt-1 border border-[#2a3358] rounded divide-y divide-[#2a3358]">
              {matches.length === 0 && <li className="px-2.5 py-1.5 text-xs text-[#64748b]">{t('decisions.noMatches')}</li>}
              {matches.map((x) => (
                <li key={linkKey(x)}>
                  <button type="button" className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left text-sm text-[#e2e8f0] hover:bg-[#1e2738]"
                    onClick={() => { decisionOps.link(decision.id, { kind: x.kind, id: x.id, label: x.label }); setQuery(''); }}>
                    <Plus className="w-3 h-3 shrink-0" />
                    <span className="truncate">{x.label}</span>
                    <span className="ml-auto text-xs text-[#64748b] shrink-0">{t(`decisions.targetType.${x.type}`)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Snapshots({ decision }: { decision: Decision }) {
  const { t } = useTranslation();
  const editable = decision.status === 'DRAFT';
  const open = openDiagramFile();

  const capture = () => {
    const out = captureOpenDiagram();
    if (out.ok) decisionOps.attachSnapshot(decision.id, out.snapshot);
    else useToastStore.getState().show(`⚠️ ${t(`decisions.toast.${out.reason}`)}`);
  };

  if (!editable && decision.snapshots.length === 0) return null;
  return (
    <section data-testid="decision-snapshots">
      <h4 className={LABEL}>{t('decisions.section.snapshots')}</h4>
      <div className="space-y-2">
        {decision.snapshots.map((s) => (
          <figure key={s.diagramId} className="border border-[#2a3358] rounded overflow-hidden">
            {/* An image element runs no script, whatever the SVG contains. */}
            <img alt={s.name} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`} className="w-full max-h-56 object-contain" />
            <figcaption className="flex items-center justify-between px-2 py-1 text-xs text-[#94a3b8]">
              {s.name}
              {editable && (
                <button type="button" onClick={() => decisionOps.removeSnapshot(decision.id, s.diagramId)} className="text-[#64748b] hover:text-red-400">
                  {t('decisions.remove')}
                </button>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
      {editable && (
        <button type="button" disabled={!open} onClick={capture} className={`${SECONDARY} mt-2 flex items-center gap-1.5 disabled:opacity-50`}>
          <Camera className="w-3.5 h-3.5" />
          {open ? t('decisions.attachDiagram', { name: open.name }) : t('decisions.attachNone')}
        </button>
      )}
    </section>
  );
}
