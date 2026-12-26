/** Actors, use cases, system boundaries and modules. */
import type {
  IRActor,
  IRSystemBoundary,
  IRUCModule,
  IRUseCase,
} from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import { followRename } from './actorClassLink';
import { removeElement } from './removeElement';

export function actorAndCaseOps({ commit, read }: OpsContext) {
  return {
    createActor: (data: Omit<IRActor, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Actor: ${data.name}`, (model) => {
        model.actors = model.actors ?? {};
        model.actors[id] = { ...data, id, kind: 'ACTOR' };
        touch(model);
      });
      return id;
    },

    createUseCase: (data: Omit<IRUseCase, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create UseCase: ${data.name}`, (model) => {
        model.useCases = model.useCases ?? {};
        model.useCases[id] = { ...data, id, kind: 'USECASE' };
        touch(model);
      });
      return id;
    },

    createSystemBoundary: (data: Omit<IRSystemBoundary, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create System: ${data.name}`, (model) => {
        model.systemBoundaries = model.systemBoundaries ?? {};
        model.systemBoundaries[id] = { ...data, id, kind: 'SYSTEM_BOUNDARY' };
        touch(model);
      });
      return id;
    },

    createUCModule: (data: Omit<IRUCModule, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Module: ${data.name}`, (model) => {
        model.ucModules = model.ucModules ?? {};
        model.ucModules[id] = { ...data, id, kind: 'UC_MODULE' };
        touch(model);
      });
      return id;
    },

    updateActor: (id: string, patch: Partial<IRActor>) => {
      commit(`Rename Actor: ${read()?.actors?.[id]?.name ?? id}`, (model) => {
        if (!model.actors?.[id]) return;
        const { name, classId } = model.actors[id];
        model.actors[id] = { ...model.actors[id], ...patch };
        // A rename travels over a link that was already there, not one made with it.
        if (classId && model.actors[id].classId === classId) followRename(model, id, name, model.actors[id].name);
        touch(model);
      });
    },

    /** A new class for this actor, named and linked in one step. `patch` is applied first. */
    createClassForActor: (id: string, patch: Partial<IRActor> = {}): string | null => {
      if (!read()?.actors?.[id]) return null;
      const classId = newId();
      commit(`Create Class: ${patch.name ?? read()?.actors?.[id]?.name ?? id}`, (model) => {
        if (!model.actors?.[id]) return;
        model.actors[id] = { ...model.actors[id], ...patch, classId };
        model.classes[classId] = {
          id: classId, kind: 'CLASS', name: model.actors[id].name, attributeIds: [], operationIds: [],
        };
        touch(model);
      });
      return classId;
    },

    updateUseCase: (id: string, patch: Partial<IRUseCase>) => {
      commit(`Rename UseCase: ${read()?.useCases?.[id]?.name ?? id}`, (model) => {
        if (!model.useCases?.[id]) return;
        model.useCases[id] = { ...model.useCases[id], ...patch };
        touch(model);
      });
    },

    updateSystemBoundary: (id: string, patch: Partial<IRSystemBoundary>) => {
      commit(`Rename System: ${read()?.systemBoundaries?.[id]?.name ?? id}`, (model) => {
        if (!model.systemBoundaries?.[id]) return;
        model.systemBoundaries[id] = { ...model.systemBoundaries[id], ...patch };
        touch(model);
      });
    },

    updateUCModule: (id: string, patch: Partial<IRUCModule>) => {
      commit(`Rename Module: ${read()?.ucModules?.[id]?.name ?? id}`, (model) => {
        if (!model.ucModules?.[id]) return;
        model.ucModules[id] = { ...model.ucModules[id], ...patch };
        touch(model);
      });
    },

    /** Cascades: the relations that touch it go too. */
    deleteActor: (id: string) => {
      commit(`Delete Actor: ${read()?.actors?.[id]?.name ?? id}`, (model) => {
        if (!model.actors?.[id]) return;
        removeElement(model, id);
      });
    },

    deleteUseCase: (id: string) => {
      commit(`Delete Use Case: ${read()?.useCases?.[id]?.name ?? id}`, (model) => {
        if (!model.useCases?.[id]) return;
        removeElement(model, id);
      });
    },
  };
}
