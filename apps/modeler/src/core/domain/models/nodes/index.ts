export * from './base.types';
export * from './class-diagram.types';
export * from './use-case.types';
export * from './domain-model.types';
export * from './sequence-diagram.types';
export * from './activity-diagram.types';
export * from './er-diagram.types';
export * from './state-machine.types';
export * from './deployment.types';

import type { ClassDiagramNode } from './class-diagram.types';
import type { UseCaseDiagramNode } from './use-case.types';
import type { DomainModelDiagramNode } from './domain-model.types';
import type { SequenceDiagramNode } from './sequence-diagram.types';
import type { ActivityDiagramNode } from './activity-diagram.types';
import type { ErDiagramNode } from './er-diagram.types';
import type { StateMachineDiagramNode } from './state-machine.types';
import type { DeploymentDiagramNode } from './deployment.types';

export type DomainNode =
  | ClassDiagramNode
  | UseCaseDiagramNode
  | DomainModelDiagramNode
  | SequenceDiagramNode
  | ActivityDiagramNode
  | ErDiagramNode
  | StateMachineDiagramNode
  | DeploymentDiagramNode;

export const isClassDiagramNode = (node: DomainNode): node is ClassDiagramNode => {
  return ['CLASS', 'INTERFACE', 'ABSTRACT_CLASS', 'ENUM', 'NOTE'].includes(node.type);
};

export const isUseCaseDiagramNode = (node: DomainNode): node is UseCaseDiagramNode => {
  return ['ACTOR', 'USE_CASE', 'SYSTEM_BOUNDARY'].includes(node.type);
};

export const isDomainModelDiagramNode = (node: DomainNode): node is DomainModelDiagramNode => {
  return node.type === 'DOMAIN_ENTITY';
};

export const isSequenceDiagramNode = (node: DomainNode): node is SequenceDiagramNode => {
  return ['LIFELINE', 'ACTIVATION', 'FRAGMENT'].includes(node.type);
};

export const isActivityDiagramNode = (node: DomainNode): node is ActivityDiagramNode => {
  return [
    'ACTION', 'CALL_OPERATION', 'INITIAL_NODE', 'ACTIVITY_FINAL',
    'DECISION', 'MERGE', 'FORK', 'JOIN', 'FLOW_FINAL', 'OBJECT_NODE',
    'ACTIVITY_PARTITION',
  ].includes(node.type);
};

export const isErDiagramNode = (node: DomainNode): node is ErDiagramNode => {
  return ['ER_ENTITY', 'ER_ATTRIBUTE', 'ER_RELATIONSHIP', 'ER_SPECIALIZATION'].includes(node.type);
};
