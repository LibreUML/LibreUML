import type { StateVertexKind } from '../../core/domain/vfs/ir/stateMachine.types';
import type { DeploymentNodeKind } from '../../core/domain/vfs/ir/structure.types';

export interface NodeSectionItem {
  id: string;
  text: string; 
  icon?: string; 
  isStatic?: boolean;
  isAbstract?: boolean;
  metadata?: Record<string, unknown>; 
}


export interface NodeSection {
  id: string;
  title?: string; 
  items: NodeSectionItem[];
  collapsible?: boolean;
  collapsed?: boolean;
}


export interface NodeStyleConfig {
  containerClass: string;
  headerClass: string;
  badgeColor: string;
  labelFormat: string; 
  showStereotype: boolean;
}


export interface NodeViewModel {
  id: string;
  domainId: string; 
  
  label: string;
  sublabel?: string;
  stereotype?: string; 
  badge?: string; 
  
  sections: NodeSection[];
  
  style: NodeStyleConfig;


  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;

  metadata?: {
    isMain?: boolean;
    package?: string;
    [key: string]: unknown;
  };
}


export interface NoteViewModel {
  id: string;
  domainId: string;
  title?: string;
  content: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  /** Manual box width/height (G-d) — persisted on the ViewNode; auto when undefined. */
  manualWidth?: number;
  manualHeight?: number;
  onSave?: (update: { content?: string; title?: string }) => void;
}

export interface PackageViewModel {
  __brand: 'package';
  id: string;
  name: string;
  collapsed: boolean;
  color?: string;
  borderWidth?: number;
  borderStyle?: 'solid' | 'dashed' | 'dotted';
  childCount: number;
  depth: number;
  onRename?: (name: string) => void;
}

export interface ActorViewModel {
  __brand: 'actor';
  id: string;
  domainId: string;
  name: string;
  isAbstract: boolean;
  actorType?: 'human' | 'system' | 'timer';
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

export interface UseCaseViewModel {
  __brand: 'useCase';
  id: string;
  domainId: string;
  name: string;
  extensionPoints: string[];
  hasSpec: boolean;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenSpec?: () => void;
}

export interface SystemBoundaryViewModel {
  __brand: 'systemBoundary';
  id: string;
  domainId: string;
  name: string;
  width: number;
  height: number;
  onRename?: (name: string) => void;
}

export interface UCModuleViewModel {
  __brand: 'ucModule';
  id: string;
  domainId: string;
  name: string;
  width: number;
  height: number;
  onRename?: (name: string) => void;
}

export interface DomainEntityViewModel {
  __brand: 'domainEntity';
  id: string;
  domainId: string;
  name: string;
  attributes: Array<{ id: string; name: string }>;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}


// ─── ER diagrams (Chen / crow's foot) ─────────────────────────────────────────
// NOTE: no ER view model may carry `content` or `sections` — isNoteViewModel is
// structural and would misclassify it as a note.

export type ErNotationVM = 'CHEN' | 'CROWS_FOOT';

/** One attribute row (crow's foot table); `depth` indents composite sub-attributes. */
export interface ErRowVM {
  id: string;
  label: string;
  dataType?: string;
  isKey: boolean;
  isPartialKey: boolean;
  isMultivalued: boolean;
  isDerived: boolean;
  depth: number;
}

interface ErStyleOverrides {
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
}

export interface ErEntityViewModel extends ErStyleOverrides {
  __brand: 'erEntity';
  id: string;
  domainId: string;
  name: string;
  notation: ErNotationVM;
  isWeak: boolean;
  rows: ErRowVM[];
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

/** One shape for every architecture element (core/architecture); the type picks its look. */
export interface ArchElementViewModel extends ErStyleOverrides {
  __brand: 'archElement';
  id: string;
  domainId: string;
  /** PERSON | SYSTEM | CONTAINER | COMPONENT (C4 viewpoint). */
  elementType: string;
  /** Drawn as a frame around what it holds (a deployment node). */
  frame?: boolean;
  /** The view node it is drawn inside, on a level that nests. */
  holderViewId?: string;
  /** How many of it run; said when more than one. */
  replicas?: number;
  /** Only on a copy: goes to where the original is defined. */
  onOpenDefinition?: () => void;
  /** Present when there is a level inside to go to; draws the mark for it. */
  onEnter?: () => void;
  name: string;
  description?: string;
  technology?: string;
  external: boolean;
  lifecycle?: 'PROPOSED' | 'ACTIVE' | 'RETIRED';
  /** Language of the words on the shape; English when absent. */
  language?: 'en' | 'es';
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

export interface ErRelationshipViewModel extends ErStyleOverrides {
  __brand: 'erRelationship';
  id: string;
  domainId: string;
  name: string;
  notation: ErNotationVM;
  isIdentifying: boolean;
  /** Attributes of the relationship, shown as rows in crow's foot only. */
  rows: ErRowVM[];
  participantCount: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

/** Chen only: crow's foot shows attributes as table rows instead. */
export interface ErAttributeViewModel extends ErStyleOverrides {
  __brand: 'erAttribute';
  id: string;
  domainId: string;
  name: string;
  isKey: boolean;
  isPartialKey: boolean;
  isMultivalued: boolean;
  isDerived: boolean;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

export interface ErSpecializationViewModel extends ErStyleOverrides {
  __brand: 'erSpecialization';
  id: string;
  domainId: string;
  isDisjoint: boolean;
  isTotal: boolean;
  onOpenProps?: () => void;
}

export type LifelineParticipantKindVM = 'CLASS' | 'INTERFACE' | 'ACTOR' | 'OBJECT' | 'ANONYMOUS';

export interface LifelineViewModel {
  __brand: 'lifeline';
  id: string;            
  domainId: string;       
  name: string;          
  participantKind: LifelineParticipantKindVM;
  isExternal?: boolean;
  timelineLength: number;
  /** True when `timelineLength` comes from a manual override (G-c) → cyan timeline. */
  isManualTimeline?: boolean;
  headWidth: number;
  headHeight: number;

