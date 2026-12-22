/**
 * Decision register — types (ADR-0023).
 *
 * Pure TypeScript: nothing here imports React, Konva or Zustand (ADR-0021).
 */

export type DecisionStatus = 'DRAFT' | 'ACCEPTED' | 'SUPERSEDED';

/** What a decision is about. `element` is any semantic element of the model. */
export type DecisionLinkKind = 'element' | 'relation' | 'diagram';

export interface DecisionLink {
  kind: DecisionLinkKind;
  id: string;
  /**
   * The target's name as it was when the decision was accepted. It is what the
   * record shows once the target has been renamed or deleted.
   */
  label: string;
}

/** A picture of a diagram as it was: the diagram moves on, the record does not. */
export interface DecisionSnapshot {
  diagramId: string;
  name: string;
  svg: string;
  takenAt: number;
}

export interface DecisionSections {
  title: string;
  context: string;
  decision: string;
  alternatives: string;
  consequences: string;
}

export interface Decision extends DecisionSections {
  id: string;
  status: DecisionStatus;
  createdAt: number;
  links: DecisionLink[];
  snapshots: DecisionSnapshot[];
  /** Set on acceptance. Sequential and never reused. */
  number?: number;
  decidedAt?: number;
  /** Digest of everything that may no longer change. Set on acceptance. */
  seal?: string;
  /** The accepted decision this one replaces. */
  supersedes?: string;
  /** Set on an accepted decision when its replacement is accepted. */
  supersededBy?: string;
}

export interface DecisionRegister {
  decisions: Record<string, Decision>;
  /** Highest number ever handed out, kept so a number is never reused. */
  counter: number;
}

export function emptyDecisionRegister(): DecisionRegister {
  return { decisions: {}, counter: 0 };
}

export type DecisionErrorCode =
  | 'NOT_FOUND'
  | 'DUPLICATE_ID'
  | 'SEALED'
  | 'INCOMPLETE'
  | 'NOT_ACCEPTED'
  | 'ALREADY_SUPERSEDED'
  | 'SUPERSEDE_PENDING';

export interface DecisionError {
  code: DecisionErrorCode;
  message: string;
}

export type DecisionResult =
  | { ok: true; register: DecisionRegister }
  | { ok: false; error: DecisionError };

export type DecisionProblemCode =
  | 'SEAL_BROKEN'
  | 'NUMBER_DUPLICATE'
  | 'SUPERSEDE_INCONSISTENT'
  | 'ACCEPTED_WITHOUT_LINKS'
  | 'LINK_TARGET_MISSING';

export interface DecisionProblem {
  code: DecisionProblemCode;
  severity: 'error' | 'warning';
  decisionId: string;
  message: string;
}
