import i18n from 'i18next';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

const text = (key: string, values: Record<string, string>) =>
  i18n.t(`problems.${key}`, { ...values, interpolation: { escapeValue: false } }) as string;

export interface ModelValidation {
  errors: string[];
  warnings: string[];
}

/**
 * Pure structural validation of a SemanticModel — no React, no store.
 *
 * Catches the class-centric issues codegen/export care about:
 *   - duplicate classifiers sharing an FQN (name + package),
 *   - duplicate attributes within a classifier,
 *   - duplicate operations within a classifier (same signature).
 *
 * Extracted from `useModelValidation` so it can run over ANY model — the global
 * one OR a standalone file's private `localModel` — and feed the project-wide
 * Problems panel. A null model validates as clean.
 */
export function validateModel(model: SemanticModel | null | undefined): ModelValidation {
  if (!model) return { errors: [], warnings: [] };

  const errors: string[] = [];

  // ── Duplicate elements (same FQN: name + package across classes/interfaces/enums) ──
  const elementSeen = new Map<string, number>();

  const trackElement = (name: string, packageName?: string) => {
    const pkg = packageName?.trim() ?? '';
    const key = `${name.trim()}\x00${pkg}`;
    elementSeen.set(key, (elementSeen.get(key) ?? 0) + 1);
  };

  const internalClasses = Object.values(model.classes).filter((c) => !c.isExternal);
  const internalInterfaces = Object.values(model.interfaces).filter((i) => !i.isExternal);
  const internalEnums = Object.values(model.enums).filter((e) => !e.isExternal);

  for (const cls of internalClasses) trackElement(cls.name, cls.packageName);
  for (const iface of internalInterfaces) trackElement(iface.name, iface.packageName);
  for (const enm of internalEnums) trackElement(enm.name, enm.packageName);

  for (const [key, count] of elementSeen) {
    if (count > 1) {
      const [name, pkg] = key.split('\x00');
      errors.push(
        pkg ? text('duplicateElementInPackage', { name, pkg }) : text('duplicateElement', { name }),
      );
    }
  }

  // ── Duplicate attributes within a classifier (same name) ──────────────────
  const checkDuplicateAttributes = (ownerName: string, attributeIds: string[]) => {
    const seen = new Map<string, number>();
    for (const id of attributeIds) {
      const attr = model.attributes[id];
      if (!attr) continue;
      const name = attr.name.trim();
      seen.set(name, (seen.get(name) ?? 0) + 1);
    }
    for (const [name, count] of seen) {
      if (count > 1) {
        errors.push(text('duplicateAttribute', { name, owner: ownerName }));
      }
    }
  };

  // ── Duplicate operations within a classifier (same name + param types + return type) ──
  const checkDuplicateOperations = (ownerName: string, operationIds: string[]) => {
    const seen = new Map<string, number>();
    for (const id of operationIds) {
      const op = model.operations[id];
      if (!op) continue;
      const paramTypes = op.parameters.map((p) => p.type).join(',');
      const sig = `${op.name.trim()}(${paramTypes}):${op.returnType ?? 'void'}`;
      seen.set(sig, (seen.get(sig) ?? 0) + 1);
    }
    for (const [sig, count] of seen) {
      if (count > 1) {
        errors.push(text('duplicateOperation', { signature: sig, owner: ownerName }));
      }
    }
  };

  for (const cls of internalClasses) {
    checkDuplicateAttributes(cls.name, cls.attributeIds);
    checkDuplicateOperations(cls.name, cls.operationIds);
  }
  for (const iface of internalInterfaces) {
    checkDuplicateOperations(iface.name, iface.operationIds);
  }

  return { errors, warnings: [] };
}
