/** Domain-model entities and their attributes. */
import type { IRDomainAttribute, IRDomainEntity, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import { cascadeDeleteRelations } from './relationOps';
import { applyClassFor, followRename } from './classLink';

function applyEntityPatch(model: SemanticModel, id: string, patch: Partial<IRDomainEntity>): void {
  if (!model.domainEntities?.[id]) return;
  const { name, classId } = model.domainEntities[id];
  model.domainEntities[id] = { ...model.domainEntities[id], ...patch };
  // A rename travels over a link that was already there, not one made with it.
  if (classId && model.domainEntities[id].classId === classId) {
    followRename(model, id, name, model.domainEntities[id].name);
  }
}

function applyEntityAttributes(model: SemanticModel, id: string, attributes: IRDomainAttribute[]): void {
  const entity = model.domainEntities?.[id];
  if (!entity) return;
  model.domainAttributes = model.domainAttributes ?? {};
  for (const attributeId of entity.attributeIds) delete model.domainAttributes[attributeId];
  for (const attribute of attributes) model.domainAttributes[attribute.id] = attribute;
  entity.attributeIds = attributes.map((a) => a.id);
}

export function domainOps({ commit, read }: OpsContext) {
  const nameOf = (id: string) => read()?.domainEntities?.[id]?.name ?? id;

  return {
    createDomainEntity: (data: Omit<IRDomainEntity, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Entity: ${data.name}`, (model) => {
        model.domainEntities = model.domainEntities ?? {};
        model.domainAttributes = model.domainAttributes ?? {};
        model.domainEntities[id] = { ...data, id, kind: 'DOMAIN_ENTITY' };
        touch(model);
      });
      return id;
    },

    updateDomainEntity: (id: string, patch: Partial<IRDomainEntity>) => {
      commit(`Update Entity: ${nameOf(id)}`, (model) => {
        applyEntityPatch(model, id, patch);
        touch(model);
      });
    },

    setDomainEntityAttributes: (id: string, attributes: IRDomainAttribute[]) => {
      commit(`Update Attributes: ${nameOf(id)}`, (model) => {
        applyEntityAttributes(model, id, attributes);
        touch(model);
      });
    },

    /** Everything the entity dialog edits, as one step. */
    saveDomainEntity: (
      id: string,
      patch: Partial<IRDomainEntity>,
      attributes: IRDomainAttribute[],
      createClass = false,
    ) => {
      commit(`Update Entity: ${nameOf(id)}`, (model) => {
        applyEntityPatch(model, id, patch);
        applyEntityAttributes(model, id, attributes);
        if (createClass) applyClassFor(model, id, newId());
        touch(model);
      });
    },

    deleteDomainEntity: (id: string) => {
      commit(`Delete Entity: ${nameOf(id)}`, (model) => {
        model.domainAttributes = model.domainAttributes ?? {};
        const entity = model.domainEntities?.[id];
        if (entity) {
          for (const attributeId of entity.attributeIds) delete model.domainAttributes[attributeId];
          delete model.domainEntities![id];
        }
        cascadeDeleteRelations(model, id);
        touch(model);
      });
    },
  };
}
