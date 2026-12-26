/**
 * The sequence elements that are plain records: created, patched and deleted
 * with no rule of their own beyond what `onDelete` says.
 */
import type {
  IRActivation,
  IRContinuation,
  IRCoregion,
  IRGate,
  IRGeneralOrdering,
  IRInteractionUse,
  IRStateInvariant,
  IRTimeConstraint,
  SemanticModel,
} from '../../core/domain/vfs/vfs.types';
import { newId, touch, type OpsContext } from './context';
import { clearGateRefsOnMessages } from './sequenceRules';

interface Records {
  activations: IRActivation;
  stateInvariants: IRStateInvariant;
  interactionUses: IRInteractionUse;
  gates: IRGate;
  generalOrderings: IRGeneralOrdering;
  timeConstraints: IRTimeConstraint;
  coregions: IRCoregion;
  continuations: IRContinuation;
}

function recordOps<K extends keyof Records>(
  { commit }: OpsContext,
  collection: K,
  kind: Records[K]['kind'],
  noun: string,
  onDelete?: (model: SemanticModel, id: string) => void,
) {
  type Row = Records[K];
  type Table = Record<string, Row>;
  const tableOf = (model: SemanticModel) => model[collection] as Table | undefined;

  return {
    create: (data: Omit<Row, 'id' | 'kind'>): string => {
      const id = newId();
      commit(`Create ${noun}`, (model) => {
        const table = tableOf(model) ?? {};
        table[id] = { ...data, id, kind } as Row;
        (model as unknown as Record<K, Table>)[collection] = table;
        touch(model);
      });
      return id;
    },

    update: (id: string, patch: Partial<Row>): void => {
      commit(`Update ${noun}`, (model) => {
        const table = tableOf(model);
        if (!table?.[id]) return;
        table[id] = { ...table[id], ...patch };
        touch(model);
      });
    },

    remove: (id: string): void => {
      commit(`Delete ${noun}`, (model) => {
        const table = tableOf(model);
        if (!table?.[id]) return;
        delete table[id];
        onDelete?.(model, id);
        touch(model);
      });
    },
  };
}

export function sequenceRecordOps(ctx: OpsContext) {
  const activation = recordOps(ctx, 'activations', 'ACTIVATION', 'Activation');
  const invariant = recordOps(ctx, 'stateInvariants', 'STATE_INVARIANT', 'State Invariant');
  const use = recordOps(ctx, 'interactionUses', 'INTERACTION_USE', 'Interaction Use');
  const gate = recordOps(ctx, 'gates', 'GATE', 'Gate', (model, id) => clearGateRefsOnMessages(model, new Set([id])));
  const ordering = recordOps(ctx, 'generalOrderings', 'GENERAL_ORDERING', 'General Ordering');
  const constraint = recordOps(ctx, 'timeConstraints', 'TIME_CONSTRAINT', 'Time Constraint');
  const coregion = recordOps(ctx, 'coregions', 'COREGION', 'Coregion');
  const continuation = recordOps(ctx, 'continuations', 'CONTINUATION', 'Continuation');

  return {
    createActivation: activation.create,
    updateActivation: activation.update,
    deleteActivation: activation.remove,
    createStateInvariant: invariant.create,
    updateStateInvariant: invariant.update,
    deleteStateInvariant: invariant.remove,
    createInteractionUse: use.create,
    updateInteractionUse: use.update,
    deleteInteractionUse: use.remove,
    createGate: gate.create,
    updateGate: gate.update,
    deleteGate: gate.remove,
    createGeneralOrdering: ordering.create,
    updateGeneralOrdering: ordering.update,
    deleteGeneralOrdering: ordering.remove,
    createTimeConstraint: constraint.create,
    updateTimeConstraint: constraint.update,
    deleteTimeConstraint: constraint.remove,
    createCoregion: coregion.create,
    updateCoregion: coregion.update,
    deleteCoregion: coregion.remove,
    createContinuation: continuation.create,
    updateContinuation: continuation.update,
    deleteContinuation: continuation.remove,
  };
}
