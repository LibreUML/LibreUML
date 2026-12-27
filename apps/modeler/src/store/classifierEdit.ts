/**
 * What saving the class editor does to a model, whichever owns the classifier
 * (ADR-0001). One recipe, so that it is one undo step in a project and in a
 * loose file alike.
 */
import type { IRAttribute, IREnumLiteral, IROperation, SemanticModel } from '../core/domain/vfs/vfs.types';
import { followRename } from './modelOps/classLink';
import { replaceMembers } from './modelOps/classifierOps';
import { registerPackage } from './modelOps/packageOps';

export interface ClassifierEdit {
  name: string;
  packageName: string | undefined;
  attributes: IRAttribute[];
  operations: IROperation[];
  literals: IREnumLiteral[];
}

export function applyClassifierEdit(model: SemanticModel, id: string, edit: ClassifierEdit): void {
  const owner = model.classes[id] ?? model.interfaces[id];
  const target = owner ?? model.enums[id];
  if (!target) return;

  const before = target.name;
  target.name = edit.name;
  if (model.classes[id]) followRename(model, id, before, edit.name);
  registerPackage(model, edit.packageName);
  target.packageName = edit.packageName;
  if (owner) replaceMembers(model, owner, edit.attributes, edit.operations);
  else model.enums[id].literals = edit.literals;
  model.updatedAt = Date.now();
}
