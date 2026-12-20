import type { IRErAttribute, SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import type { ErAttributeInput } from '../../../../store/erModelOps';
import { emptyErAttrRow, type ErAttrRow } from '../shared/ErAttributesEditor';

/** Attribute rows of an owner, in order, for the editable table. */
export function rowsFromOwner(model: SemanticModel | null | undefined, attributeIds: readonly string[]): ErAttrRow[] {
  return attributeIds
    .map((id) => model?.erAttributes?.[id])
    .filter((a): a is IRErAttribute => !!a)
    .map((a) => ({
      id: a.id,
      name: a.name,
      dataType: a.dataType ?? '',
      isKey: !!a.isKey,
      isPartialKey: !!a.isPartialKey,
      isMultivalued: !!a.isMultivalued,
      isDerived: !!a.isDerived,
      // Absent = "not null only when it is a key" (plan §2).
      isNullable: a.isNullable ?? !a.isKey,
      subCount: a.attributeIds?.length ?? 0,
    }));
}

/**
 * Rows → store input. Blank names are dropped; flags that are off are omitted
 * (not `false`) so the persisted model stays minimal.
 */
export function inputsFromRows(rows: ErAttrRow[], allowKey = true, allowPartialKey = allowKey): ErAttributeInput[] {
  return rows
    .filter((r) => r.name.trim())
    .map((r) => ({
      id: r.id,
      name: r.name.trim(),
      dataType: r.dataType.trim() || undefined,
      isKey: allowKey && r.isKey ? true : undefined,
      isPartialKey: allowPartialKey && r.isPartialKey ? true : undefined,
      isMultivalued: r.isMultivalued ? true : undefined,
      isDerived: r.isDerived ? true : undefined,
      // Only persist an explicit nullability when it differs from the default.
      isNullable: r.isNullable === !r.isKey ? undefined : r.isNullable,
    }));
}

export { emptyErAttrRow };
