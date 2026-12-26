import type { BaseDomainNode, Documentable } from './base.types';
import type { NoteNode } from './class-diagram.types';
import type { DeploymentNodeKind } from '../../vfs/ir/structure.types';

export type DeploymentDiagramNodeType = 'DEPLOYMENT_NODE' | 'ARTIFACT' | 'COMPONENT' | 'NOTE';

/** A node, artifact or component, as a validator sees it. */
export interface DeploymentElementNode extends BaseDomainNode, Documentable {
  type: 'DEPLOYMENT_NODE' | 'ARTIFACT' | 'COMPONENT';
  name: string;
  nodeType?: DeploymentNodeKind;
  parentNodeId?: string;
  fileName?: string;
}

export type DeploymentDiagramNode = DeploymentElementNode | NoteNode;
