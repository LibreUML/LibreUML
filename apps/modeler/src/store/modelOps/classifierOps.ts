/** Classes, interfaces, enums and their members. */
import type {
  IRAttribute,
  IRClass,
  IREnum,
  IRInterface,
  IROperation,
  SemanticModel,
} from '../../core/domain/vfs/vfs.types';
import { clearArchTraces } from '../archTraceOps';
import {
  clearCallsOperationRefs,
  clearObjectNodeClassifierRefs,
  clearRepresentsRef,
} from '../activityModelOps';
import { clearStateMachineContextRefs } from '../stateMachineModelOps';
import { newId, touch, type OpsContext } from './context';
import { registerPackage } from './packageOps';
import { cascadeDeleteRelations } from './relationOps';

/**
 * Replaces the members of a class or an interface. An activity action that
 * called an operation which is no longer there loses that link.
 */
function replaceMembers(
  model: SemanticModel,
  owner: IRClass | IRInterface,
  attributes: IRAttribute[],
  operations: IROperation[],
): void {
  const removed = new Set<string>(owner.operationIds);
  for (const id of owner.attributeIds ?? []) delete model.attributes[id];
  for (const id of owner.operationIds) delete model.operations[id];
  for (const attribute of attributes) model.attributes[attribute.id] = attribute;
  for (const operation of operations) model.operations[operation.id] = operation;
  owner.attributeIds = attributes.map((a) => a.id);
  owner.operationIds = operations.map((o) => o.id);
  for (const operation of operations) removed.delete(operation.id);
  clearCallsOperationRefs(model, removed);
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
        model.classes[id] = { ...model.classes[id], ...patch };
        touch(model);
      });
    },

    deleteClass: (id: string) => {
      commit(`Delete Class: ${read()?.classes[id]?.name ?? id}`, (model) => {
        delete model.classes[id];
        cascadeDeleteRelations(model, id);
        clearArchTraces(model, id);
        clearRepresentsRef(model, id);
        clearObjectNodeClassifierRefs(model, id);
        clearStateMachineContextRefs(model, id);
        touch(model);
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
        delete model.interfaces[id];
        cascadeDeleteRelations(model, id);
        clearArchTraces(model, id);
        touch(model);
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
        delete model.enums[id];
        cascadeDeleteRelations(model, id);
        touch(model);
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
