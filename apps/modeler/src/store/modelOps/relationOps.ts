import type { IRRelation, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';

/** Removes every relation that starts or ends at an element. */
export function cascadeDeleteRelations(model: SemanticModel, elementId: string): void {
  for (const [id, relation] of Object.entries(model.relations)) {
    if (relation.sourceId === elementId || relation.targetId === elementId) delete model.relations[id];
  }
}

export function relationOps({ commit, read }: OpsContext) {
  const labelled = (verb: string, id: string) => {
    const relation = read()?.relations[id];
    return relation ? `${verb} Relation: ${relation.kind}` : `${verb} Relation`;
  };

  return {
    createRelation: (data: Omit<IRRelation, 'id'>): string => {
      const id = newId();
      commit(`Create Relation: ${data.kind}`, (model) => {
        model.relations[id] = { ...data, id };
        touch(model);
      });
      return id;
    },

    updateRelation: (id: string, patch: Partial<Omit<IRRelation, 'id'>>) => {
      commit(labelled('Update', id), (model) => {
        if (!model.relations[id]) return;
        model.relations[id] = { ...model.relations[id], ...patch };
        touch(model);
      });
    },

    deleteRelation: (id: string) => {
      commit(labelled('Delete', id), (model) => {
        delete model.relations[id];
        touch(model);
      });
    },
  };
}
