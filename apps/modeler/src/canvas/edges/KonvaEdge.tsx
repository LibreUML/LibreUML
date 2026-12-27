/**
 * KonvaEdge — react-konva component for UML relation edges.
 *
 * Routing modes
 * ─────────────
 *   'orthogonal' (fallback) Three-segment L-shaped path with obstacle avoidance.
 *                           Applied when routingMode is undefined so pre-existing
 *                           diagrams keep their original look; new edges are
 *                           created with an explicit 'straight' mode instead.
 *   'straight'              Direct two-point line; bends only at user waypoints.
 *   'curved'                Smooth cubic Bezier using outward control points.
 *
 * Self-loops (isSelfLoop = true)
 * ──────────────────────────────
 *   Overrides routingMode. Renders a cubic Bezier that exits the right face and
 *   re-enters the top face of the node, curving through the upper-right quadrant.
 *
 * Rendering pipeline (non-self-loop)
 * ───────────────────────────────────
 *   1. selectAnchors()   — closest-pair anchor selection.
 *   2. retractAnchor()   — pull target anchor back so line body meets marker base.
 *   3. route()           — compute flat points array according to routingMode.
 *   4. <Line>            — draw path (solid or dashed).
 *   5. <EdgeMarker>×2    — endpoint glyphs. The target shows the kind's fixed
 *                          marker (triangle / diamond / directional arrow); an
 *                          association-family end otherwise reflects per-end
 *                          navigability (arrow / ✕ / nothing). See markers.ts.
 *
 * Marker retraction (px)
 * ──────────────────────
 *   GENERALIZATION / REALIZATION → 16   (hollow triangle, 16 px deep)
 *   AGGREGATION / COMPOSITION    → 24   (diamond, 24 px deep)
 *   All others                   →  0   (open chevron — tip touches the node)
 *
 * renderMode
 * ──────────
 *   'lines'  — renders Line + EdgeMarker only (used in "edges" layer, below nodes).
 *   'labels' — renders text labels + kind badge only (used in "edge-labels" layer, above nodes).
 *   'full'   — renders everything (default, backward-compatible).
 */

import { useMemo, useState, useRef } from 'react';
import { Group, Line, Circle, Rect } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { formatActivityFlowLabel } from './activityFlowLabel';
import { formatTransitionLabel } from './transitionLabel';
import type { RelationKind, NodeBorderStyle } from '../../core/domain/vfs/vfs.types';
import { borderDash } from '../shapes/borderStyle';
import {
  resolveRoutingMode,
  type NodeBounds,
  type NodeShape,
  type Point,
} from './geometry';
import EdgeMarker from './EdgeMarker';
import EdgeTexts from './EdgeTexts';
import { computeEdgeRoute } from './edgeRoute';
import { resolveEndMarker, markerRetract, SOCKET_RETRACT, type Lollipop } from './markers';
import CrowsFootMarker from './CrowsFootMarker';
import type { ErEdgeRender } from '../types/canvas.types';

const DASHED_KINDS = new Set<RelationKind>([
  'REALIZATION', 'DEPENDENCY', 'USAGE', 'INCLUDE', 'EXTEND',
  'PACKAGE_IMPORT', 'PACKAGE_MERGE', 'PACKAGE_ACCESS', 'EXCEPTION_HANDLER', 'DEPLOYMENT', 'MANIFESTATION',
]);

// Maps RelationKind to CSS variable name (matches v1 useVFSEdgeStyling)
const KIND_COLOR_VAR: Partial<Record<RelationKind, string>> = {
  GENERALIZATION: '--edge-inheritance',
  REALIZATION:    '--edge-implementation',
  DEPENDENCY:     '--edge-dependency',
  USAGE:          '--edge-dependency',
  ASSOCIATION:    '--edge-association',
  AGGREGATION:    '--edge-aggregation',
  COMPOSITION:    '--edge-composition',
  INCLUDE:        '--edge-dependency',
  EXTEND:         '--edge-dependency',
  PACKAGE_IMPORT: '--edge-dependency',
  PACKAGE_MERGE:  '--edge-dependency',
  PACKAGE_ACCESS: '--edge-dependency',
  EXCEPTION_HANDLER: '--edge-dependency',
  DEPLOYMENT:     '--edge-dependency',
  MANIFESTATION:  '--edge-dependency',
};

