/** Object, component and deployment elements. */
import type { IRElement } from './base.types';

export interface IRObjectInstance extends IRElement {
  kind: 'OBJECT_INSTANCE';
  /** The class it is an instance of; an object may have none. */
  classifierId?: string;
  /** The value of each slot, by the id of its attribute. */
  slots: Record<string, string>;
}

export interface IRComponent extends IRElement {
  kind: 'COMPONENT';
  /** Unused: the lines to each interface say it (a realization or a usage). */
  providedInterfaces: string[];
  requiredInterfaces: string[];
  /** The component this one is a part of; undefined at the top level. */
  parentComponentId?: string;
}

/** A generic node, hardware, or software that runs other software (UML 2.5 §19.4). */
export type DeploymentNodeKind = 'NODE' | 'DEVICE' | 'EXECUTION_ENVIRONMENT';

export interface IRNode extends IRElement {
  kind: 'NODE';
  /** Absent means a generic node. */
  nodeType?: DeploymentNodeKind;
  /** The node this one is inside; undefined at the top level. */
  parentNodeId?: string;
  deployedComponents: string[];
}

export interface IRArtifact extends IRElement {
  kind: 'ARTIFACT';
  /** The node it is drawn inside, which is one way of saying it is deployed there. */
  parentNodeId?: string;
  fileName?: string;
}
