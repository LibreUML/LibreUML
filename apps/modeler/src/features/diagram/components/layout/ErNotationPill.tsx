import { useTranslation } from 'react-i18next';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { DEFAULT_ER_NOTATION, type DiagramView, type ErNotation, type VFSFile } from '../../../../core/domain/vfs/vfs.types';
import type { ChenCardinalityStyle } from '../../../../core/domain/er/erCardinality';
import { setErChenStyle, setErNotation } from '../../hooks/controllers/erCommands';

const NOTATIONS: { value: ErNotation; labelKey: string }[] = [
  { value: 'CHEN', labelKey: 'er.notation.chen' },
  { value: 'CROWS_FOOT', labelKey: 'er.notation.crowsFoot' },
];

const STYLES: { value: ChenCardinalityStyle; key: string }[] = [
  { value: 'MINMAX', key: 'minmax' },
  { value: 'RATIO', key: 'ratio' },
  { value: 'MINMAX_ACROSS', key: 'across' },
];

interface SegmentedProps<T extends string> {
  caption: string;
  label: string;
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (value: T) => void;
  testId: string;
}

/** One radio-style segmented control; the active segment never re-fires. */
function Segmented<T extends string>({ caption, label, value, options, onChange, testId }: SegmentedProps<T>) {
  return (
    <div>
      <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.14em] text-[#64748b]">{caption}</p>
      <div
        role="radiogroup"
        aria-label={label}
        data-testid={testId}
        className="flex rounded-md border border-[#2a3358] overflow-hidden text-[10px] font-bold tracking-wide"
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              title={option.title}
              onClick={() => { if (!active) onChange(option.value); }}
              className={`flex-1 px-2 py-1.5 whitespace-nowrap transition-colors ${
                active ? 'bg-teal-500/20 text-teal-300' : 'text-[#64748b] hover:text-[#cbd5e1] hover:bg-[#1e2738]'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * View settings of the active ER diagram: Chen ⇄ crow's foot and, in Chen, how
 * cardinality is written. Both only change the view (`DiagramView`), never the
 * model, and each change is ONE undo step — going to Chen also adds the
 * attribute ovals that are missing, in that same step.
 */
export default function ErNotationPill() {
  const { t } = useTranslation();
  const tabId = useWorkspaceStore((s) => s.activeTabId);
  const content = useVFSStore((s) => {
    const node = tabId ? s.project?.nodes[tabId] : undefined;
    return node && node.type === 'FILE' ? ((node as VFSFile).content as DiagramView | undefined) : undefined;
  });
  const notation: ErNotation = content?.erNotation ?? DEFAULT_ER_NOTATION;
  const style: ChenCardinalityStyle = content?.erChenCardinalityStyle ?? 'MINMAX';
  if (!tabId) return null;

  return (
    <div className="mx-3 mb-3 flex flex-col gap-3">
      <Segmented
        testId="er-notation-switch"
        caption={t('er.notation.label')}
        label={t('er.notation.label')}
        value={notation}
        onChange={(value) => setErNotation(tabId, value)}
        options={NOTATIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
      />
      {notation === 'CHEN' && (
        <div>
          <Segmented
            testId="er-cardinality-style"
            caption={t('er.cardinalityStyle.label')}
            label={t('er.cardinalityStyle.label')}
            value={style}
            onChange={(value) => setErChenStyle(tabId, value)}
            options={STYLES.map(({ value, key }) => ({
              value,
              label: t(`er.cardinalityStyle.${key}`),
              title: t(`er.cardinalityStyle.title.${key}`),
            }))}
          />
          <p className="mt-1.5 text-[10px] leading-snug text-[#64748b]">
            {t(`er.cardinalityStyle.hint.${STYLES.find((s) => s.value === style)?.key ?? 'minmax'}`)}
          </p>
        </div>
      )}
    </div>
  );
}
