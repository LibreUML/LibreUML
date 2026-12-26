/** Activities, their nodes and partitions. The rules live in activityModelOps. */
import type { IRActivity, IRActivityNode, IRActivityPartition } from '../../core/domain/vfs/vfs.types';
import {
  applyCreateActivity,
  applyUpdateActivity,
  applyDeleteActivity,
  applyCreateActivityNode,
  applyUpdateActivityNode,
  applyDeleteActivityNode,
  applyCreateActivityPartition,
  applyUpdateActivityPartition,
  applyDeleteActivityPartition,
} from '../activityModelOps';
import { newId, type OpsContext } from './context';

export function activityOps({ commit, read }: OpsContext) {
  const activity = (id: string) => read()?.activities?.[id]?.name ?? id;
  const node = (id: string) => read()?.activityNodes?.[id]?.name ?? id;
  const partition = (id: string) => read()?.activityPartitions?.[id]?.name ?? id;

  return {
    createActivity: (data: Omit<IRActivity, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Activity: ${data.name}`, (model) => applyCreateActivity(model, id, data));
      return id;
    },
    updateActivity: (id: string, patch: Partial<IRActivity>) => {
      commit(`Update Activity: ${activity(id)}`, (model) => applyUpdateActivity(model, id, patch));
    },
    /** Cascades: takes the activity's nodes, partitions and their flows with it. */
    deleteActivity: (id: string) => {
      commit(`Delete Activity: ${activity(id)}`, (model) => applyDeleteActivity(model, id));
    },

    createActivityNode: (data: Omit<IRActivityNode, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Activity Node: ${data.name}`, (model) => applyCreateActivityNode(model, id, data));
      return id;
    },
    updateActivityNode: (id: string, patch: Partial<IRActivityNode>) => {
      commit(`Update Activity Node: ${node(id)}`, (model) => applyUpdateActivityNode(model, id, patch));
    },
    /** Cascades: takes the flows in and out of the node with it. */
    deleteActivityNode: (id: string) => {
      commit(`Delete Activity Node: ${node(id)}`, (model) => applyDeleteActivityNode(model, id));
    },

    createActivityPartition: (data: Omit<IRActivityPartition, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Partition: ${data.name}`, (model) => applyCreateActivityPartition(model, id, data));
      return id;
    },
    updateActivityPartition: (id: string, patch: Partial<IRActivityPartition>) => {
      commit(`Update Partition: ${partition(id)}`, (model) => applyUpdateActivityPartition(model, id, patch));
    },
    /** Nodes in the lane survive it, falling back to living outside any lane. */
    deleteActivityPartition: (id: string) => {
      commit(`Delete Partition: ${partition(id)}`, (model) => applyDeleteActivityPartition(model, id));
    },
  };
}
