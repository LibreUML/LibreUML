/**
 * Files, views and projects, and the semantic model that ties the element
 * types together. The element types live in ./ir, one file per domain, and
 * are re-exported here.
 */
import type { ArchElement, ArchLanguage, ArchRelation, ArchScenario } from '../../architecture/types';
import type { Decision } from '../../decisions/types';
import type { ErNotation, IRErAttribute, IRErEntity, IRErRelationship, IRErSpecialization } from './ir/er.types';
import type { IRStateMachine, IRStateVertex } from './ir/stateMachine.types';
import type { IRActivation, IRContinuation, IRCoregion, IRGate, IRGeneralOrdering, IRInteractionFragment, IRInteractionUse, IRLifeline, IRMessage, IRStateInvariant, IRTimeConstraint } from './ir/sequence.types';
import type { IRActivity, IRActivityNode, IRActivityPartition } from './ir/activity.types';
import type { IRActor, IRSystemBoundary, IRUCModule, IRUseCase } from './ir/useCase.types';
import type { IRArtifact, IRComponent, IRNode, IRObjectInstance } from './ir/structure.types';
export type { DeploymentNodeKind, IRArtifact, IRComponent, IRNode } from './ir/structure.types';
import type { IRAttribute, IRClass, IRDataType, IRDomainAttribute, IRDomainEntity, IREnum, IRInterface, IROperation, IRPackage } from './ir/classifier.types';
import type { IRRelation } from './ir/relation.types';

export * from './ir/base.types';
export * from './ir/classifier.types';
export * from './ir/useCase.types';
export * from './ir/activity.types';
export * from './ir/structure.types';
export * from './ir/sequence.types';
export * from './ir/er.types';
export * from './ir/stateMachine.types';
export * from './ir/relation.types';

export type VFSNodeType = 'FOLDER' | 'FILE';

export type FileExtension = '.luml' | '.xmi' | '.md' | '.model' | '.json';

export type DiagramType =
  | 'CLASS_DIAGRAM'
  | 'USE_CASE_DIAGRAM'
  | 'DOMAIN_MODEL_DIAGRAM'
  | 'SEQUENCE_DIAGRAM'
  | 'ACTIVITY_DIAGRAM'
  | 'STATE_MACHINE_DIAGRAM'
  | 'COMPONENT_DIAGRAM'
  | 'DEPLOYMENT_DIAGRAM'
  | 'PACKAGE_DIAGRAM'
  | 'OBJECT_DIAGRAM'
  | 'ER_DIAGRAM'
  | 'ARCHITECTURE_DIAGRAM'
  | 'UNSPECIFIED';

