import type { BaseDomainEdge, Labelable } from './base.types';

/** Leaving one vertex for another when `trigger` happens and `guard` holds. */
export interface TransitionEdge extends BaseDomainEdge, Labelable {
  type: 'TRANSITION';
  trigger?: string;
  guard?: string;
  effect?: string;
}

export type StateMachineDiagramEdge = TransitionEdge;
