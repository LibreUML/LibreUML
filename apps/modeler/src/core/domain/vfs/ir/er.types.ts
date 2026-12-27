/** Entity-relationship diagrams (Chen and crow's foot). */
import type { IRElement } from './base.types';

/** Notation an ER_DIAGRAM is drawn with. Lives on DiagramView, not in the model. */
export type ErNotation = 'CHEN' | 'CROWS_FOOT';

/** Value used when DiagramView.erNotation is absent. */
export const DEFAULT_ER_NOTATION: ErNotation = 'CHEN';

/**
 * "Look-here" participation constraint (Elmasri/Navathe): every instance of the
 * entity takes part in min..max instances of the relationship. max null = N.
 */
export interface ErCardinality { min: number; max: number | null }

export interface IRErEntity extends IRElement {
  kind: 'ER_ENTITY';
  isWeak?: boolean;
  /** Single source of truth for attribute ownership and order. */
  attributeIds: string[];
}

export interface IRErAttribute extends IRElement {
  kind: 'ER_ATTRIBUTE';
  /** Free text ('INT', 'VARCHAR(80)'): crow's foot rows and DDL. */
  dataType?: string;
  /** The enumerations and data types `dataType` names, by name. */
  typeRefs?: Record<string, string>;
  /** Part of the primary key (composite PK = several isKey). */
  isKey?: boolean;
  /** Discriminator of a weak entity. */
  isPartialKey?: boolean;
  isMultivalued?: boolean;
  isDerived?: boolean;
  /** DDL only. Absent = !isKey. */
  isNullable?: boolean;
  /** Sub-attributes of a composite attribute. Absent/[] = simple. */
  attributeIds?: string[];
}

export interface IRErRelationship extends IRElement {
  kind: 'ER_RELATIONSHIP';
  isIdentifying?: boolean;
  attributeIds: string[];
  // Participants: relations with kind 'ER_PARTICIPATION' and sourceId === id.
}

/** EER specialization (typed now; operations and UI come in a later phase). */
export interface IRErSpecialization extends IRElement {
  kind: 'ER_SPECIALIZATION';
  isDisjoint: boolean;
  isTotal: boolean;
  // Supertype: one ER_ISA_SUPER relation (source = spec, target = entity).
  // Subtypes: N ER_ISA_SUB relations (source = spec, target = entity).
}
