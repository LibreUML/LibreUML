/**
 * Architecture modelling core — types.
 *
 * Pure TypeScript: nothing here imports React, Konva or Zustand (ADR-0021).
 * The same module is meant to run in the editor, in a CLI and in a skill.
 *
 * The repository holds *elements* and *relations*. A diagram is only a view of
 * it, so an element exists once and may appear in many diagrams. What the
 * elements and relations may be, and which can be connected, is not code: it is
 * a `Viewpoint`, plain data (see `viewpoints/`).
 */

/** Language a repository's diagrams are written in. */
export type ArchLanguage = 'en' | 'es';

export interface ArchTaggedValue {
  key: string;
  value: string;
}

/** Where an element stands in its life. Free to ignore; useful in reports. */
export type ArchLifecycle = 'PROPOSED' | 'ACTIVE' | 'RETIRED';

export interface ArchElement {
  id: string;
  /** Which viewpoint defines this element's type. */
  viewpoint: string;
  /** One of the viewpoint's element types, e.g. `SYSTEM`. */
  type: string;
  name: string;
  /** One line: what it is for. Shown on the diagram. */
  description?: string;
  /** Main technology or platform, e.g. `Kotlin / Android`. */
  technology?: string;
  /** Outside the boundary of what is being designed. Not decomposed. */
  external?: boolean;
  lifecycle?: ArchLifecycle;
  /** Decomposition: a container lives in a system, a component in a container. */
  parentId?: string;
  /** For a copy that runs somewhere: the element it is a copy of. */
  instanceOf?: string;
  /** How many of it run, on a type that may be replicated. Absent means one. */
  replicas?: number;
  /** Ids of use cases, classes or interfaces elsewhere in the model (ADR-0010). */
  traces?: string[];
  taggedValues?: ArchTaggedValue[];
}

export interface ArchRelation {
  id: string;
  viewpoint: string;
  /** One of the viewpoint's relation types, e.g. `USES`. */
  type: string;
  sourceId: string;
  targetId: string;
  /** The verb: what flows or is asked. A relation without one says nothing. */
  label: string;
  technology?: string;
  async?: boolean;
  taggedValues?: ArchTaggedValue[];
}

/** One message of a scenario. Its number is its place in the list. */
export interface ArchStep {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  technology?: string;
}

/** Who says what to whom, in order, to get one thing done. */
export interface ArchScenario {
  id: string;
  viewpoint: string;
  name: string;
  description?: string;
  /** Ids of use cases, classes or interfaces it tells the story of. */
  traces?: string[];
  steps: ArchStep[];
}

export interface ArchitectureModel {
  elements: Record<string, ArchElement>;
  relations: Record<string, ArchRelation>;
  /** Absent until the first scenario. */
  scenarios?: Record<string, ArchScenario>;
}

export function emptyArchitectureModel(): ArchitectureModel {
  return { elements: {}, relations: {} };
}

// ─── Viewpoints (data) ────────────────────────────────────────────────────────

export interface ElementTypeDef {
  /** Types this one may be the child of. `null` allows no parent (a root). */
  parents: ReadonlyArray<string | null>;
  /** May be marked as outside the boundary. */
  canBeExternal: boolean;
  /** A diagram should say what this is built with. */
  technologyExpected?: boolean;
  /** It runs or stores on its own: talking across two of these takes a protocol. */
  runsOnItsOwn?: boolean;
  /**
   * Where it is deployed, as opposed to what the software is made of (absent).
   * A relation does not cross from one to the other.
   */
  plane?: 'deployment';
  /**
   * It is a copy of an element of one of these types. Two copies are not related
   * by hand: they are joined because what they are copies of is.
   */
  instanceOf?: readonly string[];
  /** It may say how many of it run. */
  canReplicate?: boolean;
  /** One with nothing inside says nothing yet. */
  expectsContent?: boolean;
  /** It is made of code: the classes it traces can be shown as a class diagram. */
  showsCode?: boolean;
}

export interface RelationTypeDef {
  /** `*` stands for any element type. */
  pairs: ReadonlyArray<readonly [source: string, target: string]>;
}

/**
 * What one level of the viewpoint shows. A level may be opened on a *scope*
 * (the element being zoomed into); the context level has none.
 */
