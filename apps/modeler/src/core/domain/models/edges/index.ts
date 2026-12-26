export * from './base.types';
export * from './class-diagram.types';
export * from './use-case.types';
export * from './domain-model.types';
export * from './sequence-diagram.types';
export * from './activity-diagram.types';
export * from './er-diagram.types';
export * from './state-machine.types';
export * from './deployment.types';

import type { ClassDiagramEdge } from './class-diagram.types';
import type { UseCaseDiagramEdge } from './use-case.types';
import type { DomainModelDiagramEdge } from './domain-model.types';
import type { SequenceDiagramEdge } from './sequence-diagram.types';
import type { ActivityDiagramEdge } from './activity-diagram.types';
import type { ErDiagramEdge } from './er-diagram.types';
import type { StateMachineDiagramEdge } from './state-machine.types';
import type { DeploymentDiagramEdge } from './deployment.types';

export type DomainEdge =
  | ClassDiagramEdge
  | UseCaseDiagramEdge
  | DomainModelDiagramEdge
  | SequenceDiagramEdge
  | ActivityDiagramEdge
  | ErDiagramEdge
  | StateMachineDiagramEdge
  | DeploymentDiagramEdge;
