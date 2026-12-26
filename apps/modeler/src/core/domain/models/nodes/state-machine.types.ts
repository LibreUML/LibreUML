import type { BaseDomainNode, Documentable } from './base.types';
import type { NoteNode } from './class-diagram.types';
import type { StateVertexKind } from '../../vfs/ir/stateMachine.types';

export type StateVertexNodeType = `SM_${StateVertexKind}`;

export type StateMachineDiagramNodeType = StateVertexNodeType | 'NOTE';

/** A state or pseudostate, as a validator sees it. */
export interface StateVertexNode extends BaseDomainNode, Documentable {
  type: StateVertexNodeType;
  name: string;
  stateMachineId?: string;
  parentStateId?: string;
  entry?: string;
  doActivity?: string;
  exit?: string;
}

export type StateMachineDiagramNode = StateVertexNode | NoteNode;
