/** Actors, use cases, system boundaries and modules. */
import type {
  IRActor,
  IRSystemBoundary,
  IRUCModule,
  IRUseCase,
} from '../../core/domain/vfs/vfs.types';
import { clearArchTraces } from '../archTraceOps';
import { clearRepresentsRef } from '../activityModelOps';
import { newId, touch, type OpsContext } from './context';
import { cascadeDeleteRelations } from './relationOps';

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
        model.actors[id] = { ...model.actors[id], ...patch };
        touch(model);
      });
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
        delete model.actors[id];
        cascadeDeleteRelations(model, id);
        clearArchTraces(model, id);
        clearRepresentsRef(model, id);
        touch(model);
      });
    },

    deleteUseCase: (id: string) => {
      commit(`Delete Use Case: ${read()?.useCases?.[id]?.name ?? id}`, (model) => {
        if (!model.useCases?.[id]) return;
        delete model.useCases[id];
        cascadeDeleteRelations(model, id);
        clearArchTraces(model, id);
        touch(model);
      });
    },
  };
}
