/** State machine diagrams (UML 2.5 §14, ADR-0028). */
import type { IRElement } from './base.types';

/** The behaviour a state machine diagram describes. Every vertex belongs to exactly one. */
export interface IRStateMachine extends IRElement {
  kind: 'STATE_MACHINE';
  /** The classifier whose life cycle this is. */
  contextClassifierId?: string;
}

/** Everything a transition can touch: a state, or one of the pseudostates. */
export type StateVertexKind =
  | 'STATE'
  | 'INITIAL'
  | 'FINAL'
  | 'CHOICE'
  | 'JUNCTION'
  | 'FORK'
  | 'JOIN'
  | 'SHALLOW_HISTORY'
  | 'DEEP_HISTORY'
  | 'TERMINATE';

export interface IRStateVertex extends IRElement {
  kind: 'STATE_VERTEX';
  vertexType: StateVertexKind;
  stateMachineId: string;
  /** The composite state this vertex is inside; undefined at the top level. */
  parentStateId?: string;
  /** STATE only: behaviour run on the way in, while there, and on the way out. */
  entry?: string;
  doActivity?: string;
  exit?: string;
}
