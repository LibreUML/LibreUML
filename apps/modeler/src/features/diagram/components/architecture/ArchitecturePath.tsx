import { Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { openArchitectureLevel } from '../../hooks/controllers/architectureDiagram';
import { archPath, type PathStep } from '../../hooks/controllers/architectureViews';

/** Where the diagram in front sits in the architecture, and the way back up. */
export default function ArchitecturePath() {
  const { t, i18n } = useTranslation();
  const fileId = useWorkspaceStore((s) => s.activeTabId);
  const showInPlace = useWorkspaceStore((s) => s.showInPlace);
  const nodes = useVFSStore((s) => s.project?.nodes);
  const model = useModelStore((s) => s.model);
  const language = i18n.language;
  const steps = useMemo(() => {
    void language; // the level names are words of the interface
    return nodes && model && fileId ? archPath(nodes, model, fileId) : [];
  }, [nodes, model, fileId, language]);

  if (steps.length === 0) return null;

  const go = (step: PathStep) =>
    step.fileId ? showInPlace(step.fileId) : openArchitectureLevel(step.elementId!, step.level);

  return (
    <nav
      aria-label={t('architecture.path.label')}
      data-testid="arch-path"
      className="flex items-center gap-1 px-3 h-7 shrink-0 bg-surface-secondary border-b border-surface-border overflow-x-auto whitespace-nowrap text-xs"
    >
      {steps.map((step, i) => (
        <Fragment key={step.key}>
          {i > 0 && <ChevronRight className="w-3 h-3 shrink-0 text-text-muted/60" />}
          {step.current ? (
            <span aria-current="page" className="px-1 font-semibold text-text-primary">{step.label}</span>
          ) : (
            <button type="button" onClick={() => go(step)} className="px-1 rounded text-text-muted hover:text-text-primary hover:bg-surface-hover">
              {step.label}
            </button>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
