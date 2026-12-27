import { applyCreateObject, applyUpdateObject } from '../objectModelOps';
import { newId, type OpsContext } from './context';

export function objectOps({ commit, read }: OpsContext) {
  const named = (id: string) => read()?.objectInstances?.[id]?.name || id;

  return {
    createObject: (data: { name: string; classifierId?: string }): string => {
      const id = newId();
      commit(`Create Object: ${data.name}`, (model) => applyCreateObject(model, id, data));
      return id;
    },
    updateObject: (id: string, patch: Parameters<typeof applyUpdateObject>[2]) => {
      commit(`Update Object: ${named(id)}`, (model) => applyUpdateObject(model, id, patch));
    },
  };
}
