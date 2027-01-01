/**
 * useConnectionDraw — connection creation by dragging from node anchor points.
 *
 * Interaction flow:
 *   1. User hovers near a node → 8 anchor dots become visible for that node.
 *   2. User mousedowns near an anchor → enters "connecting" mode.
 *      - nearAnchorRef.current is set to true during hover, allowing KonvaCanvas
 *        to wrap onDragStart and call e.target.stopDrag() — preventing node drag.
 *   3. User drags → a dashed temp line follows the cursor from the source anchor.
 *   4. User hovers near another node's anchor → snap indicator shown.
 *   5. User mouseups:
 *      - Near a target anchor → validate via connectionValidator, call onConnect if valid.
 *      - On empty space or invalid → discard (toast shown for invalid stereotypes).
 *
 * Anchor system:
 *   Source starts at one of 8 marks (4 cardinals + 4 corners). The TARGET anchors
 *   to the continuous border point under the drop (P4 «free border default»), with
 *   the 8 marks acting only as a magnet (ANCHOR_MAGNET) that snaps near-cardinals.
 *   ANCHOR_DETECT_R  = 16 px — activates nearAnchorRef (source start) within this radius.
 *   NODE_HOVER_PAD   = 20 px — shows anchor dots when cursor is within this padding of node bounds.
 *
 * Drag suppression:
 *   nearAnchorRef is exposed to KonvaCanvas. KonvaCanvas wraps each shape's onDragStart:
 *     if (nearAnchorRef.current) { e.target.stopDrag(); return; }
 *   This prevents native Konva drag from starting when a connection draw begins.
 *
 * Window mouseup fallback:
 *   A window-level mouseup listener clears connection state if the user releases
 *   the mouse outside the canvas (e.g., drags off-screen). Same pattern as
 *   useDragHandler's window mouseup guard (MAG-01.5 fix).
 *
 * Validation:
 *   Calls connectionValidator.ts before invoking onConnect. If invalid (e.g., class
 *   inheriting from interface), shows a toast and discards without creating the edge.
 *   onConnect (useCanvasEventHandlers) also runs its own checks (self-loop, bidir agg).
 */

