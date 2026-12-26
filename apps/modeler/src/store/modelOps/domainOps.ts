/** Domain-model entities and their attributes. */
import type { IRDomainAttribute, IRDomainEntity } from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import { cascadeDeleteRelations } from './relationOps';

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
        if (!model.domainEntities?.[id]) return;
        model.domainEntities[id] = { ...model.domainEntities[id], ...patch };
        touch(model);
      });
    },

    setDomainEntityAttributes: (id: string, attributes: IRDomainAttribute[]) => {
      commit(`Update Attributes: ${nameOf(id)}`, (model) => {
        const entity = model.domainEntities?.[id];
        if (!entity) return;
        model.domainAttributes = model.domainAttributes ?? {};
        for (const attributeId of entity.attributeIds) delete model.domainAttributes[attributeId];
        for (const attribute of attributes) model.domainAttributes[attribute.id] = attribute;
        entity.attributeIds = attributes.map((a) => a.id);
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
