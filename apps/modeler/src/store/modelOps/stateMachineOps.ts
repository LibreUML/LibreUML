/** State machines and their vertices. The rules live in stateMachineModelOps. */
import type { IRStateMachine, IRStateVertex } from '../../core/domain/vfs/vfs.types';
import {
  applyCreateStateMachine,
  applyUpdateStateMachine,
  applyDeleteStateMachine,
  applyCreateStateVertex,
  applyUpdateStateVertex,
  applyDeleteStateVertex,
  applySetStateParent,
} from '../stateMachineModelOps';
import { newId, type OpsContext } from './context';

export function stateMachineOps({ commit, read }: OpsContext) {
  const machine = (id: string) => read()?.stateMachines?.[id]?.name ?? id;
  const vertex = (id: string) => {
    const v = read()?.stateVertices?.[id];
    return v?.name || v?.vertexType || id;
  };

  return {
    createStateMachine: (data: Omit<IRStateMachine, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create State Machine: ${data.name}`, (model) => applyCreateStateMachine(model, id, data));
      return id;
    },
    updateStateMachine: (id: string, patch: Partial<IRStateMachine>) => {
      commit(`Update State Machine: ${machine(id)}`, (model) => applyUpdateStateMachine(model, id, patch));
    },
    /** Cascades: vertices and their transitions go with it. */
    deleteStateMachine: (id: string) => {
      commit(`Delete State Machine: ${machine(id)}`, (model) => applyDeleteStateMachine(model, id));
    },

    createStateVertex: (data: Omit<IRStateVertex, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create State: ${data.name || data.vertexType}`, (model) => applyCreateStateVertex(model, id, data));
      return id;
    },
    updateStateVertex: (id: string, patch: Partial<IRStateVertex>) => {
      commit(`Update State: ${vertex(id)}`, (model) => applyUpdateStateVertex(model, id, patch));
    },
    /** Cascades: nested vertices and every transition touching them go with it. */
    deleteStateVertex: (id: string) => {
      commit(`Delete State: ${vertex(id)}`, (model) => applyDeleteStateVertex(model, id));
    },
    /** Puts a vertex inside a composite state, or takes it out. */
    setStateParent: (id: string, parentStateId: string | undefined) => {
      commit(`Move State: ${vertex(id)}`, (model) => applySetStateParent(model, id, parentStateId));
    },
  };
}
