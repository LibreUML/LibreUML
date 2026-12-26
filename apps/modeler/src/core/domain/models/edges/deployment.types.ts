import type { BaseDomainEdge, Labelable } from './base.types';

/** A communication path between nodes, an artifact deployed on one, or a plain dependency. */
export interface DeploymentEdge extends BaseDomainEdge, Labelable {
  type: 'ASSOCIATION' | 'DEPLOYMENT' | 'DEPENDENCY';
}

export type DeploymentDiagramEdge = DeploymentEdge;
