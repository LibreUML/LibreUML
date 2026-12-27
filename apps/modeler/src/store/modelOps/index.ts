/**
 * Every change that can be made to a semantic model, in one place. The project
 * model (model.store) and a standalone file's model (standaloneModelOps) are
 * both built from this, so they cannot drift apart.
 */
import type { OpsContext } from './context';
import { activityOps } from './activityOps';
import { architectureOps } from './architectureOps';
import { classifierOps } from './classifierOps';
import { domainOps } from './domainOps';
import { erOps } from './erOps';
import { packageOps } from './packageOps';
import { relationOps } from './relationOps';
import { sequenceOps } from './sequenceOps';
import { sequenceRecordOps } from './sequenceRecordOps';
import { stateMachineOps } from './stateMachineOps';
import { deploymentOps } from './deploymentOps';
import { objectOps } from './objectOps';
import { actorAndCaseOps } from './actorAndCaseOps';

export type { OpsContext };

export function buildModelOps(ctx: OpsContext) {
  return {
    ...classifierOps(ctx),
    ...actorAndCaseOps(ctx),
    ...domainOps(ctx),
    ...relationOps(ctx),
    ...packageOps(ctx),
    ...sequenceOps(ctx),
    ...sequenceRecordOps(ctx),
    ...activityOps(ctx),
    ...stateMachineOps(ctx),
    ...deploymentOps(ctx),
    ...objectOps(ctx),
    ...erOps(ctx),
    ...architectureOps(ctx),
  };
}

export type ModelOperations = ReturnType<typeof buildModelOps>;