export interface LevelDef {
  /** Type of the element this level opens, or `null` when there is none. */
  scopeType: string | null;
  /**
   * What the level draws as its own content: the children of the scope with
   * these types, or — with no scope — every top-level element of these types.
   */
  memberTypes: readonly string[];
  /** Elements outside the scope that talk to it, of these types. */
  neighbourTypes: readonly string[];
  /**
   * The scope is drawn as an element among the others — the subject of the
   * diagram — instead of as a boundary around its parts, which are not shown.
   */
  focus?: boolean;
  /** The level draws the participants of one scenario, and its steps as lines. */
  scenario?: boolean;
  /**
   * The level draws everything inside the scope, each element inside the one
   * that holds it, and joins copies as their originals are joined.
   */
  nested?: boolean;
  /** What can be created here, when it is less than what can be shown. */
  creates?: readonly string[];
}

export interface ViewpointRules {
  /** An element and its own ancestor or descendant may not be related. */
  forbidHierarchicalRelations: boolean;
  /** Relations on this viewpoint must carry a label. */
  labelRequired: boolean;
  /** An external element may not have children. */
  externalIsAtomic: boolean;
  /** Every element should say in a line what it is for. */
  descriptionExpected?: boolean;
  /** Verbs that say nothing, in lower case. */
  vagueLabels?: readonly string[];
}

export interface Viewpoint {
  id: string;
  elementTypes: Readonly<Record<string, ElementTypeDef>>;
  relationTypes: Readonly<Record<string, RelationTypeDef>>;
  levels: Readonly<Record<string, LevelDef>>;
  rules: ViewpointRules;
}

// ─── Results ──────────────────────────────────────────────────────────────────

export type ArchErrorCode =
  | 'UNKNOWN_VIEWPOINT'
  | 'UNKNOWN_ELEMENT_TYPE'
  | 'UNKNOWN_RELATION_TYPE'
  | 'DUPLICATE_ID'
  | 'NOT_FOUND'
  | 'PARENT_NOT_FOUND'
  | 'PARENT_TYPE_NOT_ALLOWED'
  | 'PARENT_CYCLE'
  | 'EXTERNAL_NOT_ALLOWED'
  | 'EXTERNAL_HAS_CHILDREN'
  | 'ENDPOINT_NOT_FOUND'
  | 'SELF_RELATION'
  | 'VIEWPOINT_MISMATCH'
  | 'INSTANCE_TARGET_INVALID'
  | 'REPLICAS_INVALID';

export interface ArchError {
  code: ArchErrorCode;
  message: string;
}

export type ArchResult<T = Record<never, never>> =
  | ({ ok: true; model: ArchitectureModel } & T)
  | { ok: false; error: ArchError };

export type ProblemSeverity = 'error' | 'warning';

export type ProblemCode =
  | 'RELATION_NOT_REFINED'
  | 'UNKNOWN_VIEWPOINT'
  | 'UNKNOWN_ELEMENT_TYPE'
  | 'UNKNOWN_RELATION_TYPE'
  | 'PARENT_MISSING'
  | 'PARENT_TYPE_NOT_ALLOWED'
  | 'PARENT_CYCLE'
  | 'EXTERNAL_NOT_ALLOWED'
  | 'EXTERNAL_HAS_CHILDREN'
  | 'RELATION_ENDPOINT_MISSING'
  | 'RELATION_SELF'
  | 'RELATION_PAIR_NOT_ALLOWED'
  | 'RELATION_HIERARCHICAL'
  | 'RELATION_LABEL_MISSING'
  | 'RELATION_DUPLICATE'
  | 'ELEMENT_DESCRIPTION_MISSING'
  | 'ELEMENT_TECHNOLOGY_MISSING'
  | 'RELATION_TECHNOLOGY_MISSING'
  | 'RELATION_LABEL_VAGUE'
  | 'STEP_ID_DUPLICATE'
  | 'STEP_ENDPOINT_MISSING'
  | 'STEP_LABEL_MISSING'
  | 'STEP_WITHOUT_RELATION'
  | 'SCENARIO_LINEAGE'
  | 'INSTANCE_TARGET_MISSING'
  | 'INSTANCE_LINEAGE'
  | 'NODE_EMPTY'
  | 'REPLICAS_INVALID';

export interface ArchProblem {
  code: ProblemCode;
  severity: ProblemSeverity;
  /** The element, relation or scenario the problem is about. */
  subjectId: string;
  /** Which part of the subject, when it has several. */
  stepId?: string;
  /** In English; an interface words its own from the code and the params. */
  message: string;
  params?: Record<string, string>;
}
