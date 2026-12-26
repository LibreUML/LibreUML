/** One editable attribute row; `id` is stable so sub-attributes survive a save. */
export interface ErAttrRow {
  id: string;
  name: string;
  dataType: string;
  isKey: boolean;
  isPartialKey: boolean;
  isMultivalued: boolean;
  isDerived: boolean;
  isNullable: boolean;
  /** Sub-attributes are kept by the store when the id is known; shown read-only. */
  subCount: number;
}

export function emptyErAttrRow(): ErAttrRow {
  return {
    id: crypto.randomUUID(), name: '', dataType: '', isKey: false, isPartialKey: false,
    isMultivalued: false, isDerived: false, isNullable: true, subCount: 0,
  };
}
