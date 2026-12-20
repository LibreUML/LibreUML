import type { BaseDomainNode, Documentable } from './base.types';
import type { NoteNode } from './class-diagram.types';

export type ErDiagramNodeType =
  | 'ER_ENTITY'
  | 'ER_ATTRIBUTE'
  | 'ER_RELATIONSHIP'
  | 'ER_SPECIALIZATION'
  | 'NOTE';

export interface ErEntityNode extends BaseDomainNode, Documentable {
  type: 'ER_ENTITY';
  name: string;
  isWeak?: boolean;
  attributeIds: string[];
}

export interface ErAttributeNode extends BaseDomainNode, Documentable {
  type: 'ER_ATTRIBUTE';
  name: string;
  /** Filled by the adapter from the owner index; not stored in the IR. */
  ownerId?: string;
  isKey?: boolean;
  isPartialKey?: boolean;
  isMultivalued?: boolean;
  isDerived?: boolean;
  dataType?: string;
  attributeIds?: string[];
}

export interface ErRelationshipNode extends BaseDomainNode, Documentable {
  type: 'ER_RELATIONSHIP';
  name: string;
  isIdentifying?: boolean;
  attributeIds: string[];
}

export interface ErSpecializationNode extends BaseDomainNode, Documentable {
  type: 'ER_SPECIALIZATION';
  isDisjoint: boolean;
  isTotal: boolean;
}

export type ErDiagramNode =
  | ErEntityNode
  | ErAttributeNode
  | ErRelationshipNode
  | ErSpecializationNode
  | NoteNode;
