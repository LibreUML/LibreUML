import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardPaste, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../../../../store/uiStore';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { importMermaid, type MermaidReport } from '../../../../services/mermaid/import';
import { readMermaid } from '../../../../services/mermaid/source';
import type { OpenMode } from '../../../../services/openFile/context';
import { nothingRead } from './mermaidMessages';

const EXAMPLE = 'sequenceDiagram\n  actor User\n  User->>Shop: placeOrder()\n  Shop-->>User: receipt';

export function ImportMermaidModal() {
  const open = useUiStore((s) => s.activeModal === 'import-mermaid');
  return open ? <Dialog /> : null;
}

function Dialog() {
  const { t } = useTranslation();
  const closeModals = useUiStore((s) => s.closeModals);
  const hasProject = useVFSStore((s) => !!s.project);
  const [report, setReport] = useState<MermaidReport | null>(() => useUiStore.getState().mermaidReport);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<OpenMode>(hasProject ? 'project' : 'standalone');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const found = useMemo(() => readMermaid(text).filter((d) => d.kind !== 'unsupported'), [text]);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const done = await importMermaid(text, { mode, name });
      if (done.diagrams.length === 0) setError(nothingRead(done, t));
      else if (done.skipped.length + done.unsupported.length > 0) setReport(done);
      else closeModals();
    } catch (err) {
      console.error(err);
      setError(t('mermaid.failed'));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center z-50 bg-black/60 backdrop-blur-sm"
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) closeModals(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-mermaid-title"
        className="bg-surface-primary border border-surface-border rounded-xl shadow-2xl p-6 max-w-xl w-full mx-4 max-h-[85vh] flex flex-col gap-4"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <ClipboardPaste className="w-5 h-5 text-indigo-400 shrink-0" />
            <div>
              <h2 id="import-mermaid-title" className="text-base font-semibold text-text-primary">{t('mermaid.title')}</h2>
              <p className="text-xs text-text-muted mt-0.5">{t(report ? 'mermaid.doneSubtitle' : 'mermaid.subtitle')}</p>
            </div>
          </div>
          <button onClick={closeModals} disabled={busy} aria-label={t('ui.close')} className="text-text-muted hover:text-text-primary disabled:opacity-40">
            <X className="w-4 h-4" />
          </button>
        </div>

        {report ? <Report report={report} /> : (
          <>
            <textarea
              autoFocus
              value={text}
              onChange={(e) => { setText(e.target.value); setError(null); }}
              placeholder={EXAMPLE}
              aria-label={t('mermaid.text')}
              spellCheck={false}
              className="w-full h-64 resize-none rounded-lg border border-surface-border bg-surface-secondary p-3 font-mono text-xs text-text-primary focus:outline-none focus:border-indigo-500"
            />
            <p className="text-xs text-text-muted min-h-4" aria-live="polite">
              {found.length > 0 && t('mermaid.found', { kinds: found.map((d) => t(`mermaid.kind.${d.kind}`)).join(', ') })}
            </p>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex-1 min-w-48 text-xs text-text-secondary">
                {t('mermaid.name')}
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={found.find((d) => d.title)?.title ?? t('mermaid.defaultName')}
                  className="mt-1 w-full rounded-md border border-surface-border bg-surface-secondary px-2 py-1.5 text-sm text-text-primary focus:outline-none focus:border-indigo-500"
                />
              </label>
              <fieldset className="flex gap-4 pb-1.5 text-sm text-text-primary">
                <legend className="sr-only">{t('mermaid.where')}</legend>
                {(['project', 'standalone'] as const).map((value) => (
                  <label key={value} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="mermaid-mode"
                      checked={mode === value}
                      disabled={value === 'project' && !hasProject}
                      onChange={() => setMode(value)}
                    />
                    {t(value === 'project' ? 'ui.addToProject' : 'ui.openStandalone')}
                  </label>
                ))}
              </fieldset>
            </div>
            {mode === 'project' && <p className="text-xs text-text-muted">{t('mermaid.sameElements')}</p>}
          </>
        )}

        {error && <p role="alert" className="px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={closeModals} disabled={busy} className="px-4 py-2 text-sm font-medium text-text-secondary bg-surface-secondary hover:bg-surface-border rounded-lg disabled:opacity-50">
            {t(report ? 'ui.close' : 'ui.cancel')}
          </button>
          {!report && (
            <button onClick={() => void run()} disabled={busy || !text.trim()} className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50">
              {t('mermaid.import')}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Report({ report }: { report: MermaidReport }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 min-h-0">
      <p className="text-sm text-text-primary">
        {t('mermaid.done', { count: report.diagrams.length, added: report.added, matched: report.matched })}
      </p>
      <p className="text-sm font-medium text-amber-400">{t('mermaid.leftOut')}</p>
      <ul className="overflow-y-auto rounded-lg border border-surface-border divide-y divide-surface-border text-xs">
        {report.unsupported.map((keyword, i) => (
          <li key={`kind-${i}`} className="px-3 py-2 text-text-secondary">{t('mermaid.unsupported', { kinds: keyword })}</li>
        ))}
        {report.skipped.map((s, i) => (
          <li key={i} className="px-3 py-2">
            <span className="text-text-muted">{t('mermaid.line', { line: s.line })}</span>{' '}
            <code className="font-mono text-text-primary break-all">{s.text}</code>
            <p className="text-text-secondary mt-0.5">{t(`mermaid.reason.${s.reason}`)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
