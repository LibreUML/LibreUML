/**
 * The key of an architecture diagram: what each colour and line on it means.
 * Only what is actually drawn is listed, so it never explains something absent.
 * The wording matches the tags on the shapes.
 */
import { archFill } from './ArchElementShape';

export interface ArchLegendRow {
  label: string;
  /** A filled box for an element, a line for a relationship. */
  fill?: string;
  dashed?: boolean;
}

const KINDS: { type: string; external: boolean; label: string }[] = [
  { type: 'PERSON', external: false, label: 'Person' },
  { type: 'PERSON', external: true, label: 'External person' },
  { type: 'SYSTEM', external: false, label: 'Software System' },
  { type: 'SYSTEM', external: true, label: 'External system' },
  { type: 'CONTAINER', external: false, label: 'Container (runs or stores something)' },
  { type: 'COMPONENT', external: false, label: 'Component (part of a container)' },
];

export function archLegendRows(
  elements: readonly { elementType: string; external: boolean }[],
  lines: readonly { dashed: boolean }[],
): ArchLegendRow[] {
  const rows: ArchLegendRow[] = KINDS.filter((k) =>
    elements.some((e) => e.elementType === k.type && e.external === k.external),
  ).map((k) => ({ label: k.label, fill: archFill({ elementType: k.type, external: k.external }).fill }));
  if (lines.some((l) => !l.dashed)) rows.push({ label: 'Relationship', dashed: false });
  if (lines.some((l) => l.dashed)) rows.push({ label: 'Summarises inner relationships', dashed: true });
  return rows;
}