function getEdgeColor(): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--edge-base').trim() || '#64748b'
  );
}

function getEdgeColorByKind(kind: RelationKind): string {
  const varName = KIND_COLOR_VAR[kind];
  if (!varName) return getEdgeColor();
  return (
    getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || getEdgeColor()
  );
}


function getCanvasBg(): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--canvas-base').trim() || '#f8fafc'
  );
}




// ──────────────────────────────────────────────────────────────────────────────

export type RoutingMode = 'orthogonal' | 'curved' | 'straight';
export type RenderMode  = 'full' | 'lines' | 'labels';

export interface KonvaEdgeProps {
  /** Unique edge ID */
  id: string;
  kind: RelationKind;
  sourceBounds: NodeBounds;
  targetBounds: NodeBounds;
  /** When true, source and target are the same node — renders a self-loop. */
  isSelfLoop?: boolean;
  /**
   * How to route the line body. Falls back to 'orthogonal' when undefined so
   * legacy edges keep their look; freshly drawn edges pass an explicit 'straight'.
   * Ignored when isSelfLoop is true (always uses bezier for self-loops).
   */
  routingMode?: RoutingMode;
  /** Per-edge color override. Wins over the kind/base color when set. */
  colorOverride?: string;
  /** Per-edge line width override. Undefined = default (2px). */
  lineWidthOverride?: number;
  /** Per-edge line style override. Undefined = kind default (solid/dashed). */
  lineStyleOverride?: NodeBorderStyle;
  /** Per-edge label font family override. Undefined = Konva default. */
  fontFamilyOverride?: string;
  /** Per-edge label font size override (px). Undefined = default (11px). */
  fontSizeOverride?: number;
  /**
   * Bounding boxes of nodes that the edge should route around.
   * Must exclude the source and target nodes themselves.
   * Only used for routingMode='orthogonal' (obstacle avoidance).
   */
  obstacles?: NodeBounds[];
  /** Label data (MAG-01.28) */
  sourceMultiplicity?: string;
  targetMultiplicity?: string;
  sourceRole?: string;
  targetRole?: string;
  /**
   * UML navigability of each association end (from IRAssociationEnd.isNavigable).
   *   true  → open arrow (navigable) · false → ✕ (not navigable) · undefined → nothing.
   * Only association-family kinds honour these; ignored elsewhere.
   */
  sourceNavigable?: boolean;
  targetNavigable?: boolean;
  /** Highlight state (MAG-01.23) — edge is highlighted (show kind color + 3px stroke) */
  isHighlighted?: boolean;
  /** Hover state (MAG-01.24) — edge is hovered (show kind color + badge tooltip) */
  isHovered?: boolean;
  /** Dim state (MAG-01.24) — edge is dimmed when another edge/node is active */
  isDimmed?: boolean;
  /** Viewport culling — set false to hide off-screen edges (MAG-01.16). */
  visible?: boolean;
  /**
   * Controls which elements are drawn.
   *  'full'   — line + marker + labels (default)
   *  'lines'  — line + marker only (used in the "edges" layer, below nodes)
   *  'labels' — labels only (used in the "edge-labels" layer, above nodes)
   */
  renderMode?: RenderMode;
  /** Context menu handler (MAG-01.12) */
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, edgeId: string) => void;
  /** Mouse enter handler for tooltip (MAG-01.12) */
  onMouseEnter?: (e: KonvaEventObject<MouseEvent>, edgeId: string) => void;
  /** Mouse leave handler for tooltip (MAG-01.12) */
  onMouseLeave?: (e: KonvaEventObject<MouseEvent>, edgeId: string) => void;
  /** Double-click handler — used for «extend» props modal */
  onDblClick?: (edgeId: string) => void;
  /** Center label — verb for domain model associations */
  label?: string;
  /** Vertical move of the center label, away from an edge sharing its spot. */
  labelShift?: number;
  /** «extend» guard condition — rendered below the stereotype label */
  condition?: string;
  /** CONTROL_FLOW/OBJECT_FLOW guard, e.g. 'balance > 0' — rendered as `[guard]` (A2). */
  guard?: string;
  /** CONTROL_FLOW/OBJECT_FLOW weight, e.g. '5' or '*' — rendered as `{weight}` (A2). */
  weight?: string;
  /** TRANSITION only: with `guard`, reads `trigger [guard] / effect`. */
  trigger?: string;
  effect?: string;
  /**
   * CONTROL_FLOW/OBJECT_FLOW only (v1.1): the interrupting edge of an
   * INTERRUPTIBLE_REGION — dashes the line and prefixes the flow label
   * with `↯`, same conformance cut as a real zigzag stroke.
   */
  isInterrupting?: boolean;
  /** Locked anchor mode — when true, use stored handles instead of closest-pair selection */
  anchorLocked?: boolean;
  sourceHandle?: string;
  targetHandle?: string;
  /**
   * P4 — free continuous border anchor (nx, ny ∈ [0,1] relative to bounds).
   * When present, overrides the resolved endpoint for that side (priority over
   * locked handle / floating). Resolved per-endpoint → enables mixed ends.
   */
  sourceAnchor?: { nx: number; ny: number };
  targetAnchor?: { nx: number; ny: number };
  /**
   * Floating anchors. When true (and not locked / no waypoints), endpoints
   * slide along each node's border toward the opposing node instead of snapping
   * to one of the 8 fixed handles — radial/diagonal entry, recalculated as nodes
   * move. Default routing for UseCase diagrams. Ignored for self-loops.
   */
  floating?: boolean;
  /** Outline of the source node for floating intersection ('rect' default, 'ellipse' for UseCase ovals). */
  sourceShape?: NodeShape;
  /** Outline of the target node for floating intersection. */
  targetShape?: NodeShape;
  /**
   * Manual user waypoints. When non-empty, the line body is routed as a
   * polyline through these points instead of the automatic routing, letting the
   * user bend the edge. Anchors at both ends are still resolved normally.
   * Ignored for self-loops.
   */
  waypoints?: Point[];
  /** True when this edge is the selected one — shows waypoint editing handles. */
  selected?: boolean;
  /** Click handler used to select the edge. */
  onSelect?: (edgeId: string) => void;
  /** Persists a new waypoints array after a handle drag / insert / delete. */
  onWaypointsChange?: (edgeId: string, waypoints: Point[]) => void;
  /**
   * Endpoint drag (P3): fired when the user releases a source/target endpoint
   * handle. `dropWorld` is the released position; `otherEnd` is the current
   * pixel position of the non-dragged endpoint (so the canvas can re-anchor the
   * other end without recomputing geometry). The canvas decides re-link vs
   * re-anchor vs revert.
   */
  onEndpointDrop?: (
    edgeId: string,
    end: 'source' | 'target',
    dropWorld: Point,
    otherEnd: Point,
  ) => void;
  /**
   * Solo ER_DIAGRAM (plan ER §3.2). Ausente = render UML idéntico al de siempre.
   *   targetGlyph → glifo de pata de gallo en el extremo destino (la entidad);
   *   doubleLine  → participación total en Chen (dos trazos paralelos);
   *   derived     → conector de atributo: ni seleccionable ni editable.
   */
  er?: ErEdgeRender;
  /** The line ends on the ball of an interface (component diagrams). */
  lollipop?: Lollipop;
}

