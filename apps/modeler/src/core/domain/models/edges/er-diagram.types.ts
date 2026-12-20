import type { BaseDomainEdge } from './base.types';

export type ErDiagramEdgeType = 'ER_PARTICIPATION' | 'ER_ISA_SUPER' | 'ER_ISA_SUB';

export interface ErParticipationEdge extends BaseDomainEdge {
  type: 'ER_PARTICIPATION';
  min: number;
  /** null = N (unbounded) */
  max: number | null;
  role?: string;
}

export interface ErIsaSuperEdge extends BaseDomainEdge {
  type: 'ER_ISA_SUPER';
}

export interface ErIsaSubEdge extends BaseDomainEdge {
  type: 'ER_ISA_SUB';
}

export type ErDiagramEdge = ErParticipationEdge | ErIsaSuperEdge | ErIsaSubEdge;
