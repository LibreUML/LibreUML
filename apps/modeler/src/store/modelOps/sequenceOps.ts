/** Lifelines, messages and combined fragments of a sequence diagram. */
import type {
  DiagramView,
  IRInteractionFragment,
  IRLifeline,
  IRMessage,
} from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import {
  applyMessageCreation,
  cascadeDeleteFragment,
  cascadeDeleteLifeline,
  cascadeDeleteMessage,
} from './sequenceRules';
import { unlinkedCalls } from './operationLink';
import { applyLifelineSubject } from './lifelineSubject';

export function sequenceOps({ commit, read }: OpsContext) {
  const lifelineName = (id: string) => read()?.lifelines?.[id]?.name ?? id;
  const messageName = (id: string) => read()?.messages?.[id]?.name ?? id;

  return {
    createLifeline: (data: Omit<IRLifeline, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Lifeline: ${data.name}`, (model) => {
        model.lifelines = model.lifelines ?? {};
        model.lifelines[id] = { ...data, id, kind: 'LIFELINE' };
        touch(model);
      });
      return id;
    },

    updateLifeline: (id: string, patch: Partial<IRLifeline>) => {
      commit(`Update Lifeline: ${lifelineName(id)}`, (model) => {
        if (!model.lifelines?.[id]) return;
        model.lifelines[id] = { ...model.lifelines[id], ...patch };
        touch(model);
      });
    },

    /** `subject` is a class, interface or actor id, nothing, or a new class by that name. One step. */
    setLifelineSubject: (
      id: string,
      subject: string | undefined | { newClass: string },
      patch: Partial<IRLifeline> = {},
    ) => {
      commit(`Update Lifeline: ${lifelineName(id)}`, (model) => {
        const lifeline = model.lifelines?.[id];
        if (!lifeline) return;
        Object.assign(lifeline, patch);
        let subjectId = typeof subject === 'string' ? subject : undefined;
        if (typeof subject === 'object') {
          subjectId = newId();
          model.classes[subjectId] = {
            id: subjectId, kind: 'CLASS', name: subject.newClass, attributeIds: [], operationIds: [],
          };
        }
        applyLifelineSubject(model, id, subjectId);
        touch(model);
      });
    },

    deleteLifeline: (id: string) => {
      commit(`Delete Lifeline: ${lifelineName(id)}`, (model) => {
        if (!model.lifelines?.[id]) return;
        delete model.lifelines[id];
        cascadeDeleteLifeline(model, id);
        touch(model);
      });
    },

    createMessage: (data: Omit<IRMessage, 'id' | 'kind'>): string => {
      const id = newId();
      const activationId = newId();
      commit(`Create Message: ${data.name || data.messageKind}`, (model) => {
        applyMessageCreation(model, id, activationId, data);
        touch(model);
      });
      return id;
    },

    /**
     * Inserts a message at the 1-based slot in `data.sequenceNumber`, moving the
     * messages at or after it down by one: a message lands where it is dropped.
     */
    insertMessageAt: (data: Omit<IRMessage, 'id' | 'kind'>): string => {
      const id = newId();
      const activationId = newId();
      commit(`Insert Message: ${data.name || data.messageKind}`, (model) => {
        for (const message of Object.values(model.messages ?? {})) {
          if (message.sequenceNumber >= data.sequenceNumber) message.sequenceNumber += 1;
        }
        applyMessageCreation(model, id, activationId, data);
        touch(model);
      });
      return id;
    },

    /** Points each call that names an operation of its target at that operation, in one step. */
    linkCalls: (view: DiagramView | null): number => {
      const current = read();
      const calls = current ? unlinkedCalls(current, view) : [];
      if (calls.length === 0) return 0;
      commit('Link Calls to Operations', (model) => {
        for (const { messageId, operationId } of calls) model.messages![messageId].operationId = operationId;
        touch(model);
      });
      return calls.length;
    },

    updateMessage: (id: string, patch: Partial<IRMessage>) => {
      commit(`Update Message: ${messageName(id)}`, (model) => {
        if (!model.messages?.[id]) return;
        model.messages[id] = { ...model.messages[id], ...patch };
        touch(model);
      });
    },

    deleteMessage: (id: string) => {
      commit(`Delete Message: ${messageName(id)}`, (model) => {
        if (!model.messages?.[id]) return;
        cascadeDeleteMessage(model, id);
        touch(model);
      });
    },

    reorderMessages: (updates: Array<{ id: string; sequenceNumber: number }>) => {
      commit('Reorder Messages', (model) => {
        if (!model.messages) return;
        for (const { id, sequenceNumber } of updates) {
          if (model.messages[id]) model.messages[id].sequenceNumber = sequenceNumber;
        }
        touch(model);
      });
    },

    createFragment: (data: Omit<IRInteractionFragment, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create Fragment: ${data.fragmentKind}`, (model) => {
        model.interactionFragments = model.interactionFragments ?? {};
        model.interactionFragments[id] = { ...data, id, kind: 'FRAGMENT' };
        touch(model);
      });
      return id;
    },

    updateFragment: (id: string, patch: Partial<IRInteractionFragment>) => {
      commit('Update Fragment', (model) => {
        if (!model.interactionFragments?.[id]) return;
        model.interactionFragments[id] = { ...model.interactionFragments[id], ...patch };
        touch(model);
      });
    },

    deleteFragment: (id: string) => {
      commit('Delete Fragment', (model) => {
        if (!model.interactionFragments?.[id]) return;
        cascadeDeleteFragment(model, id);
        touch(model);
      });
    },
  };
}