export default function KonvaEdge({
  id,
  kind,
  sourceBounds,
  targetBounds,
  isSelfLoop = false,
  routingMode,
  colorOverride,
  lineWidthOverride,
  lineStyleOverride,
  fontFamilyOverride,
  fontSizeOverride,
  obstacles,
  sourceMultiplicity,
  targetMultiplicity,
  sourceRole,
  targetRole,
  sourceNavigable,
  targetNavigable,
  isHighlighted = false,
  isHovered = false,
  isDimmed = false,
  visible = true,
  renderMode = 'full',
  onContextMenu,
  onMouseEnter,
  onMouseLeave,
  onDblClick,
  label,
  labelShift = 0,
  condition,
  guard,
  weight,
  trigger,
  effect,
  isInterrupting,
  anchorLocked = false,
  sourceHandle,
  targetHandle,
  sourceAnchor,
  targetAnchor,
  floating = false,
  sourceShape = 'rect',
  targetShape = 'rect',
  waypoints,
  selected = false,
  onSelect,
  onWaypointsChange,
  onEndpointDrop,
  er,
  lollipop,
}: KonvaEdgeProps) {
  // Local draft of waypoints during an in-progress handle drag. Null =
  // use the props value. Lets the line follow the handle live without touching
  // the store until the drag ends.
  const [draftWaypoints, setDraftWaypoints] = useState<Point[] | null>(null);
  // Index of the segment-midpoint ("ghost") handle currently being dragged to
  // insert a new bend, or null. Needed so that ghost is rendered at the live
  // dragged position (avoids react-konva snapping it back each frame).
  const [draggingGhost, setDraggingGhost] = useState<number | null>(null);
  // Orthogonal segment-slide drag. The snapshot (interior route points,
  // grabbed segment, orientation) is captured at drag start in a ref so dragMove
  // rebuilds waypoints from a stable base; segLive holds the raw pointer so the
  // dragged bar renders under the cursor without react-konva snapping it back.
  const segDragRef = useRef<{ interior: Point[]; a: number; orient: 'h' | 'v' } | null>(null);
  // Live pointer + which interior segment is active (a) — state so render reflects
  // the drag without reading the ref during render.
  const [segLive, setSegLive] = useState<{ x: number; y: number; a: number } | null>(null);
  // Endpoint drag (P3): which end + live pointer, so a dashed preview follows the
  // cursor from the opposite (fixed) endpoint until release.
  const [draftEndpoint, setDraftEndpoint] = useState<{ end: 'source' | 'target'; x: number; y: number } | null>(null);
  // Effective routing once the legacy fallback is applied (undefined → orthogonal).
  const routing = resolveRoutingMode(routingMode);
  // When active (highlighted or hovered): use kind-specific color; else base gray.
  // Per-edge style overrides win over both when present.
  const isActive = isHighlighted || isHovered;
  const stroke = colorOverride ?? (isActive ? getEdgeColorByKind(kind) : getEdgeColor());
  const strokeWidth = lineWidthOverride ?? (isActive ? 3 : 2);
  const dashed = !lollipop && (DASHED_KINDS.has(kind) || !!isInterrupting);
  // Effective dash: an explicit line-style override wins; else the kind default.
  const dashArray = lineStyleOverride
    ? borderDash(lineStyleOverride, strokeWidth)
    : (dashed ? [6, 4] : undefined);
  const retract = lollipop ? (lollipop === 'required' ? SOCKET_RETRACT : 0) : markerRetract(kind);

  // Endpoint glyphs (UML navigability). A fixed semantic marker (triangle /
  // diamond / directional arrow) wins; association-family ends otherwise reflect
  // per-end navigability (arrow / ✕ / nothing). Source markers never render on
  // self-loops (both ends share a node).
  const sourceMarker = isSelfLoop ? null : resolveEndMarker(kind, 'source', sourceNavigable);
  const targetMarker = lollipop
    ? (lollipop === 'required' ? 'socket' : null)
    : resolveEndMarker(kind, 'target', targetNavigable);

  // ER (plan §3.2). Todo lo que sigue va detrás de `er?`: sin él, UML idéntico.
  const erGlyph = er?.targetGlyph ?? null;
  const erDerived = !!er?.derived;
  const erDoubleLine = !!er?.doubleLine;

  const showLines  = renderMode !== 'labels';
  const showLabels = renderMode !== 'lines';

  // Waypoints actually rendered: the live draft (during a drag) or the persisted props.
  const effectiveWaypoints = draftWaypoints ?? waypoints;

  const { markerX, markerY, markerFace, markerAngle, points, bezier, labelPositions, srcX, srcY, srcFace, srcMarkerAngle } = useMemo(
    () => computeEdgeRoute({
      sourceBounds, targetBounds, isSelfLoop, routing, obstacles, retract, anchorLocked, sourceHandle,
      targetHandle, sourceAnchor, targetAnchor, floating, sourceShape, targetShape, effectiveWaypoints, erGlyph,
    }),
    [sourceBounds, targetBounds, isSelfLoop, routing, obstacles, retract, anchorLocked, sourceHandle, targetHandle, sourceAnchor, targetAnchor, floating, sourceShape, targetShape, effectiveWaypoints, erGlyph]);

  // ── Waypoint editing handles ───────────────────────────────────────────────
  const showHandles = showLabels && selected && !isSelfLoop && !!onWaypointsChange && !erDerived;
  // Endpoint handles (P3) — drag to re-link or re-anchor. Independent of
  // onWaypointsChange so they appear even for edges without waypoints.
  const showEndpoints = showLabels && selected && !isSelfLoop && !!onEndpointDrop && !erDerived;
  const moveWaypoints = effectiveWaypoints ?? [];
  const persistedWaypoints = waypoints ?? [];
  // Control polyline from PERSISTED waypoints — stable node identity for ghosts
  // so the dragged ghost node is not remounted mid-drag.
  const ghostControl: Point[] = [
    { x: srcX, y: srcY },
    ...persistedWaypoints,
    { x: markerX, y: markerY },
  ];
  const HANDLE_FILL = '#6366f1';
  const HANDLE_STROKE = '#ffffff';
  // Endpoint handles render as a hollow ring to distinguish them from the solid
  // indigo waypoint dots.
  const ENDPOINT_FILL = '#ffffff';

  const commitWaypoints = (next: Point[]) => {
    onWaypointsChange?.(id, next);
    setDraftWaypoints(null);
    setDraggingGhost(null);
  };


  return (
    <Group opacity={isDimmed ? 0.15 : 1} visible={visible}>
      {/* ── Line + marker (edges layer) ─────────────────────────────────── */}
      {showLines && (
        <>
          <Line
            id={`edge-line-${id}`}
            points={points}
            bezier={bezier}
            stroke={stroke}
            strokeWidth={erDoubleLine ? strokeWidth * 3 : strokeWidth}
            dash={dashArray}
            lineCap="round"
            lineJoin="round"
            hitStrokeWidth={12}
            listening={!erDerived}
            perfectDrawEnabled={false}
            onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
            onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
            onContextMenu={(e) => onContextMenu?.(e, id)}
            onMouseEnter={(e) => onMouseEnter?.(e, id)}
            onMouseLeave={(e) => onMouseLeave?.(e, id)}
            onDblClick={() => onDblClick?.(id)}
          />
          {/* Línea doble (Chen, participación total): trazo triple en el color
              de la arista y, encima, uno normal del color del fondo; quedan dos
              trazos paralelos. Vale igual para polilíneas y bezier. */}
          {erDoubleLine && (
            <Line
              points={points}
              bezier={bezier}
              stroke={getCanvasBg()}
              strokeWidth={strokeWidth}
              dash={dashArray}
              lineCap="round"
              lineJoin="round"
              listening={false}
              perfectDrawEnabled={false}
            />
          )}
          {erGlyph && (
            <CrowsFootMarker
              glyph={erGlyph}
              x={markerX}
              y={markerY}
              face={markerFace}
              stroke={stroke}
              angleOverride={markerAngle}
            />
          )}
          {targetMarker && (
            <EdgeMarker
              shape={targetMarker}
              x={markerX}
              y={markerY}
              face={markerFace}
              stroke={stroke}
              angleOverride={markerAngle}
            />
          )}
          {sourceMarker && (
            <EdgeMarker
              shape={sourceMarker}
              x={srcX}
              y={srcY}
              face={srcFace}
              stroke={stroke}
              angleOverride={srcMarkerAngle}
            />
          )}
        </>
      )}

      {/* ── Labels (edge-labels layer, rendered above nodes) ────────────── */}
      {showLabels && (
        <EdgeTexts
          id={id}
          kind={kind}
          positions={labelPositions}
          stroke={stroke}
          isHovered={isHovered}
          isHighlighted={isHighlighted}
          fontSize={fontSizeOverride}
          fontFamily={fontFamilyOverride}
          sourceMultiplicity={sourceMultiplicity}
          sourceRole={sourceRole}
          targetMultiplicity={targetMultiplicity}
          targetRole={targetRole}
          label={label}
          labelShift={labelShift}
          condition={condition}
          flowLabel={kind === 'TRANSITION'
            ? formatTransitionLabel(trigger, guard, effect)
            : formatActivityFlowLabel(guard, weight, isInterrupting)}
          onSelect={onSelect}
          onDblClick={onDblClick}
          onContextMenu={onContextMenu}
        />
      )}

      {/* ── Waypoint editing handles ──────────────────────────────────── */}
      {showHandles && (
        <>
          {/* Ghost handles at each segment midpoint — drag to insert a bend */}
          {ghostControl.slice(0, -1).map((a, k) => {
            const b = ghostControl[k + 1];
            const live = draggingGhost === k && draftWaypoints ? draftWaypoints[k] : null;
            const hx = live ? live.x : (a.x + b.x) / 2;
            const hy = live ? live.y : (a.y + b.y) / 2;
            return (
              <Circle
                key={`ghost-${k}`}
                x={hx}
                y={hy}
                radius={4}
                fill={HANDLE_FILL}
                opacity={draggingGhost === k ? 1 : 0.4}
                stroke={HANDLE_STROKE}
                strokeWidth={1}
                draggable
                onMouseDown={(e) => { e.cancelBubble = true; }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                  const next = persistedWaypoints.slice();
                  next.splice(k, 0, { x: e.target.x(), y: e.target.y() });
                  setDraggingGhost(k);
                  setDraftWaypoints(next);
                }}
                onDragMove={(e) => {
                  const x = e.target.x();
                  const y = e.target.y();
                  setDraftWaypoints((prev) => {
                    const base = prev ? prev.slice() : (() => {
                      const b2 = persistedWaypoints.slice();
                      b2.splice(k, 0, { x, y });
                      return b2;
                    })();
                    base[k] = { x, y };
                    return base;
                  });
                }}
                onDragEnd={(e) => {
                  const base = (draftWaypoints ?? persistedWaypoints).slice();
                  base[k] = { x: e.target.x(), y: e.target.y() };
                  commitWaypoints(base);
                }}
              />
            );
          })}

          {/* Solid handles at each existing waypoint — drag to move, dbl-click to delete */}
          {moveWaypoints.map((p, i) => (
            <Circle
              key={`wp-${i}`}
              x={p.x}
              y={p.y}
              radius={5}
              fill={HANDLE_FILL}
              stroke={HANDLE_STROKE}
              strokeWidth={1.5}
              draggable
              onMouseDown={(e) => { e.cancelBubble = true; }}
              onDragMove={(e) => {
                const x = e.target.x();
                const y = e.target.y();
                setDraftWaypoints((prev) => {
                  const base = (prev ?? moveWaypoints).slice();
                  base[i] = { x, y };
                  return base;
                });
              }}
              onDragEnd={(e) => {
                const base = (draftWaypoints ?? moveWaypoints).slice();
                base[i] = { x: e.target.x(), y: e.target.y() };
                commitWaypoints(base);
              }}
              onDblClick={(e) => {
                e.cancelBubble = true;
                commitWaypoints(persistedWaypoints.filter((_, idx) => idx !== i));
              }}
            />
          ))}

          {/* Segment-slide bars — only on orthogonal edges, on interior
              segments (both endpoints are bends, not the fixed anchors). Drag a bar
              perpendicular to slide the whole segment while keeping 90°. The drag
              promotes the rendered route's interior points to explicit waypoints. */}
          {routing === 'orthogonal' && !bezier && (() => {
            const rp: Point[] = [];
            for (let i = 0; i + 1 < points.length; i += 2) rp.push({ x: points[i], y: points[i + 1] });
            const bars: React.ReactNode[] = [];
            // Draggable segment k connects rp[k]→rp[k+1]; interior endpoints only.
            for (let k = 1; k <= rp.length - 3; k++) {
              const a = rp[k];
              const b = rp[k + 1];
              const horizontal = Math.abs(a.y - b.y) < 0.5 && Math.abs(a.x - b.x) >= 0.5;
              const vertical = Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) >= 0.5;
              if (!horizontal && !vertical) continue;
              const orient: 'h' | 'v' = horizontal ? 'h' : 'v';
              const dragging = segLive?.a === k - 1;
              const mx = dragging ? segLive!.x : (a.x + b.x) / 2;
              const my = dragging ? segLive!.y : (a.y + b.y) / 2;
              bars.push(
                <Rect
                  key={`seg-${k}`}
                  x={mx}
                  y={my}
                  width={orient === 'h' ? 18 : 6}
                  height={orient === 'h' ? 6 : 18}
                  offsetX={orient === 'h' ? 9 : 3}
                  offsetY={orient === 'h' ? 3 : 9}
                  cornerRadius={2}
                  fill={HANDLE_FILL}
                  stroke={HANDLE_STROKE}
                  strokeWidth={1}
                  draggable
                  onMouseDown={(e) => { e.cancelBubble = true; }}
                  onDragStart={(e) => {
                    e.cancelBubble = true;
                    segDragRef.current = { interior: rp.slice(1, -1), a: k - 1, orient };
                    setSegLive({ x: e.target.x(), y: e.target.y(), a: k - 1 });
                  }}
                  onDragMove={(e) => {
                    const snap = segDragRef.current;
                    if (!snap) return;
                    const px = e.target.x();
                    const py = e.target.y();
                    setSegLive({ x: px, y: py, a: snap.a });
                    const coord = snap.orient === 'h' ? py : px;
                    const next = snap.interior.map((p) => ({ ...p }));
                    if (snap.orient === 'h') { next[snap.a].y = coord; next[snap.a + 1].y = coord; }
                    else { next[snap.a].x = coord; next[snap.a + 1].x = coord; }
                    setDraftWaypoints(next);
                  }}
                  onDragEnd={(e) => {
                    const snap = segDragRef.current;
                    segDragRef.current = null;
                    setSegLive(null);
                    if (!snap) return;
                    const coord = snap.orient === 'h' ? e.target.y() : e.target.x();
                    const next = snap.interior.map((p) => ({ ...p }));
                    if (snap.orient === 'h') { next[snap.a].y = coord; next[snap.a + 1].y = coord; }
                    else { next[snap.a].x = coord; next[snap.a + 1].x = coord; }
                    commitWaypoints(next);
                  }}
                />,
              );
            }
            return <>{bars}</>;
          })()}
        </>
      )}

      {/* ── Endpoint handles (P3): drag to re-link or re-anchor ─────────────── */}
      {showEndpoints && (
        <>
          {/* Dashed preview from the fixed end to the dragged endpoint. */}
          {draftEndpoint && (
            <Line
              points={
                draftEndpoint.end === 'source'
                  ? [draftEndpoint.x, draftEndpoint.y, markerX, markerY]
                  : [srcX, srcY, draftEndpoint.x, draftEndpoint.y]
              }
              stroke="#6366f1"
              strokeWidth={2}
              dash={[8, 5]}
              lineCap="round"
              listening={false}
            />
          )}
          {([
            { end: 'source' as const, x: srcX, y: srcY, other: { x: markerX, y: markerY } },
            { end: 'target' as const, x: markerX, y: markerY, other: { x: srcX, y: srcY } },
          ]).map(({ end, x, y, other }) => {
            const live = draftEndpoint?.end === end ? draftEndpoint : null;
            return (
              <Circle
                key={`ep-${end}`}
                x={live ? live.x : x}
                y={live ? live.y : y}
                radius={6}
                fill={ENDPOINT_FILL}
                stroke={HANDLE_FILL}
                strokeWidth={2.5}
                opacity={live ? 1 : 0.9}
                draggable
                onMouseDown={(e) => { e.cancelBubble = true; }}
                onDragStart={(e) => {
                  e.cancelBubble = true;
                  setDraftEndpoint({ end, x: e.target.x(), y: e.target.y() });
                }}
                onDragMove={(e) => {
                  setDraftEndpoint({ end, x: e.target.x(), y: e.target.y() });
                }}
                onDragEnd={(e) => {
                  const dropWorld = { x: e.target.x(), y: e.target.y() };
                  setDraftEndpoint(null);
                  // Snap the Konva node back; the store update (if any) re-renders
                  // the handle at its resolved position.
                  e.target.position({ x, y });
                  onEndpointDrop?.(id, end, dropWorld, other);
                }}
              />
            );
          })}
        </>
      )}
    </Group>
  );
}