  headTopOffset?: number;
  isDestroyed?: boolean;
  /** Display label of the sub-interaction this lifeline decomposes to (C5). */
  decomposedRef?: string;
  /** VFS file id of the sub-interaction; double-click navigates here (C5). */
  decomposedDiagramId?: string;
  onRename?: (name: string) => void;
}

export type MessageKindVM = 'SYNC' | 'ASYNC' | 'REPLY' | 'CREATE' | 'DESTROY';

export interface MessageViewModel {
  __brand: 'message';
  id: string;             
  domainId: string;       
  name: string;
  messageKind: MessageKindVM;
  sequenceNumber: number;
  displayNumber: string;
  length: number;
  isSelfMessage: boolean;
  isFound?: boolean;
  isLost?: boolean;
  /** Message-level guard ([guard]) rendered before the name (C8). */
  guard?: string;
  /** True when the glyph's Y comes from a manual override (B2 — `manualY`). */
  isManualY?: boolean;
  onRename?: (name: string) => void;
}

export interface ActivationViewModel {
  __brand: 'activation';
  id: string;             
  domainId: string;      
  width: number;
  height: number;
  isOpen: boolean;
  nestingDepth: number;
  /** Worked out from the messages: there is no element behind it to select or delete. */
  derived?: boolean;
}

// Mirror of FragmentKind (vfs.types.ts) — the 12 UML 2.5 InteractionOperatorKind.
export type FragmentKindVM =
  | 'ALT' | 'OPT' | 'LOOP' | 'PAR' | 'SEQ' | 'STRICT' | 'BREAK' | 'CRITICAL'
  | 'NEG' | 'ASSERT' | 'IGNORE' | 'CONSIDER';

export interface FragmentOperandVM {
  id: string;
  guard?: string;
  yOffset: number;
}

export interface FragmentViewModel {
  __brand: 'fragment';
  id: string;
  domainId: string;
  fragmentKind: FragmentKindVM;
  width: number;
  height: number;
  operands: FragmentOperandVM[];
  /** Where the guards begin, clear of the first lifeline (default: right after the tab). */
  guardX?: number;
  nestingDepth: number;
  /** True when any manual layout override is active → draw the cyan stroke. */
  isManual?: boolean;
  /** IGNORE/CONSIDER message set, rendered as `{m1, m2}` after the kind label. */
  messageSet?: string[];
}

export interface StateInvariantViewModel {
  __brand: 'stateInvariant';
  id: string;
  domainId: string;
  constraint: string;
  width: number;
  height: number;
  afterSequenceNumber: number;
  totalMessages: number;
  /** True when width/height come from a manual override (G-d) → cyan stroke. */
  isManual?: boolean;
}

export interface InteractionUseViewModel {
  __brand: 'interactionUse';
  id: string;            
  domainId: string;    
  label: string;
  width: number;
  height: number;
  afterSequenceNumber: number;
  totalMessages: number;
  /** True when width/height come from a manual override (G-d) → cyan stroke. */
  isManual?: boolean;
}

export interface GateViewModel {
  __brand: 'gate';
  id: string;           
  domainId: string;       
  name: string;
  side: 'LEFT' | 'RIGHT';
  size: number;
  afterSequenceNumber: number;
  totalMessages: number;
}


export interface GeneralOrderingViewModel {
  __brand: 'generalOrdering';
  id: string;
  domainId: string;
  /** Tail point (before occurrence) relative to the node's top-left. */
  from: { x: number; y: number };
  /** Head point (after occurrence) relative to the node's top-left. */
  to: { x: number; y: number };
  /** Bounding-box size (max of |dx|, |dy| plus padding) for hit/size. */
  width: number;
  height: number;
}

export interface TimeConstraintViewModel {
  __brand: 'timeConstraint';
  id: string;
  domainId: string;
  constraintKind: 'DURATION' | 'TIME';
  /** Rendered text (already wrapped in braces by the shape). */
  expression: string;
  /** Primary anchor point relative to the node's top-left. */
  from: { x: number; y: number };
  /** Second anchor (DURATION only) relative to the node's top-left. */
  to?: { x: number; y: number };
  width: number;
  height: number;
}

export interface CoregionViewModel {
  __brand: 'coregion';
  id: string;
  domainId: string;
  /** Bracket width (lifeline-centred). */
  width: number;
  /** Vertical span between the top and bottom brackets. */
  height: number;
}

export interface ContinuationViewModel {
  __brand: 'continuation';
  id: string;
  domainId: string;
  label: string;
  width: number;
  height: number;
  afterSequenceNumber: number;
  totalMessages: number;
}

/**
 * An action: the rounded box that does something (A1). Covers both plain
 * actions and call-operation actions, which differ only by carrying a trace.
 */
export interface ActivityActionViewModel {
  __brand: 'activityAction';
  id: string;
  domainId: string;
  label: string;
  /** Manual box size, persisted on the ViewNode; auto when undefined. */
  manualWidth?: number;
  manualHeight?: number;
  /** Set when this is a CALL_OPERATION traced to an operation (ADR-0010). */
  callsOperationName?: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

export type ActivityControlKindVM = 'INITIAL' | 'ACTIVITY_FINAL' | 'FLOW_FINAL';

/**
 * Initial / final / flow-final markers (A1). They carry no label — the glyph
 * is the meaning — and are a fixed size, so there is nothing to resize.
 */
export interface ActivityControlNodeViewModel {
  __brand: 'activityControlNode';
  id: string;
  domainId: string;
  controlKind: ActivityControlKindVM;
  colorOverride?: string;
  onOpenProps?: () => void;
}

/** A state: its name and, below, what it does on the way in, while there and on the way out. */
export interface StateViewModel {
  __brand: 'state';
  id: string;
  domainId: string;
  label: string;
  /** Already worded, e.g. 'entry / lock()'. */
  behaviours: string[];
  /** As drawn: the size the user gave it, or what it needs when that is more. */
  manualWidth?: number;
  manualHeight?: number;
  minWidth?: number;
  minHeight?: number;
  /** It has states drawn inside. */
  composite?: boolean;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename: (name: string) => void;
  onOpenProps: () => void;
}

/** A node of a deployment diagram (UML 2.5 §19.4); it may hold other nodes and artifacts. */
export interface DeploymentNodeViewModel {
  __brand: 'deploymentNode';
  id: string;
  domainId: string;
  label: string;
  nodeType: DeploymentNodeKind;
  /** As drawn: the size the user gave it, or what it needs when that is more. */
  manualWidth?: number;
  manualHeight?: number;
  minWidth?: number;
  minHeight?: number;
  /** It has something drawn inside. */
  composite?: boolean;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename: (name: string) => void;
  onOpenProps: () => void;
}

/** A file or other piece of software that gets deployed (UML 2.5 §19.3). */
export interface ArtifactViewModel {
  __brand: 'artifact';
  id: string;
  domainId: string;
  label: string;
  fileName?: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename: (name: string) => void;
  onOpenProps: () => void;
}

/** A replaceable part of the software, which artifacts manifest (UML 2.5 §11.6). */
export interface ComponentViewModel {
  __brand: 'component';
  id: string;
  domainId: string;
  label: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  /** As drawn, on a component diagram: it may hold other components. */
  manualWidth?: number;
  manualHeight?: number;
  minWidth?: number;
  minHeight?: number;
  composite?: boolean;
  onRename: (name: string) => void;
  onOpenProps: () => void;
}

/** Any vertex of a state machine that is not a state (UML 2.5 §14.2). */
export interface PseudostateViewModel {
  __brand: 'pseudostate';
  id: string;
  domainId: string;
  vertexType: Exclude<StateVertexKind, 'STATE'>;
  colorOverride?: string;
  onOpenProps?: () => void;
}

/** Decision/merge share one glyph (a rhombus); only the fan direction differs. */
export type ActivityDecisionKindVM = 'DECISION' | 'MERGE';

/**
 * Decision / merge (A2): the rhombus that branches or rejoins control flow.
 * One view model covers both — UML draws them identically, and telling a
 * decision (should fan out) from a merge (should fan in) is the validator's
 * job, not the shape's. No label: the branch condition lives on the outgoing
 * edges as `guard`, not on the node.
 */
export interface ActivityDecisionViewModel {
  __brand: 'activityDecision';
  id: string;
  domainId: string;
  decisionKind: ActivityDecisionKindVM;
  colorOverride?: string;
  onOpenProps?: () => void;
}

/** Fork/join share one glyph (a bar); only the fan direction differs. */
export type ActivityForkJoinKindVM = 'FORK' | 'JOIN';

/**
 * Fork / join (A2): the synchronization bar that splits or rejoins concurrent
 * flows. One view model covers both, oriented by `barOrientation` (persisted
 * on the IR node, defaults to HORIZONTAL). No label, same reasoning as decision/merge.
 */
export interface ActivityForkJoinViewModel {
  __brand: 'activityForkJoin';
  id: string;
  domainId: string;
  forkJoinKind: ActivityForkJoinKindVM;
  barOrientation: 'HORIZONTAL' | 'VERTICAL';
  colorOverride?: string;
  onOpenProps?: () => void;
}

/**
 * Object node (A6/v1.1): the rectangle a value flows through between actions.
 * Square corners distinguish it from the rounded `ActivityActionViewModel`
 * box. `classifierName` is the resolved half of the classifier trace
 * (`IRActivityNode.classifierId`, ADR-0010) — same pattern as
 * `callsOperationName` on the action.
 */
export interface ActivityObjectNodeViewModel {
  __brand: 'activityObjectNode';
  id: string;
  domainId: string;
  label: string;
  manualWidth?: number;
  manualHeight?: number;
  classifierName?: string;
  /**
   * Set only for an activity parameter node (v1.1) — it shares this brand and
   * shape with the plain object node (same rectangle, same classifier trace),
   * differing by an «in»/«out»/«inout» tag. Absent = ordinary object node.
   */
  parameterDirection?: 'IN' | 'OUT' | 'INOUT';
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

/**
 * Input or output pin (A6.2/v1.1), or an expansion node (v1.1) — the two
 * share the same shape/interaction (a small square, floating near an owner,
 * an arrow glyph for direction, a caption below), so an expansion region's
 * boundary node reuses this brand rather than growing a parallel one. The
 * two pairs never mix ownership: a pin's owner is an action, an expansion
 * node's owner is a region (see `ownerRegionId` on the IR).
 */
export type ActivityPinKindVM =
  | 'INPUT_PIN' | 'OUTPUT_PIN' | 'INPUT_EXPANSION_NODE' | 'OUTPUT_EXPANSION_NODE';

/**
 * Input/output pin (A6.2): a small square on an action's boundary in real
 * UML, drawn here as a free-standing node near its owner — same engineering
 * effort as the object node, which also free-floats rather than snapping to
 * a border. `parameterLabel` is the resolved half of this node's ADR-0010
 * trace: a pin's parameter (`IRActivityNode.parameterName`), or — when
 * `pinKind` is one of the expansion-node kinds — an expansion node's
 * classifier (`IRActivityNode.classifierId`, same field/modal the object
 * node uses).
 */
export interface ActivityPinViewModel {
  __brand: 'activityPin';
  id: string;
  domainId: string;
  pinKind: ActivityPinKindVM;
  label: string;
  parameterLabel?: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

/**
 * Swimlane (A3): a band, not a free container (spec §4). `index` is the only
 * source of truth for order — its own `x` is derived from the whole row's
 * widths (`partitionLayout.ts`), never dragged. `width` is the one thing the
 * user resizes by hand; `representsId` (A4) traces the lane to its
 * responsible class/actor and stays optional until then.
 */
export interface ActivityPartitionViewModel {
  __brand: 'activityPartition';
  id: string;
  domainId: string;
  name: string;
  index: number;
  width: number;
  representsId?: string;
  /** Resolved name of the class/actor this lane represents (ADR-0010), if any. */
  representsName?: string;
  /** Jumps to the diagram where the represented class/actor lives, when one is open. */
  onNavigateToRepresents?: () => void;
  colorOverride?: string;
  /** Whether a left/right neighbour exists — drives the reorder buttons. */
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onRename?: (name: string) => void;
  onMoveLeft?: () => void;
  onMoveRight?: () => void;
  onDelete?: () => void;
  onOpenProps?: () => void;
}

/** Loop, conditional, sequence, interruptible region, or expansion region (structured nodes, v1.1). */
export type ActivityStructuredKindVM =
  | 'LOOP_NODE' | 'CONDITIONAL_NODE' | 'SEQUENCE_NODE' | 'INTERRUPTIBLE_REGION'
  | 'EXPANSION_REGION';

/** EXPANSION_REGION only (v1.1). Mirrors `ActivityExpansionMode` on the IR. */
export type ActivityExpansionModeVM = 'PARALLEL' | 'ITERATIVE' | 'STREAM';

/**
 * A structured activity node (v1.1): a free-floating, resizable container —
 * unlike the partition above, it is not a row in a fixed axis, so its
 * geometry follows the package/system-boundary pattern instead (`width`/
 * `height` set by the user, contained nodes carry `parentPackageId`).
 * `testExpression` is the free-text stand-in for the real UML sub-regions
 * (setup/test/body for a loop, per-clause test+body for a conditional) —
 * unused for SEQUENCE_NODE/INTERRUPTIBLE_REGION/EXPANSION_REGION, none of
 * which has anything to test. `mode` is EXPANSION_REGION's own subtitle
 * (parallel/iterative/stream) — the two subtitle fields are mutually
 * exclusive by kind, same as `barOrientation` only ever applying to FORK/JOIN.
 */
export interface ActivityStructuredViewModel {
  __brand: 'activityStructured';
  id: string;
  domainId: string;
  structuredKind: ActivityStructuredKindVM;
  name: string;
  width: number;
  height: number;
  testExpression?: string;
  mode?: ActivityExpansionModeVM;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename?: (name: string) => void;
  onOpenProps?: () => void;
}

export type AnyNodeViewModel =
  | NodeViewModel
  | NoteViewModel
  | PackageViewModel
  | ActorViewModel
  | UseCaseViewModel
  | SystemBoundaryViewModel
  | UCModuleViewModel
  | DomainEntityViewModel
  | LifelineViewModel
  | MessageViewModel
  | ActivationViewModel
  | FragmentViewModel
  | StateInvariantViewModel
  | InteractionUseViewModel
  | GateViewModel
  | GeneralOrderingViewModel
  | TimeConstraintViewModel
  | CoregionViewModel
  | ContinuationViewModel
  | ActivityActionViewModel
  | ActivityControlNodeViewModel
  | ActivityDecisionViewModel
  | ActivityForkJoinViewModel
  | ActivityPartitionViewModel
  | ActivityObjectNodeViewModel
  | ActivityPinViewModel
  | ActivityStructuredViewModel
  | ErEntityViewModel
  | ErRelationshipViewModel
  | ErAttributeViewModel
  | ErSpecializationViewModel
  | ArchElementViewModel
  | StateViewModel
  | PseudostateViewModel
  | DeploymentNodeViewModel
  | ArtifactViewModel
  | InterfaceBallViewModel
  | ObjectInstanceViewModel
  | ComponentViewModel;


export function isNodeViewModel(vm: AnyNodeViewModel): vm is NodeViewModel {
  return 'sections' in vm;
}

export function isNoteViewModel(vm: AnyNodeViewModel): vm is NoteViewModel {
  return 'content' in vm && !('sections' in vm);
}

export function isPackageViewModel(vm: AnyNodeViewModel): vm is PackageViewModel {
  return '__brand' in vm && vm.__brand === 'package';
}

export function isActorViewModel(vm: AnyNodeViewModel): vm is ActorViewModel {
  return '__brand' in vm && vm.__brand === 'actor';
}

export function isUseCaseViewModel(vm: AnyNodeViewModel): vm is UseCaseViewModel {
  return '__brand' in vm && vm.__brand === 'useCase';
}

export function isSystemBoundaryViewModel(vm: AnyNodeViewModel): vm is SystemBoundaryViewModel {
  return '__brand' in vm && vm.__brand === 'systemBoundary';
}

export function isUCModuleViewModel(vm: AnyNodeViewModel): vm is UCModuleViewModel {
  return '__brand' in vm && vm.__brand === 'ucModule';
}

export function isDomainEntityViewModel(vm: AnyNodeViewModel): vm is DomainEntityViewModel {
  return '__brand' in vm && vm.__brand === 'domainEntity';
}

export function isLifelineViewModel(vm: AnyNodeViewModel): vm is LifelineViewModel {
  return '__brand' in vm && vm.__brand === 'lifeline';
}

export function isMessageViewModel(vm: AnyNodeViewModel): vm is MessageViewModel {
  return '__brand' in vm && vm.__brand === 'message';
}

export function isActivationViewModel(vm: AnyNodeViewModel): vm is ActivationViewModel {
  return '__brand' in vm && vm.__brand === 'activation';
}

export function isFragmentViewModel(vm: AnyNodeViewModel): vm is FragmentViewModel {
  return '__brand' in vm && vm.__brand === 'fragment';
}

export function isStateInvariantViewModel(vm: AnyNodeViewModel): vm is StateInvariantViewModel {
  return '__brand' in vm && vm.__brand === 'stateInvariant';
}

export function isInteractionUseViewModel(vm: AnyNodeViewModel): vm is InteractionUseViewModel {
  return '__brand' in vm && vm.__brand === 'interactionUse';
}

export function isGateViewModel(vm: AnyNodeViewModel): vm is GateViewModel {
  return '__brand' in vm && vm.__brand === 'gate';
}

export function isGeneralOrderingViewModel(vm: AnyNodeViewModel): vm is GeneralOrderingViewModel {
  return '__brand' in vm && vm.__brand === 'generalOrdering';
}

export function isTimeConstraintViewModel(vm: AnyNodeViewModel): vm is TimeConstraintViewModel {
  return '__brand' in vm && vm.__brand === 'timeConstraint';
}

export function isCoregionViewModel(vm: AnyNodeViewModel): vm is CoregionViewModel {
  return '__brand' in vm && vm.__brand === 'coregion';
}

export function isActivityActionViewModel(vm: AnyNodeViewModel): vm is ActivityActionViewModel {
  return '__brand' in vm && vm.__brand === 'activityAction';
}

export function isStateViewModel(vm: AnyNodeViewModel): vm is StateViewModel {
  return '__brand' in vm && vm.__brand === 'state';
}

export function isPseudostateViewModel(vm: AnyNodeViewModel): vm is PseudostateViewModel {
  return '__brand' in vm && vm.__brand === 'pseudostate';
}

export function isDeploymentNodeViewModel(vm: AnyNodeViewModel): vm is DeploymentNodeViewModel {
  return '__brand' in vm && vm.__brand === 'deploymentNode';
}

export function isComponentViewModel(vm: AnyNodeViewModel): vm is ComponentViewModel {
  return '__brand' in vm && vm.__brand === 'component';
}

/** An interface drawn as a ball, on a component diagram (UML 2.5 §10.4). */
export interface InterfaceBallViewModel {
  __brand: 'interfaceBall';
  id: string;
  domainId: string;
  label: string;
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename: (name: string) => void;
}

export function isInterfaceBallViewModel(vm: AnyNodeViewModel): vm is InterfaceBallViewModel {
  return '__brand' in vm && vm.__brand === 'interfaceBall';
}

/** An instance on an object diagram (UML 2.5 §9.8). */
export interface ObjectInstanceViewModel {
  __brand: 'objectInstance';
  id: string;
  domainId: string;
  label: string;
  classifierName?: string;
  slots: { name: string; value: string }[];
  colorOverride?: string;
  borderWidthOverride?: number;
  borderStyleOverride?: 'solid' | 'dashed' | 'dotted';
  fontFamilyOverride?: string;
  fontSizeOverride?: number;
  onRename: (name: string) => void;
  onOpenProps: () => void;
}

export function isObjectInstanceViewModel(vm: AnyNodeViewModel): vm is ObjectInstanceViewModel {
  return '__brand' in vm && vm.__brand === 'objectInstance';
}

/** A node, an artifact or a component of a deployment diagram. */
export function isDeploymentViewModel(
  vm: AnyNodeViewModel,
): vm is DeploymentNodeViewModel | ArtifactViewModel | ComponentViewModel {
  return isDeploymentNodeViewModel(vm) || isArtifactViewModel(vm) || isComponentViewModel(vm);
}

export function isArtifactViewModel(vm: AnyNodeViewModel): vm is ArtifactViewModel {
  return '__brand' in vm && vm.__brand === 'artifact';
}

/** A box drawn with others inside it: it sits behind the lines between them. */
export function isBoxHolder(vm: AnyNodeViewModel): boolean {
  return (isStateViewModel(vm) || isDeploymentNodeViewModel(vm) || isComponentViewModel(vm)) && !!vm.composite;
}

export function isActivityControlNodeViewModel(
  vm: AnyNodeViewModel,
): vm is ActivityControlNodeViewModel {
  return '__brand' in vm && vm.__brand === 'activityControlNode';
}

export function isActivityDecisionViewModel(
  vm: AnyNodeViewModel,
): vm is ActivityDecisionViewModel {
  return '__brand' in vm && vm.__brand === 'activityDecision';
}

export function isActivityForkJoinViewModel(
  vm: AnyNodeViewModel,
): vm is ActivityForkJoinViewModel {
  return '__brand' in vm && vm.__brand === 'activityForkJoin';
}

export function isContinuationViewModel(vm: AnyNodeViewModel): vm is ContinuationViewModel {
  return '__brand' in vm && vm.__brand === 'continuation';
}

export function isActivityObjectNodeViewModel(
  vm: AnyNodeViewModel,
): vm is ActivityObjectNodeViewModel {
  return '__brand' in vm && vm.__brand === 'activityObjectNode';
}

export function isActivityPartitionViewModel(
  vm: AnyNodeViewModel,
): vm is ActivityPartitionViewModel {
  return '__brand' in vm && vm.__brand === 'activityPartition';
}

export function isActivityPinViewModel(vm: AnyNodeViewModel): vm is ActivityPinViewModel {
  return '__brand' in vm && vm.__brand === 'activityPin';
}

export function isActivityStructuredViewModel(vm: AnyNodeViewModel): vm is ActivityStructuredViewModel {
  return '__brand' in vm && vm.__brand === 'activityStructured';
}

export function isArchElementViewModel(vm: AnyNodeViewModel): vm is ArchElementViewModel {
  return '__brand' in vm && vm.__brand === 'archElement';
}

export function isErEntityViewModel(vm: AnyNodeViewModel): vm is ErEntityViewModel {
  return '__brand' in vm && vm.__brand === 'erEntity';
}

export function isErRelationshipViewModel(vm: AnyNodeViewModel): vm is ErRelationshipViewModel {
  return '__brand' in vm && vm.__brand === 'erRelationship';
}

export function isErAttributeViewModel(vm: AnyNodeViewModel): vm is ErAttributeViewModel {
  return '__brand' in vm && vm.__brand === 'erAttribute';
}

export function isErSpecializationViewModel(vm: AnyNodeViewModel): vm is ErSpecializationViewModel {
  return '__brand' in vm && vm.__brand === 'erSpecialization';
}
