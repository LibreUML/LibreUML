import { History } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspace.store';
import { useUndoManager } from '../core/undo/useUndoManager';
import { undoManager } from '../core/undo/instance';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { undoLabel } from '../utils/undoLabel';

function formatTime(timestamp: number, t: TFunction, language: string): string {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return t('undoStep.time.now');
  if (diff < 3_600_000) return t('undoStep.time.minutes', { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return t('undoStep.time.hours', { n: Math.floor(diff / 3_600_000) });
  return new Date(timestamp).toLocaleDateString(language);
}

export default function UndoHistoryPanel() {
  const { t, i18n } = useTranslation();
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const { undoStack, redoStack } = useUndoManager(undoManager, activeTabId ?? undefined);

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-surface-border shrink-0 flex items-center gap-2 select-none">
        <History className="w-4 h-4 text-text-muted" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
          {t('ui.history')}
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto py-1 text-xs">
        {undoStack.length === 0 && redoStack.length === 0 ? (
          <p className="text-[11px] text-text-muted/40 italic px-4 py-3 text-center">
            {t('ui.noHistoryYet')}
          </p>
        ) : (
          <>
            {undoStack.length > 0 && (
              <div>
                {[...undoStack].reverse().map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between px-3 py-1 hover:bg-surface-hover"
                    title={undoLabel(entry.label, t)}
                  >
                    <span className="text-[11px] text-text-primary truncate flex-1 mr-2">
                      {undoLabel(entry.label, t)}
                    </span>
                    <span className="text-[10px] text-text-muted/50 shrink-0 tabular-nums">
                      {formatTime(entry.timestamp, t, i18n.language)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 px-3 py-1.5 my-0.5">
              <div className="flex-1 h-px bg-surface-border" />
              <span className="text-[10px] text-text-muted/40 font-medium shrink-0">
                {t('ui.current')}
              </span>
              <div className="flex-1 h-px bg-surface-border" />
            </div>

            {redoStack.length > 0 && (
              <div className="opacity-40">
                {redoStack.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between px-3 py-1"
                    title={undoLabel(entry.label, t)}
                  >
                    <span className="text-[11px] text-text-primary truncate flex-1 mr-2">
                      {undoLabel(entry.label, t)}
                    </span>
                    <span className="text-[10px] text-text-muted/50 shrink-0 tabular-nums">
                      {formatTime(entry.timestamp, t, i18n.language)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
