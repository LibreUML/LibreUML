import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download } from 'lucide-react';
import { useSaveStatus } from '../../../../adapters/storage/saveStatus';
import { downloadProject } from '../../../../services/projectIO.service';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useToastStore } from '../../../../store/toast.store';

/**
 * Says that work is not being saved, for as long as it is true, and offers the
 * one thing that rescues it. It cannot be dismissed: closing it would not make
 * the work safe.
 */
export default function SaveFailureBanner() {
  const { t } = useTranslation();
  const failed = useSaveStatus((s) => s.failed);
  const hasProject = useVFSStore((s) => !!s.project);
  const kinds = Object.values(failed);
  const failing = kinds.length > 0;

  // The browser asks before the tab is closed with unsaved work in it.
  useEffect(() => {
    if (!failing) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [failing]);

  if (!failing) return null;

  const download = () => {
    downloadProject({ includeStandalone: true }).catch((error: unknown) => {
      console.error('[SaveFailureBanner] backup failed:', error);
      useToastStore.getState().show(`⚠️ ${t('saveFailure.downloadFailed')}`);
    });
  };

  return (
    <div role="alert" data-testid="save-failure" className="flex flex-wrap items-center gap-3 bg-red-700 px-4 py-2 text-sm text-white">
      <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 min-w-0">{t(kinds.includes('full') ? 'saveFailure.full' : 'saveFailure.other')}</span>
      {hasProject && (
        <button type="button" onClick={download} className="flex items-center gap-1.5 rounded bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-50">
          <Download className="w-4 h-4" aria-hidden="true" />
          {t('saveFailure.download')}
        </button>
      )}
    </div>
  );
}
