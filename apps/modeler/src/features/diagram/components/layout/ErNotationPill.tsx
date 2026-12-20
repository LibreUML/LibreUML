import { useTranslation } from 'react-i18next';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { DEFAULT_ER_NOTATION, type DiagramView, type ErNotation, type VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { setErNotation } from '../../hooks/controllers/erCommands';

const OPTIONS: { value: ErNotation; labelKey: string }[] = [
  { value: 'CHEN', labelKey: 'er.notation.chen' },
  { value: 'CROWS_FOOT', labelKey: 'er.notation.crowsFoot' },
];

/**
 * Chen ⇄ crow's foot switch for the active ER diagram. Switching never
 * rewrites the model — it only changes `DiagramView.erNotation` (and, going to
 * Chen, adds the attribute ovals that are missing), all as ONE undo step.
 */
export default function ErNotationPill() {
  const { t } = useTranslation();
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const current: ErNotation = useVFSStore((s) => {
    const node = tabId ? s.project?.nodes[tabId] : undefined;
    const content = node && node.type === 'FILE' ? ((node as VFSFile).content as DiagramView | undefined) : undefined;
    return content?.erNotation ?? DEFAULT_ER_NOTATION;
  });
  if (!tabId) return null;

  return (
    <div
      role="radiogroup"
      aria-label={t('er.notation.label')}
      className="mx-3 mb-2 flex rounded-md border border-[#2a3358] overflow-hidden text-[10px] font-bold uppercase tracking-wider"
    >
      {OPTIONS.map(({ value, labelKey }) => {
        const active = current === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => { if (!active) setErNotation(tabId, value); }}
            className={`flex-1 px-2 py-1.5 transition-colors ${
              active ? 'bg-teal-500/20 text-teal-300' : 'text-[#64748b] hover:text-[#cbd5e1] hover:bg-[#1e2738]'
            }`}
          >
            {t(labelKey)}
          </button>
        );
      })}
    </div>
  );
}
