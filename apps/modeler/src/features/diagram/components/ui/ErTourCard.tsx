import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronUp, GraduationCap, X } from 'lucide-react';
import { DEFAULT_ER_NOTATION, type DiagramView, type SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { undoManager } from '../../../../core/undo/instance';
import { useUndoManager } from '../../../../core/undo/useUndoManager';
import { detectErTourSteps, ER_TOUR_STEPS, readErTour, saveErTour, type ErTourStep } from './erTour';

const SYMBOLS = ['entity', 'relationship', 'attribute', 'cardinality', 'weak'] as const;

interface ErTourCardProps {
  view: DiagramView | null | undefined;
  /** The file's own model when it is standalone; null for project files. */
  localModel: SemanticModel | null | undefined;
}

/**
 * Onboarding guide of the ER diagram: a checklist that ticks itself while the
 * user works. It opens by itself until it is closed or completed; the
 * «Get started» button of the activity bar brings it back.
 */
export default function ErTourCard({ view, localModel }: ErTourCardProps) {
  const { t } = useTranslation();
  const globalModel = useModelStore((s) => s.model);
  const activeModal = useUiStore((s) => s.activeModal);
  const isOpen = useUiStore((s) => s.isGetStartedOpen);
  const [done, setDone] = useState<ErTourStep[]>(() => readErTour().done);

  const notation = view?.erNotation ?? DEFAULT_ER_NOTATION;
  const variant = notation === 'CHEN' ? 'chen' : 'crows';
  const notationName = t(notation === 'CHEN' ? 'er.notation.chen' : 'er.notation.crowsFoot');
  const chenCardinalityKey = ({ MINMAX: 'cardinality', RATIO: 'cardinalityRatio', MINMAX_ACROSS: 'cardinalityAcross' } as const)[
    view?.erChenCardinalityStyle ?? 'MINMAX'
  ];
  const [startNotation] = useState(notation);
  const [minimized, setMinimized] = useState(false);
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const { redoStack } = useUndoManager(undoManager, localModel ? (tabId ?? undefined) : 'global');

  const detected = detectErTourSteps(localModel ?? globalModel, view, {
    activeModal, startNotation, hasUndone: redoStack.length > 0,
  });
  const fresh = detected.filter((s) => !done.includes(s));
  if (fresh.length > 0) setDone([...done, ...fresh]);

  useEffect(() => {
    saveErTour({ done });
  }, [done]);

  useEffect(() => {
    const tour = readErTour();
    if (!tour.dismissed && tour.done.length < ER_TOUR_STEPS.length) useUiStore.getState().openGetStarted();
    const unsubscribe = useUiStore.subscribe((state, previous) => {
      if (previous.isGetStartedOpen && !state.isGetStartedOpen) saveErTour({ dismissed: true });
    });
    return () => {
      // Leaving the ER file only hides the guide; it is not a dismissal.
      unsubscribe();
      useUiStore.getState().closeGetStarted();
    };
  }, []);

  if (!isOpen) return null;

  const current = ER_TOUR_STEPS.find((s) => !done.includes(s));
  const close = () => useUiStore.getState().closeGetStarted();

  return (
    <section
      aria-label={t('er.tour.title')}
      data-testid="er-tour"
      className="absolute bottom-4 right-4 z-30 w-80 max-h-[70%] overflow-y-auto bg-surface-primary/95 backdrop-blur-sm border border-surface-border rounded-xl shadow-2xl"
    >
      <header className="px-3 pt-2.5 pb-2 border-b border-surface-border">
       <div className="flex items-center gap-2">
        <GraduationCap className="w-4 h-4 text-teal-400 shrink-0" />
        <h3 className="flex-1 min-w-0 truncate text-sm font-bold text-text-primary">{t('er.tour.title')}</h3>
        <button
          type="button"
          onClick={() => setMinimized(!minimized)}
          aria-label={t(minimized ? 'er.tour.expand' : 'er.tour.minimize')}
          aria-expanded={!minimized}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-surface-hover"
        >
          {minimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={close}
          aria-label={t('er.tour.close')}
          className="p-1 rounded text-text-muted hover:text-text-primary hover:bg-surface-hover"
        >
          <X className="w-4 h-4" />
        </button>
       </div>
       <div className="mt-2 flex items-center gap-2">
        <span data-testid="er-tour-notation" className="rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-bold text-teal-300 whitespace-nowrap">
          {notationName}
        </span>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={ER_TOUR_STEPS.length}
          aria-valuenow={done.length}
          className="h-1 flex-1 overflow-hidden rounded-full bg-surface-border"
        >
          <div
            className="h-full rounded-full bg-teal-400 transition-[width] duration-300"
            style={{ width: `${(done.length / ER_TOUR_STEPS.length) * 100}%` }}
          />
        </div>
        <span className="text-[11px] text-text-muted tabular-nums">{done.length}/{ER_TOUR_STEPS.length}</span>
       </div>
      </header>

      {!minimized && (
      <>
      <ol className="flex flex-col gap-1 p-2">
        {ER_TOUR_STEPS.map((step, index) => {
          const isDone = done.includes(step);
          const isCurrent = step === current;
          return (
            <li
              key={step}
              data-step={step}
              data-done={isDone}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex gap-2 rounded-lg px-2 py-1.5 ${isCurrent ? 'bg-teal-500/10' : ''}`}
            >
              <span
                className={`mt-0.5 w-4 h-4 shrink-0 rounded-full border flex items-center justify-center text-[9px] font-bold ${
                  isDone ? 'bg-teal-500 border-teal-500 text-white' : 'border-surface-border text-text-muted'
                }`}
              >
                {isDone ? <Check className="w-2.5 h-2.5" /> : index + 1}
              </span>
              <div className="min-w-0">
                <p className={`text-xs font-medium ${isDone ? 'text-text-muted line-through' : 'text-text-primary'}`}>
                  {t(`er.tour.steps.${step}.title`)}
                </p>
                {isCurrent && (
                  <p className="mt-0.5 text-[11px] leading-relaxed text-text-muted">{t(
                      step === 'cardinality' || step === 'notation'
                        ? `er.tour.steps.${step}.${variant}`
                        : `er.tour.steps.${step}.body`,
                    )}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <details className="px-3 py-2 border-t border-surface-border text-[11px] text-text-muted">
        <summary className="cursor-pointer font-medium text-text-primary">
          {t('er.tour.symbolsTitle')} · {notationName}
        </summary>
        <ul className="mt-1.5 flex flex-col gap-1 list-disc pl-4 leading-relaxed">
          {SYMBOLS.map((symbol) => (
            <li key={symbol}>
              {t(`er.tour.symbols.${variant}.${symbol === 'cardinality' && variant === 'chen' ? chenCardinalityKey : symbol}`)}
            </li>
          ))}
        </ul>
      </details>

      <footer className="px-3 py-2 border-t border-surface-border text-[11px] leading-relaxed text-text-muted">
        <p>{current ? t('er.tour.tip') : t('er.tour.completed')}</p>
        {done.length > 0 && (
          <button
            type="button"
            onClick={() => { setDone([]); saveErTour({ done: [] }); }}
            className="mt-1 text-teal-400 hover:underline"
          >
            {t('er.tour.restart')}
          </button>
        )}
      </footer>
      </>
      )}
    </section>
  );
}
