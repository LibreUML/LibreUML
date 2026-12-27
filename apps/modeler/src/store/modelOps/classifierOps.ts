/** Classes, interfaces, enums and their members. */
import type {
  IRActor,
  IRAttribute,
  IRDomainEntity,
  IRClass,
  IREnum,
  IRInterface,
  IROperation,
  SemanticModel,
} from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import { registerPackage } from './packageOps';
import { applyClassFor, classLinkSubject, followRename } from './classLink';
import { followOperationRename } from './operationLink';
import { removeElement, unlinkRemoved } from './removeElement';

/**
 * Replaces the members of a class or an interface. Whatever called an operation
 * which is no longer there (a message, an action) loses that link.
 */
export function replaceMembers(
  model: SemanticModel,
  owner: IRClass | IRInterface,
  attributes: IRAttribute[],
  operations: IROperation[],
): void {
  const removed = new Set<string>([...owner.operationIds, ...(owner.attributeIds ?? [])]);
  const names = new Map(owner.operationIds.map((id) => [id, model.operations[id]?.name]));
  for (const id of owner.attributeIds ?? []) delete model.attributes[id];
  for (const id of owner.operationIds) delete model.operations[id];
  for (const attribute of attributes) model.attributes[attribute.id] = attribute;
  for (const operation of operations) model.operations[operation.id] = operation;
  owner.attributeIds = attributes.map((a) => a.id);
  owner.operationIds = operations.map((o) => o.id);
  for (const attribute of attributes) removed.delete(attribute.id);
  for (const operation of operations) {
    removed.delete(operation.id);
    const before = names.get(operation.id);
    if (before) followOperationRename(model, operation.id, before, operation.name);
  }
  unlinkRemoved(model, removed);
}

export function classifierOps({ commit, read }: OpsContext) {
  return {
    createClass: (data: Omit<IRClass, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Class: ${data.name}`, (model) => {
        registerPackage(model, data.packageName);
        model.classes[id] = { ...data, id, kind: 'CLASS' };
        touch(model);
      });
      return id;
    },

    createAbstractClass: (data: Omit<IRClass, 'id' | 'kind' | 'isAbstract'>): string => {
      const id = newId();
      commit(`Create Abstract Class: ${data.name}`, (model) => {
        registerPackage(model, data.packageName);
        model.classes[id] = { ...data, id, kind: 'CLASS', isAbstract: true };
        touch(model);
      });
      return id;
    },

    updateClass: (id: string, patch: Partial<IRClass>) => {
      commit(`Update Class: ${read()?.classes[id]?.name ?? id}`, (model) => {
        if (!model.classes[id]) return;
        const before = model.classes[id].name;
        model.classes[id] = { ...model.classes[id], ...patch };
        followRename(model, id, before, model.classes[id].name);
        touch(model);
      });
    },

    /** A new class for an actor or a domain entity, in one step with `patch` to the element. */
    createClassFor: (subjectId: string, patch: Partial<IRActor> | Partial<IRDomainEntity> = {}): string | null => {
      const current = read();
      const subject = current && classLinkSubject(current, subjectId);
      if (!subject) return null;
      const classId = newId();
      commit(`Create Class: ${patch.name ?? subject.name}`, (model) => {
        const target = classLinkSubject(model, subjectId);
        if (!target) return;
        Object.assign(target, patch);
        applyClassFor(model, subjectId, classId);
        touch(model);
      });
      return classId;
    },

    deleteClass: (id: string) => {
      commit(`Delete Class: ${read()?.classes[id]?.name ?? id}`, (model) => {
        removeElement(model, id);
      });
    },

    createInterface: (data: Omit<IRInterface, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Interface: ${data.name}`, (model) => {
        registerPackage(model, data.packageName);
        model.interfaces[id] = { ...data, id, kind: 'INTERFACE', attributeIds: data.attributeIds ?? [] };
        touch(model);
      });
      return id;
    },

    updateInterface: (id: string, patch: Partial<IRInterface>) => {
      commit(`Update Interface: ${read()?.interfaces[id]?.name ?? id}`, (model) => {
        if (!model.interfaces[id]) return;
        model.interfaces[id] = { ...model.interfaces[id], ...patch };
        touch(model);
      });
    },

    deleteInterface: (id: string) => {
      commit(`Delete Interface: ${read()?.interfaces[id]?.name ?? id}`, (model) => {
        removeElement(model, id);
      });
    },

    createEnum: (data: Omit<IREnum, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Enum: ${data.name}`, (model) => {
        registerPackage(model, data.packageName);
        model.enums[id] = { ...data, id, kind: 'ENUM' };
        touch(model);
      });
      return id;
    },

    updateEnum: (id: string, patch: Partial<IREnum>) => {
      commit(`Update Enum: ${read()?.enums[id]?.name ?? id}`, (model) => {
        if (!model.enums[id]) return;
        model.enums[id] = { ...model.enums[id], ...patch };
        touch(model);
      });
    },

    deleteEnum: (id: string) => {
      commit(`Delete Enum: ${read()?.enums[id]?.name ?? id}`, (model) => {
        removeElement(model, id);
      });
    },

    setElementMembers: (elementId: string, attributes: IRAttribute[], operations: IROperation[]) => {
      const current = read();
      const name = current?.classes[elementId]?.name ?? current?.interfaces[elementId]?.name ?? elementId;
      commit(`Update Members: ${name}`, (model) => {
        const owner = model.classes[elementId] ?? model.interfaces[elementId];
        if (owner) replaceMembers(model, owner, attributes, operations);
        touch(model);
      });
    },
  };
}