import i18n from 'i18next';
import { useState, useRef, useCallback, useEffect, useMemo, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { NodeBounds } from '../edges/geometry';
import { ratioFromPoint, anchorFromRatio } from '../edges/geometry';
import type { AnyNodeViewModel } from '../../adapters/view-models/node.view-model';
import {
  isNoteViewModel,
  isPackageViewModel,
  isActorViewModel,
  isUseCaseViewModel,
  isSystemBoundaryViewModel,
  isDomainEntityViewModel,
  isLifelineViewModel,
  isActivityActionViewModel,
  isActivityControlNodeViewModel,
  isActivityDecisionViewModel,
  isActivityForkJoinViewModel,
  isActivityObjectNodeViewModel,
  isActivityPinViewModel,
  isActivityStructuredViewModel,
  isErEntityViewModel,
  isStateViewModel,
  isDeploymentNodeViewModel,
  isComponentViewModel,
  isDeploymentViewModel,
  isInterfaceBallViewModel,
  isObjectInstanceViewModel,
  isBoxHolder,
  isPseudostateViewModel,
  isArchElementViewModel,
  isErRelationshipViewModel,
  isErAttributeViewModel,
  isErSpecializationViewModel,
  type NodeViewModel,
} from '../../adapters/view-models/node.view-model';
import { validateConnection } from '../../util/connectionValidator';
import type { stereotype, UmlRelationType } from '../../features/diagram/types/diagram.types';
import type { RelationKind, SemanticModel, StateVertexKind } from '../../core/domain/vfs/vfs.types';
import { canTransition } from '../../store/stateMachineModelOps';
import { deploymentRelationKind } from '../../store/deploymentModelOps';
import { useToastStore } from '../../store/toast.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { TOOL_TO_RELATION_KIND } from './relationKinds';

/** Cursor must be within this radius (world px) of an anchor to activate connection mode. */
const ANCHOR_DETECT_R = 16;
/** A box that holds others is moved by its name, close under its top mark: its marks reach less. */
const HOLDER_DETECT_R = 8;
/** Cursor must be within this padding (world px) of a node's bounding box to show anchors. */
const NODE_HOVER_PAD = 20;

const RELATION_TO_UML: Partial<Record<RelationKind, UmlRelationType>> = {
  ASSOCIATION:    'association',
  GENERALIZATION: 'inheritance',
  REALIZATION:    'implementation',
  DEPENDENCY:     'dependency',
  AGGREGATION:    'aggregation',
  COMPOSITION:    'composition',
  // With anything but another package these are a dependency (packageLineKind).
  PACKAGE_IMPORT: 'dependency',
  PACKAGE_ACCESS: 'dependency',
  PACKAGE_MERGE:  'dependency',
};


/** Relation types offered for class-diagram connections (picker + validity). */
const CLASS_RELATION_TYPES: UmlRelationType[] = [
  'association', 'inheritance', 'implementation', 'dependency', 'aggregation', 'composition',
];

const USE_CASE_STEREOTYPES = new Set<stereotype>(['actor', 'use_case', 'system_boundary']);
const DOMAIN_MODEL_STEREOTYPES = new Set<stereotype>(['domain_entity']);
export const SEQUENCE_STEREOTYPES = new Set<stereotype>(['lifeline']);
/**
 * Activity nodes validate through the activity registry's validator, not the
 * class-diagram stereotype rules, so the draw path stays neutral and defers to
 * onConnect (same arrangement as sequence).
 */
export const ACTIVITY_STEREOTYPES = new Set<stereotype>(['activity_node']);

/**
 * ER nodes: a line must join one relationship and one entity. Attributes and
 * specializations show no anchors-to-connect semantic here (their connectors are
 * derived), so they resolve to the relationship/entity pair rule and fail it.
 */
/** Architecture elements connect in any pair the repository allows; it, not the draw gesture, refuses. */
export const ARCH_STEREOTYPES = new Set<stereotype>(['arch_person', 'arch_system', 'arch_external_system']);

export const ER_STEREOTYPES = new Set<stereotype>([
  'er_entity', 'er_relationship', 'er_attribute', 'er_specialization',
]);
/** Valid ER target pair: exactly one relationship and one entity. */
export function isValidErPair(s: stereotype, t: stereotype): boolean {
  const other = s === 'er_entity' ? t : t === 'er_entity' ? s : null;
  return other === 'er_relationship' || other === 'er_specialization';
}

/** Message tools whose arrow can return to the lifeline it left. No tool means a sync message. */
const SELF_MESSAGE_MODES = new Set([undefined, 'MESSAGE_SYNC', 'MESSAGE_ASYNC']);

/**
 * Node kinds for which a self-loop (src === tgt) is a meaningful UI gesture:
 * a sync or async message a lifeline sends itself (dragged down or out and back
 * along its own line), and the ER "Relate" tool on an entity (recursive
 * relationship).
 */
export function nodeAllowsSelfLoop(vm: AnyNodeViewModel | undefined, mode?: string): boolean {
  if (!vm) return false;
  if (isLifelineViewModel(vm)) return SELF_MESSAGE_MODES.has(mode);
  // A state may leave and re-enter itself (a self-transition runs exit and entry again).
  if (isStateViewModel(vm)) return true;
  return mode === 'ER_RELATE' && isErEntityViewModel(vm);
}

const vertexKindOf = (vm: AnyNodeViewModel): StateVertexKind =>
  isPseudostateViewModel(vm) ? vm.vertexType : 'STATE';

/** A self-loop must be a real drag: releasing where it started is just a click. */
const SELF_LOOP_MIN_DRAG = 30;

/**
 * Node kinds whose connection endpoint anchors to a continuous border (free
 * anchoring) instead of the 8 fixed marks (C7). Lifelines (sequence diagrams)
 * let a message start or land anywhere along their vertical timeline — X locked
 * to the center, Y continuous — so drawing an interaction feels fluid instead of
 * snapping to cardinals/corners. Only lifelines qualify, and they exist only in
 * sequence diagrams, so this also scopes the behavior to SEQUENCE_DIAGRAM.
 */
export function nodeUsesFreeBorderAnchors(vm: AnyNodeViewModel | undefined): boolean {
  if (!vm) return false;
  return isLifelineViewModel(vm);
}

/** Sequence-diagram derived elements that are NOT valid connection endpoints. */
const SEQUENCE_ELEMENT_BRANDS = new Set([
  'message', 'activation', 'fragment', 'stateInvariant',
  'interactionUse', 'gate', 'generalOrdering', 'timeConstraint',
  'coregion', 'continuation',
]);

/**
 * Returns false for sequence-diagram elements that play no part in the
 * drag-from-anchor connection system (activations, messages, fragments, …).
 * These elements must never show the 8 anchor dots or participate in
 * nearAnchorRef / snap-target detection.
 */
export function nodeShowsConnectionAnchors(vm: AnyNodeViewModel | undefined): boolean {
  if (!vm) return false;
  const brand = (vm as { __brand?: string }).__brand;
  return !brand || !SEQUENCE_ELEMENT_BRANDS.has(brand);
}

export function resolveStereotype(vm: AnyNodeViewModel): stereotype {
  if (isNoteViewModel(vm)) return 'note';
  if (isPackageViewModel(vm)) return 'package';
  if (isActorViewModel(vm)) return 'actor';
  if (isUseCaseViewModel(vm)) return 'use_case';
  if (isSystemBoundaryViewModel(vm)) return 'system_boundary';
  // TODO: route through a ShapeRouter
  if (isDomainEntityViewModel(vm)) return 'domain_entity';
  if (isLifelineViewModel(vm)) return 'lifeline';
  if (isArchElementViewModel(vm)) return vm.external ? 'arch_external_system' : vm.elementType === 'PERSON' ? 'arch_person' : 'arch_system';
  if (isStateViewModel(vm) || isPseudostateViewModel(vm)) return 'state_vertex';
  if (isDeploymentViewModel(vm)) return 'deployment_element';
  if (isInterfaceBallViewModel(vm)) return 'component_interface';
  if (isObjectInstanceViewModel(vm)) return 'object_instance';
  if (isErEntityViewModel(vm)) return 'er_entity';
  if (isErRelationshipViewModel(vm)) return 'er_relationship';
  if (isErAttributeViewModel(vm)) return 'er_attribute';
  if (isErSpecializationViewModel(vm)) return 'er_specialization';
  if (
    isActivityActionViewModel(vm) ||
    isActivityControlNodeViewModel(vm) ||
    isActivityDecisionViewModel(vm) ||
    isActivityForkJoinViewModel(vm) ||
    isActivityObjectNodeViewModel(vm) ||
    isActivityPinViewModel(vm) ||
    isActivityStructuredViewModel(vm)
  ) return 'activity_node';
  const nvm = vm as NodeViewModel;
  const s = nvm.stereotype;
  if (s === 'abstract' || s === 'interface' || s === 'enum') return s;
  return 'class';
}

export interface AnchorDot {
  nodeId: string;
  x: number;
  y: number;
}

/** Highlight of a free-border node's grabbable centerline (C7 — lifeline timeline). */
export interface HoveredFreeBorder {
  nodeId: string;
  x: number;
  y1: number;
  y2: number;
}

/** 8-point anchor system: 4 cardinal midpoints + 4 corners. */
function getAnchorDots(nodeId: string, b: NodeBounds): AnchorDot[] {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  return [
    { nodeId, x: cx,            y: b.y            }, // top
    { nodeId, x: cx,            y: b.y + b.height }, // bottom
    { nodeId, x: b.x,           y: cy             }, // left
    { nodeId, x: b.x + b.width, y: cy             }, // right
    { nodeId, x: b.x,           y: b.y            }, // top-left
    { nodeId, x: b.x + b.width, y: b.y            }, // top-right
    { nodeId, x: b.x,           y: b.y + b.height }, // bottom-left
    { nodeId, x: b.x + b.width, y: b.y + b.height }, // bottom-right
  ];
}

/** An anchor dot plus its distance to the probe point. */
export type SnappedDot = AnchorDot & { dist: number };

/**
 * Nearest point on a free-border node's vertical centerline within `radius` (C7).
 * X is locked to the node center; Y is the cursor's Y clamped to the node's span,
 * so a message can be grabbed/dropped anywhere along the lifeline timeline.
 */
export function freeBorderNearest(
  pos: { x: number; y: number },
  nodeId: string,
  b: NodeBounds,
  radius: number,
): SnappedDot | null {
  const cx = b.x + b.width / 2;
  const y = Math.max(b.y, Math.min(pos.y, b.y + b.height));
  const dist = Math.hypot(pos.x - cx, pos.y - y);
  return dist <= radius ? { nodeId, x: cx, y, dist } : null;
}

/** Landing point under the cursor for a hovered free-border target node. */
export function freeBorderLanding(b: NodeBounds, pos: { x: number; y: number }): { x: number; y: number } {
  return {
    x: b.x + b.width / 2,
    y: Math.max(b.y, Math.min(pos.y, b.y + b.height)),
  };
}

/**
 * Returns the nearest anchor within `radius` (with its distance), optionally
 * excluding a node. Free-border nodes (lifelines, `freeBorderIds`) snap to their
 * vertical centerline; every other node uses the 8 cardinal/corner marks.
 *
 * `lineTops` says how far below its top a free-border node's line begins: above
 * that is the head, which is held to move the node and starts no connection.
 */
export function findNearest(
  pos: { x: number; y: number },
  boundsMap: Map<string, NodeBounds>,
  radius: number,
  freeBorderIds: Set<string>,
  excludeNodeId?: string,
  skipIds?: Set<string>,
  lineTops?: Map<string, number>,
  holderIds?: ReadonlySet<string>,
): SnappedDot | null {
  let best: SnappedDot | null = null;
  for (const [nodeId, bounds] of boundsMap.entries()) {
    if (nodeId === excludeNodeId) continue;
    if (skipIds?.has(nodeId)) continue;
    if (freeBorderIds.has(nodeId)) {
      if (pos.y < bounds.y + (lineTops?.get(nodeId) ?? 0)) continue;
      const fb = freeBorderNearest(pos, nodeId, bounds, radius);
      if (fb && (!best || fb.dist < best.dist)) best = fb;
      continue;
    }
    for (const dot of getAnchorDots(nodeId, bounds)) {
      const d = Math.hypot(pos.x - dot.x, pos.y - dot.y);
      const reach = holderIds?.has(nodeId) ? Math.min(radius, HOLDER_DETECT_R) : radius;
      if (d <= reach && (!best || d < best.dist)) {
        best = { nodeId, x: dot.x, y: dot.y, dist: d };
      }
    }
  }
  return best;
}

/** Persisted anchoring for a completed connection (P4 — free border points). */
export interface DropAnchoring {
  sourceAnchor?: { nx: number; ny: number };
  targetAnchor?: { nx: number; ny: number };
}

/** Magnet radius (world px) snapping a captured ratio to cardinals/corners. */
const ANCHOR_MAGNET = 10;

/**
 * Anchoring of a completed connection (P4 — «free border default»): both ends
 * anchor to the continuous border point where they were placed. `source` is the
 * start point (a mark); `target` is the ACTUAL drop position — projected onto
 * the border by anchorFromRatio at render time. The magnet snaps near-cardinal
 * drops to exact T/B/L/R while the rest stays continuous.
 */
export function computeDropAnchoring(
  source: { bounds: NodeBounds; x: number; y: number },
  target: { bounds: NodeBounds; x: number; y: number },
): DropAnchoring {
  return {
    sourceAnchor: ratioFromPoint(source.bounds, source.x, source.y, ANCHOR_MAGNET),
    targetAnchor: ratioFromPoint(target.bounds, target.x, target.y, ANCHOR_MAGNET),
  };
}

/** Returns the node ID whose bounds (with padding) contain pos, or null. */
function findHoveredNode(
  pos: { x: number; y: number },
  boundsMap: Map<string, NodeBounds>,
  excludeNodeId?: string,
  skipIds?: Set<string>,
): string | null {
  // Innermost (smallest-area) containing node wins, so a node inside a package
  // is preferred over the package behind it.
  let best: string | null = null;
  let bestArea = Infinity;
  for (const [nodeId, b] of boundsMap.entries()) {
    if (nodeId === excludeNodeId) continue;
    if (skipIds?.has(nodeId)) continue;
    const inside =
      pos.x >= b.x - NODE_HOVER_PAD && pos.x <= b.x + b.width + NODE_HOVER_PAD &&
      pos.y >= b.y - NODE_HOVER_PAD && pos.y <= b.y + b.height + NODE_HOVER_PAD;
    if (inside && b.width * b.height < bestArea) {
      best = nodeId;
      bestArea = b.width * b.height;
    }
  }
  return best;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TempLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Minimal node descriptor needed for validation. */
export interface ConnectionNode {
  id: string;
  data: AnyNodeViewModel;
}

export interface UseConnectionDrawOptions {
  stageRef: RefObject<Konva.Stage | null>;
  boundsMapRef: RefObject<Map<string, NodeBounds>>;
  /** Nodes array — used to look up stereotypes for UML validation. */
  nodes: ConnectionNode[];
  /** Active tab ID — used to read current connection mode from WorkspaceStore. */
  activeTabId: string | null;
  /**
   * Called when a valid connection is completed (sourceNodeId → targetNodeId).
   * `anchoring` carries the locked handles when the user dropped on a precise
   * connection point; empty (floating) otherwise. `dropPoint` is the world-space
   * release position — sequence diagrams use its Y to insert the message at the
   * slot where the user pointed (P1).
   */
  onConnect: (
    sourceNodeId: string,
    targetNodeId: string,
    anchoring?: DropAnchoring,
    dropPoint?: { x: number; y: number },
  ) => void;
  /**
   * Called (class diagram only) when the active connection mode is NOT valid for
   * the dropped pair but other relation types are — opens a picker at the given
   * world position so the user chooses a valid type instead of being rejected.
   */
  onPickRelation?: (
    sourceNodeId: string,
    targetNodeId: string,
    validTypes: UmlRelationType[],
    worldPos: { x: number; y: number },
  ) => void;
  /**
   * Quick Linker: called when the drag is released on empty canvas (no snap
   * target and no node under the cursor). The handler opens a node-type picker at
   * `worldPos` to create a new node already linked to `sourceNodeId`.
   */
  onDropEmpty?: (sourceNodeId: string, worldPos: { x: number; y: number }) => void;
}

export interface UseConnectionDrawReturn {
  /** True while the user is dragging a connection. */
  isConnecting: boolean;
  /** True (as ref) when cursor is near any anchor. Used by KonvaCanvas to suppress node drag. */
  nearAnchorRef: RefObject<boolean>;
  /** Ref to isConnecting — stable, no stale closure issues. */
  isConnectingRef: RefObject<boolean>;
  /** Temporary line from source anchor to cursor position. Null when not connecting. */
  tempLine: TempLine | null;
  /** Anchor dots for the currently hovered node (show 8 dots when hovering a node). */
  hoveredNodeAnchors: AnchorDot[];
  /**
   * The hovered free-border node's grabbable centerline (C7). Set instead of the
   * 8 dots for lifelines, so the affordance is "grab anywhere along this line".
   */
  hoveredFreeBorder: HoveredFreeBorder | null;
  /** The hovered system boundary: it shows its resize handles instead of marks. */
  hoveredBoundaryId: string | null;
  /**
   * Clears the hovered-node connection-point overlay. Call when an interaction
   * that the stage mousemove won't follow ends (e.g. a Konva drag release) or
   * when the pointer leaves the canvas, so the 8 dots never freeze on a node.
   */
  clearHoverAnchors: () => void;
  /** The anchor being snapped to as connection target. */
  snapTargetDot: AnchorDot | null;
  /**
   * True when the cursor is over a target node — releasing now anchors the
   * endpoint to the continuous border point under it (green). False = over empty
   * canvas, the drop would create a linked node instead (blue, follows cursor).
   */
  snapFixed: boolean;
  /**
   * Validity of the current snap target for the active relation mode:
   * true = valid, false = invalid, null = neutral (no snap, or a delegated
   * diagram type whose validity is decided downstream).
   */
  snapValid: boolean | null;
  /**
   * Strong highlight: while connecting, validity of every candidate target
   * (nodeId → true/false/null) vs the source + active mode. Null when not
   * connecting. Consumers dim the `false` entries to make legal targets stand out.
   */
  candidateValidity: Map<string, boolean | null> | null;
  stageHandlers: {
    onMouseDown: (e: KonvaEventObject<MouseEvent>) => void;
    onMouseMove: (e: KonvaEventObject<MouseEvent>) => void;
    onMouseUp: (e: KonvaEventObject<MouseEvent>) => void;
  };
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useConnectionDraw({
  stageRef,
  boundsMapRef,
  nodes,
  activeTabId,
  onConnect,
  onPickRelation,
  onDropEmpty,
}: UseConnectionDrawOptions): UseConnectionDrawReturn {
  // ── React state (triggers re-renders for visual feedback) ──────────────────
  const [isConnecting, setIsConnecting] = useState(false);
  const [tempLine, setTempLine] = useState<TempLine | null>(null);
  const [hoveredNodeAnchors, setHoveredNodeAnchors] = useState<AnchorDot[]>([]);
  const [hoveredFreeBorder, setHoveredFreeBorder] = useState<HoveredFreeBorder | null>(null);
  const [snapTargetDot, setSnapTargetDot] = useState<AnchorDot | null>(null);
  const [snapFixed, setSnapFixed] = useState(false);
  const [snapValid, setSnapValid] = useState<boolean | null>(null);
  const [hoveredBoundaryId, setHoveredBoundaryId] = useState<string | null>(null);
  /** Source node id while connecting — drives the candidate-validity highlight. */
  const [connectingSourceId, setConnectingSourceId] = useState<string | null>(null);

  // ── Refs (event-handler safe, no stale closure issues) ────────────────────
  const isConnectingRef = useRef(false);
  /** True when cursor is near any anchor — read by KonvaCanvas to suppress drag. */
  const nearAnchorRef = useRef(false);
  /** Source anchor that the connection draw started from. */
  const sourceRef = useRef<AnchorDot | null>(null);
  /** Tracks which node is currently hovered to avoid unnecessary state thrashing. */
  const hoverNodeIdRef = useRef<string | null>(null);
  /** IDs of nodes that use free-border (centerline) anchoring — lifelines (C7). */
  const freeBorderIdsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    freeBorderIdsRef.current = new Set(nodes.filter((n) => nodeUsesFreeBorderAnchors(n.data)).map((n) => n.id));
  }, [nodes]);
  /** Boxes that hold others, whose marks reach less. */
  const holderIdsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    holderIdsRef.current = new Set(nodes.filter((n) => isBoxHolder(n.data)).map((n) => n.id));
  }, [nodes]);
  /** Where each lifeline's line starts, measured from the top of its node. */
  const lineTopsRef = useRef<Map<string, number>>(new Map());
  useLayoutEffect(() => {
    lineTopsRef.current = new Map(
        nodes.flatMap((n) =>
          isLifelineViewModel(n.data) ? [[n.id, (n.data.headTopOffset ?? 0) + n.data.headHeight] as const] : [],
        ),
      );
  }, [nodes]);
  /** IDs of sequence-specific elements that must never show connection anchors. */
  const nonConnectableIdsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    nonConnectableIdsRef.current = new Set(nodes.filter((n) => !nodeShowsConnectionAnchors(n.data)).map((n) => n.id));
  }, [nodes]);

  /** Frames that only a note may be linked to, and that start no line. */
  const noteOnlyIdsRef = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    noteOnlyIdsRef.current = new Set(nodes.filter((n) => isSystemBoundaryViewModel(n.data)).map((n) => n.id));
  }, [nodes]);
  /** Nodes a line starting at `source` cannot touch; with no source, those that start none. */
  const untouchable = useCallback(
    (source?: AnyNodeViewModel) =>
      source && isNoteViewModel(source)
        ? nonConnectableIdsRef.current
        : new Set([...nonConnectableIdsRef.current, ...noteOnlyIdsRef.current]),
    [],
  );

  // ── Hover overlay helper ────────────────────────────────────────────────────
  // Shows the right affordance for a hovered node: a highlighted centerline for
  // free-border nodes (lifelines), the 8 cardinal/corner dots for everything else.
  const setHoverOverlay = useCallback(
    (nodeId: string | null, bounds: NodeBounds | undefined) => {
      const framed = !!nodeId && noteOnlyIdsRef.current.has(nodeId);
      setHoveredBoundaryId(framed ? nodeId : null);
      if (!nodeId || !bounds || framed) {
        setHoveredNodeAnchors([]);
        setHoveredFreeBorder(null);
        return;
      }
      if (freeBorderIdsRef.current.has(nodeId)) {
        setHoveredFreeBorder({
          nodeId,
          x: bounds.x + bounds.width / 2,
          y1: bounds.y + (lineTopsRef.current.get(nodeId) ?? 0),
          y2: bounds.y + bounds.height,
        });
        setHoveredNodeAnchors([]);
      } else {
        setHoveredNodeAnchors(getAnchorDots(nodeId, bounds));
        setHoveredFreeBorder(null);
      }
    },
    [],
  );

  // Re-sync the hover overlay when the hovered node's own bounds change (e.g. a
  // resize commits new width/height while the cursor never leaves the node, so
  // onMouseMove's id-change gate never re-fires). Without this, the 8-point
  // dots can freeze at pre-resize bounds until the cursor leaves and re-enters.
  useEffect(() => {
    const id = hoverNodeIdRef.current;
    if (!id || isConnectingRef.current) return;
    setHoverOverlay(id, boundsMapRef.current.get(id));
  }, [nodes, setHoverOverlay, boundsMapRef]);

  // ── Reset helper ──────────────────────────────────────────────────────────

  const resetState = useCallback(() => {
    isConnectingRef.current = false;
    nearAnchorRef.current = false;
    sourceRef.current = null;
    hoverNodeIdRef.current = null;
    setIsConnecting(false);
    setTempLine(null);
    setSnapTargetDot(null);
    setSnapFixed(false);
    setSnapValid(null);
    setConnectingSourceId(null);
    setHoveredNodeAnchors([]);
    setHoveredFreeBorder(null);
    setHoveredBoundaryId(null);
    const stage = stageRef.current;
    if (stage) stage.draggable(true);
  }, [stageRef]);

  /** Drops the hover overlay (dots + hover refs) without touching connect state. */
  const clearHoverAnchors = useCallback(() => {
    hoverNodeIdRef.current = null;
    nearAnchorRef.current = false;
    setHoveredNodeAnchors([]);
    setHoveredFreeBorder(null);
    setHoveredBoundaryId(null);
  }, []);

  // ── Validity helpers ───────────────────────────────────────────────────────

  /** Active relation type (UmlRelationType) derived from the palette connection mode. */
  const getActiveUmlType = useCallback((): UmlRelationType => {
    const rawMode = useWorkspaceStore.getState().connectionModes?.[activeTabId ?? ''] as string | undefined;
    const kind = TOOL_TO_RELATION_KIND[rawMode ?? ''] ?? 'ASSOCIATION';
    return RELATION_TO_UML[kind] ?? 'association';
  }, [activeTabId]);

  /**
   * Validity of a (source → target) pair for the active mode.
   * Returns null (neutral) for note/package/usecase/domain/sequence pairs whose
   * creation is delegated downstream; a boolean for the class-diagram path.
   */
  const computeSnapValidity = useCallback(
    (srcNodeId: string, tgtNodeId: string): boolean | null => {
      const srcNode = nodes.find((n) => n.id === srcNodeId);
      const tgtNode = nodes.find((n) => n.id === tgtNodeId);
      if (!srcNode || !tgtNode) return null;
      const s = resolveStereotype(srcNode.data);
      const t = resolveStereotype(tgtNode.data);
      if (s === 'note' || t === 'note') return null;
      if (s === 'package' && t === 'package') return null;
      if (USE_CASE_STEREOTYPES.has(s) || USE_CASE_STEREOTYPES.has(t)) return null;
      if (DOMAIN_MODEL_STEREOTYPES.has(s) || DOMAIN_MODEL_STEREOTYPES.has(t)) return null;
      if (SEQUENCE_STEREOTYPES.has(s) || SEQUENCE_STEREOTYPES.has(t)) return null;
      if (ACTIVITY_STEREOTYPES.has(s) || ACTIVITY_STEREOTYPES.has(t)) return null;
      if (ARCH_STEREOTYPES.has(s) || ARCH_STEREOTYPES.has(t)) return null;
      if (s === 'state_vertex' || t === 'state_vertex') {
        return s === t && canTransition(vertexKindOf(srcNode.data), vertexKindOf(tgtNode.data));
      }
      if (s === 'object_instance' || t === 'object_instance') return s === t;
      if (s === 'component_interface' || t === 'component_interface') {
        // Either end may be the start: the line is turned to leave the component.
        return [srcNode, tgtNode].some((n) => isComponentViewModel(n.data));
      }
      if (s === 'deployment_element' || t === 'deployment_element') {
        if (s !== t) return false;
        const mode = useWorkspaceStore.getState().connectionModes?.[activeTabId ?? ''] as string | undefined;
        // What sort each is, is all the rule needs to know.
        const sorted = (is: (vm: AnyNodeViewModel) => boolean) =>
          Object.fromEntries([srcNode, tgtNode].filter((n) => is(n.data)).map((n) => [n.id, {}]));
        const model = {
          nodes: sorted(isDeploymentNodeViewModel),
          components: sorted(isComponentViewModel),
        } as unknown as SemanticModel;
        return 'kind' in deploymentRelationKind(model, srcNodeId, tgtNodeId, TOOL_TO_RELATION_KIND[mode ?? ''] ?? 'ASSOCIATION');
      }
      if (ER_STEREOTYPES.has(s) || ER_STEREOTYPES.has(t)) {
        const mode = useWorkspaceStore.getState().connectionModes?.[activeTabId ?? ''] as string | undefined;
        const isa = s === 'er_specialization' || t === 'er_specialization';
        return mode === 'ER_RELATE' && !isa ? s === 'er_entity' && t === 'er_entity' : isValidErPair(s, t);
      }
      return validateConnection(s, t, getActiveUmlType());
    },
    [nodes, getActiveUmlType, activeTabId],
  );

  /**
   * Per-node validity of every potential target against the connection source +
   * active relation mode (strong highlight). Null while not connecting. A node
   * maps to: true = legal target, false = illegal (dimmed), null = neutral
   * (delegated diagram type with no validation rules — left untouched). The source
   * node is omitted. Computed once per drag (keyed on the source), not per move.
   */
  const candidateValidity = useMemo<Map<string, boolean | null> | null>(() => {
    if (!connectingSourceId) return null;
    const map = new Map<string, boolean | null>();
    for (const n of nodes) {
      if (n.id === connectingSourceId) continue;
      map.set(n.id, computeSnapValidity(connectingSourceId, n.id));
    }
    return map;
  }, [connectingSourceId, nodes, computeSnapValidity]);

  // ── onMouseMove ────────────────────────────────────────────────────────────

  const onMouseMove = useCallback(
    (_e: KonvaEventObject<MouseEvent>) => {
      const stage = stageRef.current;
      if (!stage) return;

      const pos = stage.getRelativePointerPosition();
      if (!pos) return;

      if (isConnectingRef.current) {
        // ── Drawing mode: update temp line + find snap target ─────────────
        const src = sourceRef.current;
        if (!src) return;

        const srcVM = nodes.find((n) => n.id === src.nodeId)?.data;
        const mode = useWorkspaceStore.getState().connectionModes?.[activeTabId ?? ''] as string | undefined;
        const excludeNodeId = nodeAllowsSelfLoop(srcVM, mode) ? undefined : src.nodeId;
        // P4 — releasing over a node anchors to the continuous border point under
        // the cursor (magnet to cardinals). C7 — free-border targets (lifelines)
        // land on their vertical centerline at the cursor Y. Preview either point.
        const tgtId = findHoveredNode(pos, boundsMapRef.current, excludeNodeId, untouchable(srcVM));
        const tgtBounds = tgtId ? boundsMapRef.current.get(tgtId) : undefined;
        const landing = tgtBounds
          ? tgtId && freeBorderIdsRef.current.has(tgtId)
            ? freeBorderLanding(tgtBounds, pos)
            : anchorFromRatio(tgtBounds, ratioFromPoint(tgtBounds, pos.x, pos.y, ANCHOR_MAGNET))
          : null;

        setTempLine({ x1: src.x, y1: src.y, x2: landing ? landing.x : pos.x, y2: landing ? landing.y : pos.y });
        setSnapTargetDot(landing && tgtId ? { nodeId: tgtId, x: landing.x, y: landing.y } : null);
        setSnapFixed(!!landing);
        setSnapValid(tgtId ? computeSnapValidity(src.nodeId, tgtId) : null);

        // Show the hovered target node's affordance (centerline or 8 magnet marks).
        if (tgtId !== hoverNodeIdRef.current) {
          hoverNodeIdRef.current = tgtId;
          setHoverOverlay(tgtId, tgtBounds);
        }
      } else {
        // ── Hover mode: update nearAnchorRef + visible anchor affordance ──
        const near = findNearest(pos, boundsMapRef.current, ANCHOR_DETECT_R, freeBorderIdsRef.current, undefined, untouchable(), lineTopsRef.current, holderIdsRef.current);
        nearAnchorRef.current = !!near;

        // Only update the hovered-node overlay when the hovered node changes.
        const hoveredId = findHoveredNode(pos, boundsMapRef.current, undefined, nonConnectableIdsRef.current);
        if (hoveredId !== hoverNodeIdRef.current) {
          hoverNodeIdRef.current = hoveredId;
          setHoverOverlay(hoveredId, hoveredId ? boundsMapRef.current.get(hoveredId) : undefined);
        }
      }
    },
    [stageRef, boundsMapRef, nodes, computeSnapValidity, setHoverOverlay, activeTabId, untouchable],
  );

  // ── onMouseDown ────────────────────────────────────────────────────────────

  const onMouseDown = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      // Only the primary button draws; the others pan or open a menu.
      if ((e.evt?.button ?? 0) !== 0) return;

      const stage = stageRef.current;
      if (!stage) return;

      const pos = stage.getRelativePointerPosition();
      if (!pos) return;

      // Looked up here and not taken from the last mouse move: a finger, or a
      // cursor that has not moved since the diagram changed, sends none.
      const nearest = findNearest(pos, boundsMapRef.current, ANCHOR_DETECT_R, freeBorderIdsRef.current, undefined, untouchable(), lineTopsRef.current, holderIdsRef.current);
      nearAnchorRef.current = !!nearest;
      if (!nearest) return;

      // ── Start connection draw ──────────────────────────────────────────
      sourceRef.current = nearest;
      isConnectingRef.current = true;
      setIsConnecting(true);
      setConnectingSourceId(nearest.nodeId);
      setTempLine({ x1: nearest.x, y1: nearest.y, x2: nearest.x, y2: nearest.y });
      setHoveredNodeAnchors([]);
      setHoveredFreeBorder(null);
      setHoveredBoundaryId(null);
      setSnapTargetDot(null);

      // Suppress canvas pan during connection draw.
      stage.draggable(false);
      // Prevent the lasso handler from starting a lasso selection.
      e.cancelBubble = true;
    },
    [stageRef, boundsMapRef, untouchable],
  );

  // ── onMouseUp ─────────────────────────────────────────────────────────────

  const onMouseUp = useCallback(
    (_e: KonvaEventObject<MouseEvent>) => {
      if (!isConnectingRef.current) return;

      const stage = stageRef.current;
      const src = sourceRef.current;

      if (stage && src) {
        const pos = stage.getRelativePointerPosition();
        if (pos) {
          const srcVM = nodes.find((n) => n.id === src.nodeId)?.data;
          const mode = useWorkspaceStore.getState().connectionModes?.[activeTabId ?? ''] as string | undefined;
          const dragged = Math.hypot(pos.x - src.x, pos.y - src.y) >= SELF_LOOP_MIN_DRAG;
          const excludeNodeId = nodeAllowsSelfLoop(srcVM, mode) && dragged ? undefined : src.nodeId;
          // P4 — the target is whatever node the cursor is over (innermost). The
          // endpoint anchors to the continuous border point under the drop, so the
          // whole perimeter is reachable (not just the 8 marks).
          const tgtNodeId = findHoveredNode(pos, boundsMapRef.current, excludeNodeId, untouchable(srcVM));
          if (tgtNodeId) {
            const srcBounds = boundsMapRef.current.get(src.nodeId);
            const tgtBounds = boundsMapRef.current.get(tgtNodeId);
            const anchoring: DropAnchoring =
              srcBounds && tgtBounds
                ? computeDropAnchoring(
                    { bounds: srcBounds, x: src.x, y: src.y },
                    { bounds: tgtBounds, x: pos.x, y: pos.y },
                  )
                : {};

            // ── Validate via connectionValidator.ts ───────────────────────
            const srcNode = nodes.find((n) => n.id === src.nodeId);
            const tgtNode = nodes.find((n) => n.id === tgtNodeId);

            if (srcNode && tgtNode) {
              const srcStereotype = resolveStereotype(srcNode.data);
              const tgtStereotype = resolveStereotype(tgtNode.data);

              // Package→package: always allowed. The handler owns its kind and its rules.
              // Use case / domain / sequence diagram nodes: delegate entirely to onConnect.
              const dropPoint = { x: pos.x, y: pos.y };
              if (srcStereotype === 'package' && tgtStereotype === 'package') {
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (USE_CASE_STEREOTYPES.has(srcStereotype) || USE_CASE_STEREOTYPES.has(tgtStereotype)) {
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (DOMAIN_MODEL_STEREOTYPES.has(srcStereotype) || DOMAIN_MODEL_STEREOTYPES.has(tgtStereotype)) {
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (SEQUENCE_STEREOTYPES.has(srcStereotype) || SEQUENCE_STEREOTYPES.has(tgtStereotype)) {
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (ACTIVITY_STEREOTYPES.has(srcStereotype) || ACTIVITY_STEREOTYPES.has(tgtStereotype)) {
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (srcStereotype === 'object_instance' || srcStereotype === 'component_interface' || tgtStereotype === 'component_interface') {
                if (computeSnapValidity(src.nodeId, tgtNodeId)) onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (srcStereotype === 'deployment_element' || tgtStereotype === 'deployment_element') {
                // onConnect owns the deployment rules and their toasts.
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (srcStereotype === 'state_vertex' || tgtStereotype === 'state_vertex') {
                // onConnect owns the transition rule and its toast.
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (ARCH_STEREOTYPES.has(srcStereotype) || ARCH_STEREOTYPES.has(tgtStereotype)) {
                // The architecture repository owns the rule (and the toast) for its relations.
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else if (ER_STEREOTYPES.has(srcStereotype) || ER_STEREOTYPES.has(tgtStereotype)) {
                // onConnect owns the ER rule + the toast, same as the other delegated diagrams.
                onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
              } else {
                const wsState = useWorkspaceStore.getState();
                const rawMode = wsState.connectionModes?.[activeTabId ?? ''] as string | undefined;
                const kind: RelationKind = TOOL_TO_RELATION_KIND[rawMode ?? ''] ?? 'ASSOCIATION';
                const umlType = RELATION_TO_UML[kind] ?? 'association';

                if (validateConnection(srcStereotype, tgtStereotype, umlType)) {
                  onConnect(src.nodeId, tgtNodeId, anchoring, dropPoint);
                } else {
                  // Instead of rejecting, offer the valid relation types.
                  const validTypes = CLASS_RELATION_TYPES.filter((ut) =>
                    validateConnection(srcStereotype, tgtStereotype, ut),
                  );
                  if (validTypes.length > 0 && onPickRelation) {
                    onPickRelation(src.nodeId, tgtNodeId, validTypes, { x: pos.x, y: pos.y });
                  } else {
                    useToastStore.getState().show(i18n.t('toast.invalidStereotypes'));
                  }
                }
              }
            } else {
              // Fallback: let onConnect handle validation if nodes not found.
              onConnect(src.nodeId, tgtNodeId, anchoring, { x: pos.x, y: pos.y });
            }
          } else if (onDropEmpty && !findHoveredNode(pos, boundsMapRef.current, undefined, untouchable(srcVM))) {
            // Quick Linker: released on empty canvas (no node under the cursor at
            // all) → offer to create a new node linked to the source.
            onDropEmpty(src.nodeId, { x: pos.x, y: pos.y });
          }
        }
      }

      resetState();
    },
    [stageRef, boundsMapRef, nodes, activeTabId, onConnect, onPickRelation, onDropEmpty, resetState, computeSnapValidity, untouchable],
  );

  // ── Window mouseup fallback ────────────────────────────────────────────────
  // Fires when the user releases the mouse outside the canvas (dragged off-screen).
  // Without this, the connection draw would stay active indefinitely.
  //
  // Pattern: the window listener fires for ALL mouseup events. If the stage's
  // onMouseUp already ran (user released inside canvas), isConnectingRef.current
  // is already false, so this is a no-op. If the user released outside, the stage
  // onMouseUp never fires, so this cleans up.
  //
  // This same pattern should be applied to useDragHandler for the "dragEnd outside
  // canvas" bug from MAG-01.5 (isDragging.current gets stuck when mouse leaves canvas).
  useEffect(() => {
    const handleWindowMouseUp = () => {
      if (isConnectingRef.current) {
        resetState();
        return;
      }
      // A node/endpoint drag or click just ended. The stage mousemove won't fire
      // again until the user moves, so clear the hover overlay now to stop the
      // 8-point dots from freezing on a node. They repaint on the next move.
      clearHoverAnchors();
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  }, [resetState, clearHoverAnchors]);

  return {
    isConnecting,
    isConnectingRef,
    nearAnchorRef,
    tempLine,
    hoveredNodeAnchors,
    hoveredFreeBorder,
    hoveredBoundaryId: isConnecting ? null : hoveredBoundaryId,
    clearHoverAnchors,
    snapTargetDot,
    snapFixed,
    snapValid,
    candidateValidity,
    stageHandlers: {
      onMouseDown,
      onMouseMove,
      onMouseUp,
    },
  };
}
