/** Relationships between elements. */
import type { ErCardinality } from './er.types';
import type { TaggedValue } from './base.types';

export type RelationKind =
  | 'ASSOCIATION'
  | 'AGGREGATION'
  | 'COMPOSITION'
  | 'GENERALIZATION'
  | 'REALIZATION'
  | 'DEPENDENCY'
  | 'USAGE'
  | 'INCLUDE'
  | 'EXTEND'
  | 'TRANSITION'
  | 'CONTROL_FLOW'
  | 'OBJECT_FLOW'
  | 'EXCEPTION_HANDLER'
  | 'DEPLOYMENT'
  | 'MANIFESTATION'
  | 'PACKAGE_IMPORT'
  | 'PACKAGE_MERGE'
  | 'PACKAGE_ACCESS'
  | 'ER_PARTICIPATION'
  | 'ER_ISA_SUPER'
  | 'ER_ISA_SUB'
  /** Architecture relation (core/architecture): a verb between two elements. */
  | 'ARCH_RELATION'
  /** Derived edges only (attribute-to-owner connector). NEVER stored in model.relations. */
  | 'ER_ATTRIBUTE_LINK';

export interface IRAssociationEnd {
  elementId: string;
  role?: string;
  multiplicity?: string;
  isNavigable?: boolean;
  aggregation?: 'none' | 'shared' | 'composite';
}

export interface IRRelation {
  id: string;
  kind: RelationKind;
  sourceId: string;
  targetId: string;
  name?: string;
  sourceEnd?: IRAssociationEnd;
  targetEnd?: IRAssociationEnd;
  stereotypes?: string[];
  taggedValues?: TaggedValue[];
  isExternal?: boolean;
  condition?: string;      // «extend» guard condition
  extensionPoint?: string; // «extend» target extension point name
  /** CONTROL_FLOW / OBJECT_FLOW / TRANSITION guard, e.g. 'balance > 0'. */
  guard?: string;
  /** TRANSITION only: the event that fires it, e.g. 'pay()'. */
  trigger?: string;
  /** TRANSITION only: what it does on the way, e.g. 'notify()'. */
  effect?: string;
  /** CONTROL_FLOW / OBJECT_FLOW weight: '*', '1', or an expression. */
  weight?: string;
  /**
   * CONTROL_FLOW / OBJECT_FLOW only (v1.1): marks this flow as the
   * interrupting edge of the INTERRUPTIBLE_REGION its source belongs to
   * (`IRActivityNode.containerId`) — UML 2.5 §15.3's zigzag arrow. Rendered
   * as a dashed line with a `↯` marker in the flow label rather than a real
   * zigzag stroke; same conformance scope cut as guard/weight above.
   */
  isInterrupting?: boolean;
  /** ER_PARTICIPATION only: look-here (min,max) of the entity and optional role. */
  erParticipation?: ErCardinality & { role?: string };
}
