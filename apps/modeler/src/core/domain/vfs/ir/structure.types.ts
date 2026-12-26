/** Object, component and deployment elements. */
import type { IRElement } from './base.types';

export interface IRObjectInstance extends IRElement {
  kind: 'OBJECT_INSTANCE';
  classifierId: string;
  slots: Record<string, string>;
}

export interface IRComponent extends IRElement {
  kind: 'COMPONENT';
  providedInterfaces: string[];
  requiredInterfaces: string[];
}

export interface IRNode extends IRElement {
  kind: 'NODE';
  deployedComponents: string[];
}

export interface IRArtifact extends IRElement {
  kind: 'ARTIFACT';
  fileName?: string;
}
