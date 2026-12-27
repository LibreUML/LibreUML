import type { IRArtifact, IRComponent, IRNode } from '../../core/domain/vfs/vfs.types';
import {
  applyCreateArtifact,
  applyCreateComponent,
  applyCreateDeploymentNode,
  applyDeleteDeploymentElement,
  applySetDeploymentParent,
  applyUpdateArtifact,
  applyUpdateComponent,
  applyUpdateDeploymentNode,
  deploymentElement,
} from '../deploymentModelOps';
import { applySetComponentParent } from '../componentModelOps';
import { newId, type OpsContext } from './context';

export function deploymentOps({ commit, read }: OpsContext) {
  const named = (id: string) => {
    const model = read();
    return (model && deploymentElement(model, id)?.name) || id;
  };

  return {
    createDeploymentNode: (data: Omit<IRNode, 'id' | 'kind' | 'deployedComponents'>): string => {
      const id = newId();
      commit(`Create Node: ${data.name}`, (model) => applyCreateDeploymentNode(model, id, data));
      return id;
    },
    updateDeploymentNode: (id: string, patch: Partial<IRNode>) => {
      commit(`Update Node: ${named(id)}`, (model) => applyUpdateDeploymentNode(model, id, patch));
    },
    createArtifact: (data: Omit<IRArtifact, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Artifact: ${data.name}`, (model) => applyCreateArtifact(model, id, data));
      return id;
    },
    updateArtifact: (id: string, patch: Partial<IRArtifact>) => {
      commit(`Update Artifact: ${named(id)}`, (model) => applyUpdateArtifact(model, id, patch));
    },
    createComponent: (data: { name: string }): string => {
      const id = newId();
      commit(`Create Component: ${data.name}`, (model) => applyCreateComponent(model, id, data));
      return id;
    },
    updateComponent: (id: string, patch: Partial<IRComponent>) => {
      commit(`Update Component: ${named(id)}`, (model) => applyUpdateComponent(model, id, patch));
    },
    /** Puts a component inside another, or takes it out. */
    setComponentParent: (id: string, parentComponentId: string | undefined) => {
      commit(`Move: ${named(id)}`, (model) => applySetComponentParent(model, id, parentComponentId));
    },
    /** Cascades: what is nested inside and every line touching it go with it. */
    deleteDeploymentElement: (id: string) => {
      commit(`Delete: ${named(id)}`, (model) => applyDeleteDeploymentElement(model, id));
    },
    /** Puts a node or artifact inside a node, or takes it out. */
    setDeploymentParent: (id: string, parentNodeId: string | undefined) => {
      commit(`Move: ${named(id)}`, (model) => applySetDeploymentParent(model, id, parentNodeId));
    },
  };
}
