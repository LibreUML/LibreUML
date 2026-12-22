import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Copy, Download, FileText, X } from 'lucide-react';
import { decisionRef } from '../../../core/decisions';
import { sealedRecords, storyDraft } from '../../../core/decisions/markdown';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useUiStore } from '../../../store/uiStore';
import { useToastStore } from '../../../store/toast.store';
import { readRegister } from '../../../store/decisionOps';
import { docStrings } from '../docStrings';
import { downloadRegister, downloadText } from '../downloadRegister';

const BUTTON = 'flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg disabled:opacity-50';
const SECONDARY = `${BUTTON} text-[#94a3b8] bg-[#1e2738] hover:bg-[#2a3358]`;
const PRIMARY = `${BUTTON} text-white bg-[#4f46e5] hover:bg-[#4338ca]`;

export default function DecisionExportModal() {
  const activeModal = useUiStore((s) => s.activeModal);
  return activeModal === 'decision-export' ? <ExportDialog /> : null;
}

function ExportDialog() {
  const { t, i18n } = useTranslation();
  const close = useUiStore((s) => s.closeModals);
  const model = useModelStore((s) => s.model);
  const projectName = useVFSStore((s) => s.project?.projectName ?? '');
  const register = useMemo(() => readRegister(model), [model]);
  const records = useMemo(() => sealedRecords(register), [register]);
  const [language, setLanguage] = useState(i18n.language.startsWith('es') ? 'es' : 'en');
  // What still holds tells the story; replaced records are left unticked.
  const [chosen, setChosen] = useState(() => new Set(records.filter((d) => d.status === 'ACCEPTED').map((d) => d.id)));
  const [story, setStory] = useState('');

  const strings = () => docStrings(i18n.getFixedT(language));
  const toggle = (id: string) => {
    setStory('');
    setChosen((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(story);
      useToastStore.getState().show(`✅ ${t('decisions.exportDialog.copied')}`);
    } catch {
      useToastStore.getState().show(`⚠️ ${t('decisions.exportDialog.copyFailed')}`);
    }
  };

  return createPortal(
    <div
      data-testid="decision-export-modal"
      className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => e.key === 'Escape' && close()}
    >
      <div role="dialog" aria-modal="true" className="bg-[#161d2f] border border-[#2a3358] shadow-2xl rounded-lg w-full max-w-2xl flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-[#2a3358]">
          <span className="text-[#e2e8f0] text-base font-semibold">{t('decisions.exportDialog.heading')}</span>
          <button type="button" autoFocus onClick={close} aria-label={t('decisions.close')} className="p-1 hover:bg-[#1e2738] rounded text-[#64748b] hover:text-[#e2e8f0]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-4 space-y-4 overflow-y-auto text-sm text-[#e2e8f0]">
          <label className="flex items-center gap-2">
            {t('decisions.exportDialog.language')}
            <select value={language} onChange={(e) => { setLanguage(e.target.value); setStory(''); }} className="bg-[#0f1419] border border-[#2a3358] rounded px-2 py-1">
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </label>

          <div>
            <p className="text-xs text-[#94a3b8] mb-2">{t('decisions.exportDialog.zipHint')}</p>
            <button type="button" className={PRIMARY} onClick={() => void downloadRegister(register, strings(), projectName)}>
              <Download className="w-3.5 h-3.5" />{t('decisions.exportDialog.zip', { count: records.length })}
            </button>
          </div>

          <div className="border-t border-[#2a3358] pt-4">
            <p className="text-xs text-[#94a3b8] mb-2">{t('decisions.exportDialog.storyHint')}</p>
            <ul className="mb-2 space-y-1">
              {records.map((d) => (
                <li key={d.id}>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={chosen.has(d.id)} onChange={() => toggle(d.id)} />
                    <span className="text-[#94a3b8]">{decisionRef(d)}</span>
                    <span className={`truncate ${d.status === 'SUPERSEDED' ? 'line-through text-[#64748b]' : ''}`}>{d.title}</span>
                  </label>
                </li>
              ))}
            </ul>
            <button type="button" className={SECONDARY} disabled={chosen.size === 0} onClick={() => setStory(storyDraft(register, [...chosen], strings()))}>
              <FileText className="w-3.5 h-3.5" />{t('decisions.exportDialog.writeStory')}
            </button>
            {story && (
              <div className="mt-3 space-y-2">
                <textarea aria-label={t('decisions.exportDialog.storyText')} value={story} onChange={(e) => setStory(e.target.value)} rows={12}
                  className="w-full px-2.5 py-2 bg-[#0f1419] border border-[#2a3358] rounded font-mono text-xs focus:outline-none focus:border-[#7C83FF]" />
                <div className="flex gap-2">
                  <button type="button" className={SECONDARY} onClick={() => void copy()}>
                    <Copy className="w-3.5 h-3.5" />{t('decisions.exportDialog.copy')}
                  </button>
                  <button type="button" className={SECONDARY} onClick={() => downloadText(story, 'story.md')}>
                    <Download className="w-3.5 h-3.5" />{t('decisions.exportDialog.saveStory')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
