import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Boxes, ChevronDown, ChevronRight } from 'lucide-react';
import type { ArchTree, TreeGroup, TreeRow } from '../../../hooks/controllers/architectureViews';

interface Props {
  tree: ArchTree;
  /** Draws the row of a diagram file, at a depth of the tree. */
  renderRow: (row: TreeRow, depth: number) => ReactNode;
}

const ROOT = 'architecture';

/** The diagrams of the architecture as one document: by system, then by level. */
export default function ArchitectureTree({ tree, renderRow }: Props) {
  const { t } = useTranslation();
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const header = (id: string, label: string, depth: number, icon?: ReactNode) => (
    <button
      type="button"
      aria-expanded={!closed.has(id)}
      onClick={() => toggle(id)}
      className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-surface-hover transition-colors text-left"
      style={{ paddingLeft: depth * 14 + 8 }}
    >
      {closed.has(id) ? <ChevronRight className="w-3 h-3 shrink-0 text-text-muted" /> : <ChevronDown className="w-3 h-3 shrink-0 text-text-muted" />}
      {icon}
      <span className="text-xs text-text-secondary truncate">{label}</span>
    </button>
  );

  const group = (g: TreeGroup, depth: number): ReactNode => (
    <div key={g.id}>
      {header(g.id, g.name, depth)}
      {!closed.has(g.id) && (
        <>
          {g.rows.map((row) => renderRow(row, depth + 1))}
          {g.groups.map((inner) => group(inner, depth + 1))}
        </>
      )}
    </div>
  );

  return (
    <div data-testid="arch-tree">
      {header(ROOT, t('architecture.tree.title'), 0, <Boxes className="w-3.5 h-3.5 shrink-0 text-purple-400" />)}
      {!closed.has(ROOT) && (
        <>
          {tree.top.map((row) => renderRow(row, 1))}
          {tree.systems.map((system) => group(system, 1))}
          {tree.bottom.map((row) => renderRow(row, 1))}
        </>
      )}
    </div>
  );
}
