import type { BaseDomainEdge, Labelable } from './base.types';

/** A communication path, «deploy», «manifest» or a plain dependency. */
export interface DeploymentEdge extends BaseDomainEdge, Labelable {
  type: 'ASSOCIATION' | 'DEPLOYMENT' | 'MANIFESTATION' | 'DEPENDENCY';
}

export type DeploymentDiagramEdge = DeploymentEdge;
