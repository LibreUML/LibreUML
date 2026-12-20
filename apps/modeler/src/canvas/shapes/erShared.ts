/** Shared helpers for the ER shapes: fonts, text metrics and the common Group props. */
import { measureTextWidth } from './measureText';

export const ER_FONT_SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
export const ER_BASE_FONT = 13;

export interface ErStyleLike {
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
}

export function erFont(vm: ErStyleLike): { family: string; size: number; scale: number } {
  const size = vm.fontSizeOverride ?? ER_BASE_FONT;
  return { family: vm.fontFamilyOverride ?? ER_FONT_SANS, size, scale: size / ER_BASE_FONT };
}

export function textW(text: string, size: number, family: string, bold = false): number {
  return measureTextWidth(text, `${bold ? 'bold ' : ''}${size}px ${family}`);
}

/** Row text for a crow's foot table: `{tel}` multivalued, `/age` derived, `name: TYPE`. */
export function erRowLabel(row: {
  label: string; dataType?: string; isMultivalued: boolean; isDerived: boolean;
}): string {
  let name = row.label;
  if (row.isMultivalued) name = `{${name}}`;
  if (row.isDerived) name = `/${name}`;
  return row.dataType ? `${name}: ${row.dataType}` : name;
}