export interface VFSBaseNode {
  id: string;
  name: string;
  type: VFSNodeType;
  parentId: string | null;
  description?: string;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface VFSFolder extends VFSBaseNode {
  type: 'FOLDER';
}

export interface VFSFile extends VFSBaseNode {
  type: 'FILE';
  diagramType: DiagramType;
  extension: FileExtension;
  isExternal: boolean;
  isReadOnly?: boolean;
  /** When true this diagram is isolated from the global shared model workspace. */
  standalone?: boolean;
  content: unknown | null;
  /**
   * Per-file isolated SemanticModel for standalone diagrams.
   * Populated only when standalone === true. All element creation/mutation
   * in a standalone canvas writes here — never to the global useModelStore.
   */
  localModel?: SemanticModel | null;
}

export interface ViewNode {
  id: string;
  elementId: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  zIndex?: number;
  color?: string;
  /** Per-node border width override. Undefined = shape default. */
  borderWidth?: number;
  /** Per-node border line style override. Undefined = solid. */
  borderStyle?: NodeBorderStyle;
  /** Per-node font family override for sans text. Undefined = shape default. */
  fontFamily?: string;
  /** Per-node base font size (px) for the node's title; other text scales with it. */
  fontSize?: number;
  /** Persisted text content for Note nodes (no IR backing element). */
  content?: string;
  /** Persisted title for Note nodes. */
  noteTitle?: string;
  parentPackageId?: string | null;
  collapsed?: boolean;
  /** Package name for package container nodes. */
  packageName?: string;
}

/**
 * How an edge's line body is routed between its two anchors.
 *   'straight'    Direct line; bends only where the user adds waypoints (default).
 *   'orthogonal'  L-shaped 90° path with obstacle avoidance.
 *   'curved'      Smooth cubic Bezier.
 * Undefined is treated as 'straight' so edges are free-form (StarUML-style) by default.
 */
export type EdgeRoutingMode = 'straight' | 'orthogonal' | 'curved';

/** Per-node border line style. */
export type NodeBorderStyle = 'solid' | 'dashed' | 'dotted';

/**
 * A point on a node's border, relative to its box. `pinned` marks one placed by
 * hand: the others were only where the line happened to be drawn.
 */
export interface EdgeAnchor {
  nx: number;
  ny: number;
  pinned?: boolean;
}

export interface ViewEdge {
  id: string;
  relationId: string;
  waypoints: Array<{ x: number; y: number }>;
  sourceHandle?: string;
  targetHandle?: string;
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  anchorLocked?: boolean;
  /**
   * P4 — free continuous anchor: position of the endpoint on the node's border,
   * relative to its bounding box (nx, ny ∈ [0,1]). Resolved per-endpoint and
   * takes priority over locked handles / floating. Undefined → fall back to the
   * existing chain (handle → floating → closest-pair). The 8 handles act as a
   * magnet when capturing, but the stored value is continuous.
   */
  sourceAnchor?: EdgeAnchor;
  targetAnchor?: EdgeAnchor;
  /** Line routing style. Undefined = 'straight'. */
  routingMode?: EdgeRoutingMode;
  /** Per-edge color override. Undefined = kind/base color. */
  color?: string;
  /** Per-edge line width override. Undefined = default (2px). */
  lineWidth?: number;
  /** Per-edge line style override. Undefined = kind default. */
  lineStyle?: NodeBorderStyle;
  /** Per-edge label font family override. Undefined = default. */
  fontFamily?: string;
  /** Per-edge label font size override (px). Undefined = default (11px). */
  fontSize?: number;
}

export interface DiagramView {
  diagramId: string;
  nodes: ViewNode[];
  edges: ViewEdge[];
  /** ER_DIAGRAM only. Absent = DEFAULT_ER_NOTATION. */
  erNotation?: ErNotation;
  /** ER_DIAGRAM + Chen only. Absent = 'MINMAX'. */
  erChenCardinalityStyle?: 'MINMAX' | 'MINMAX_ACROSS' | 'RATIO';
  /** ARCHITECTURE_DIAGRAM only: which viewpoint, level and scope this diagram shows. */
  archViewpoint?: string;
  archLevel?: string;
  /** The element being opened (a system for the container level). Absent at the context level. */
  archScopeId?: string;
  /**
   * ARCHITECTURE_DIAGRAM only: elements taken off this diagram, by element id,
   * each with the node it had so it comes back where and how it was.
   */
  archHidden?: Record<string, ViewNode>;
  /**
   * ARCHITECTURE_DIAGRAM only: the elements a partial view was made for, by id.
   * Absent on the view that shows the whole level.
   */
  archOnly?: string[];
  /** The scenario a dynamic view tells. */
  archScenarioId?: string;
  /** CLASS_DIAGRAM only: the architecture component whose code this shows. */
  archCodeOf?: string;
  /** The name the app gave the file. While it keeps it, the name follows the element. */
  archAutoName?: string;
}

export interface DiagramDescriptor {
  id: string;
  name: string;
  diagramType: DiagramType;
  modelId: string;
  elementIds: string[];
  relationIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type ProjectKind = 'SOFTWARE_ARCHITECTURE' | 'FREE';

export interface LibreUMLProject {
  id: string;
  projectName: string;
  description?: string;
  author?: string;
  version: string;
  projectKind?: ProjectKind;
  targetLanguage?: string;
  basePackage?: string;
  domainModelId: string;
  modelIds?: string[];
  semanticModel?: SemanticModel;
  nodes: Record<string, VFSFolder | VFSFile>;
  createdAt: number;
  updatedAt: number;
}

export interface SemanticModel {
  id: string;
  name: string;
  /** Business version of the model's content. Not the storage format. */
  version: string;
  /**
   * Storage format version, driving the migration pipeline (ADR-0012).
   * Absent means "before migrations existed" and is treated as 0.
   */
  schemaVersion?: number;
  packages: Record<string, IRPackage>;
  classes: Record<string, IRClass>;
  interfaces: Record<string, IRInterface>;
  enums: Record<string, IREnum>;
  dataTypes: Record<string, IRDataType>;
  attributes: Record<string, IRAttribute>;
  operations: Record<string, IROperation>;
  actors: Record<string, IRActor>;
  useCases: Record<string, IRUseCase>;
  systemBoundaries?: Record<string, IRSystemBoundary>;
  ucModules?: Record<string, IRUCModule>;
  domainEntities?: Record<string, IRDomainEntity>;
  domainAttributes?: Record<string, IRDomainAttribute>;
  activities?: Record<string, IRActivity>;
  activityNodes: Record<string, IRActivityNode>;
  activityPartitions?: Record<string, IRActivityPartition>;
  objectInstances: Record<string, IRObjectInstance>;
  components: Record<string, IRComponent>;
  nodes: Record<string, IRNode>;
  artifacts: Record<string, IRArtifact>;
  lifelines?: Record<string, IRLifeline>;
  messages?: Record<string, IRMessage>;
  activations?: Record<string, IRActivation>;
  interactionFragments?: Record<string, IRInteractionFragment>;
  stateInvariants?: Record<string, IRStateInvariant>;
  interactionUses?: Record<string, IRInteractionUse>;
  gates?: Record<string, IRGate>;
  generalOrderings?: Record<string, IRGeneralOrdering>;
  timeConstraints?: Record<string, IRTimeConstraint>;
  coregions?: Record<string, IRCoregion>;
  continuations?: Record<string, IRContinuation>;
  stateMachines?: Record<string, IRStateMachine>;
  stateVertices?: Record<string, IRStateVertex>;
  erEntities?: Record<string, IRErEntity>;
  erAttributes?: Record<string, IRErAttribute>;
  erRelationships?: Record<string, IRErRelationship>;
  erSpecializations?: Record<string, IRErSpecialization>;
  /** Architecture repository (core/architecture). Absent until the first element is added. */
  archElements?: Record<string, ArchElement>;
  archRelations?: Record<string, ArchRelation>;
  /** Dynamic scenarios of the architecture. Absent until the first one. */
  archScenarios?: Record<string, ArchScenario>;
  /** Language the architecture diagrams are written in; see `notationLanguageOf`. */
  archLanguage?: ArchLanguage;
  /**
   * Decision register (core/decisions, ADR-0023). Project level only: a
   * standalone file has none. The counter is kept so a number is never reused.
   */
  decisions?: Record<string, Decision>;
  decisionCounter?: number;
  relations: Record<string, IRRelation>;
  createdAt: number;
  updatedAt: number;
  /** Packages of older files that were only names; `syncPackages` turns them into elements. */
  packageNames?: string[];
}

// ─── Semantic resolution types ────────────────────────────────────────────────

/**
 * Discriminant for any resolvable element in the SemanticModel.
 * Used by resolveSemanticElement and diagram-registry semanticLookup entries.
 */
export type SemanticKind =
  | 'CLASS'
  | 'ABSTRACT_CLASS'
  | 'INTERFACE'
  | 'ENUM'
  | 'PACKAGE'
  | 'NOTE'
  | 'ACTOR'
  | 'USECASE'
  | 'SYSTEM_BOUNDARY'
  | 'UC_MODULE'
  | 'DOMAIN_ENTITY'
  | 'LIFELINE'
  | 'ACTIVITY_NODE'
  | 'ACTIVITY_PARTITION'
  | 'STATE_VERTEX'
  | 'NODE'
  | 'ARTIFACT'
  | 'COMPONENT'
  | 'OBJECT_INSTANCE'
  | 'ER_ENTITY'
  | 'ER_ATTRIBUTE'
  | 'ER_RELATIONSHIP'
  | 'ER_SPECIALIZATION'
  | 'ARCH_ELEMENT'
  | 'UNKNOWN';

/**
 * Result of resolving a ViewNode's elementId against the SemanticModel.
 * `element` is null for NOTEs and UNKNOWN ids.
 */
export interface ResolvedElement {
  element:
    | IRClass
    | IRInterface
    | IREnum
    | IRPackage
    | IRActor
    | IRUseCase
    | IRSystemBoundary
    | IRUCModule
    | IRDomainEntity
    | IRLifeline
    | IRActivityNode
    | IRActivityPartition
    | IRStateVertex
    | IRNode
    | IRArtifact
    | IRComponent
    | IRObjectInstance
    | IRErEntity
    | IRErAttribute
    | IRErRelationship
    | IRErSpecialization
    | ArchElement
    | null;
  kind: SemanticKind;
}
