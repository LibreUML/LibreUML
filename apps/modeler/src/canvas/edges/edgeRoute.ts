/**
 * The path of an edge between two boxes and where its ends and labels go.
 */
import {
  selectAnchors,
  resolveLockedAnchors,
  retractAnchor,
  edgeIntersection,
  arrivalAngle,
  curvedRoute,
  straightRoute,
  polylineRoute,
  orthogonalPolylineRoute,
  resolveRoutingMode,
  anchorFromRatio,
  selfLoopPath,
  computeLabelPositions,
  LABEL_ALONG,
  ROLE_STACK,
  type NodeBounds,
  type NodeShape,
  type LockedHandle,
  type AnchorPoint,
  type AnchorFace,
  type Point,
  type LabelPositions,
} from './geometry';
import { avoidObstacles } from './obstacleAvoidance';
import { crowsFootDepth } from './crowsFoot';
import type { KonvaEdgeProps } from './KonvaEdge';

export interface EdgeRouteInput {
  sourceBounds: NodeBounds;
  targetBounds: NodeBounds;
  isSelfLoop: boolean;
  routing: ReturnType<typeof resolveRoutingMode>;
  obstacles?: NodeBounds[];
  /** How far the line stops short of the target so its marker fits. */
  retract: number;
  anchorLocked: boolean;
  sourceHandle?: string;
  targetHandle?: string;
  sourceAnchor?: KonvaEdgeProps['sourceAnchor'];
  targetAnchor?: KonvaEdgeProps['targetAnchor'];
  floating: boolean;
  sourceShape: NodeShape;
  targetShape: NodeShape;
  effectiveWaypoints?: Point[] | null;
  erGlyph: NonNullable<KonvaEdgeProps['er']>['targetGlyph'] | null;
}

export function computeEdgeRoute({
  sourceBounds, targetBounds, isSelfLoop, routing, obstacles, retract, anchorLocked, sourceHandle,
  targetHandle, sourceAnchor, targetAnchor, floating, sourceShape, targetShape, effectiveWaypoints, erGlyph,
}: EdgeRouteInput) {
  // ── Self-loop ──────────────────────────────────────────────────────────
  if (isSelfLoop) {
    const loop = selfLoopPath(sourceBounds, retract);

    const srcX = sourceBounds.x + sourceBounds.width + 20;
    const srcY = sourceBounds.y;
    const tgtX = sourceBounds.x + sourceBounds.width + 20;
    const tgtY = sourceBounds.y + 30;

    return {
      points: loop.points,
      bezier: true,
      markerX: loop.markerX,
      markerY: loop.markerY,
      markerFace: loop.markerFace,
      markerAngle: undefined as number | undefined,
      srcX,
      srcY,
      // Self-loops never draw a source marker; placeholder face/angle.
      srcFace: 'Right' as AnchorFace,
      srcMarkerAngle: undefined as number | undefined,
      labelPositions: {
        sourceMultX: srcX + 6,
        sourceMultY: srcY - 14,
        sourceRoleX: srcX + 6,
        sourceRoleY: srcY - 14 + ROLE_STACK,
        targetMultX: tgtX + 6,
        targetMultY: tgtY - 14,
        targetRoleX: tgtX + 6,
        targetRoleY: tgtY - 14 + ROLE_STACK,
        centerX: sourceBounds.x + sourceBounds.width + 15,
        centerY: sourceBounds.y - 20,
      } satisfies LabelPositions,
    };
  }

  // ── Normal edge ────────────────────────────────────────────────────────
  const hasWaypoints = !!effectiveWaypoints && effectiveWaypoints.length > 0;
  // Floating wins over fixed handles unless the edge is explicitly locked.
  const useFloating = floating && !(anchorLocked && sourceHandle && targetHandle);

  let src: AnchorPoint;
  let tgt: AnchorPoint;

  const centerOf = (b: NodeBounds): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

  if (useFloating) {
    // Anchors slide along each border toward the opposing node (or the nearest
    // waypoint when bent). Recalculated on every move → radial entry.
    const srcCenter = centerOf(sourceBounds);
    const tgtCenter = centerOf(targetBounds);
    src = edgeIntersection(sourceBounds, srcCenter, hasWaypoints ? effectiveWaypoints![0] : tgtCenter, sourceShape);
    tgt = edgeIntersection(targetBounds, tgtCenter, hasWaypoints ? effectiveWaypoints![effectiveWaypoints!.length - 1] : srcCenter, targetShape);
  } else {
    ({ src, tgt } =
      anchorLocked && sourceHandle && targetHandle
        ? resolveLockedAnchors(
            sourceBounds,
            targetBounds,
            sourceHandle as LockedHandle,
            targetHandle as LockedHandle,
          )
        : selectAnchors(sourceBounds, targetBounds));
  }

  // P4 — free border anchors override the resolved endpoint(s), per side. Wins
  // over floating / locked handles. The stored ratio is relative to the box, so
  // on an ellipse or a diamond it is brought onto the outline.
  const freeAnchor = (b: NodeBounds, ratio: { nx: number; ny: number }, shape: NodeShape): AnchorPoint => {
    const onBox = anchorFromRatio(b, ratio);
    return shape === 'rect' ? onBox : { ...edgeIntersection(b, centerOf(b), onBox, shape), face: onBox.face };
  };
  if (sourceAnchor) src = freeAnchor(sourceBounds, sourceAnchor, sourceShape);
  if (targetAnchor) tgt = freeAnchor(targetBounds, targetAnchor, targetShape);

  // A straight or polyline body reaches each end at a slant: the markers turn
  // and the line stops short along that segment. Orthogonal and curved bodies
  // arrive square to the face, so they keep the face-based angle.
  const straightBody = useFloating || routing === 'straight' || (routing === 'curved' && hasWaypoints);
  const markerAngle = straightBody
    ? arrivalAngle(hasWaypoints ? effectiveWaypoints![effectiveWaypoints!.length - 1] : src, tgt)
    : undefined;
  const srcMarkerAngle = straightBody
    ? arrivalAngle(hasWaypoints ? effectiveWaypoints![0] : tgt, src)
    : undefined;

  let retractedTgt: Point = tgt;
  if (retract > 0) {
    if (markerAngle === undefined) {
      retractedTgt = retractAnchor(tgt, retract);
    } else {
      const radians = (markerAngle * Math.PI) / 180;
      retractedTgt = { x: tgt.x - Math.cos(radians) * retract, y: tgt.y - Math.sin(radians) * retract };
    }
  }

  let pts: number[];
  let isBezier = false;

  if (hasWaypoints) {
    // Manual waypoints. In orthogonal mode they become fixed bend anchors
    // connected by right-angle elbows that recompute as nodes move; in any
    // other mode the body is a straight polyline through the points.
    pts = routing === 'orthogonal' && !useFloating
      ? orthogonalPolylineRoute(src, effectiveWaypoints!, retractedTgt, obstacles ?? [])
      : polylineRoute(src, effectiveWaypoints!, retractedTgt);
  } else if (useFloating) {
    // Floating entry is inherently radial → straight segment, never orthogonal.
    pts = straightRoute(src, retractedTgt);
  } else {
    switch (routing) {
      case 'curved':
        pts = curvedRoute(src, retractedTgt, tgt.face);
        isBezier = true;
        break;

      case 'straight':
        pts = straightRoute(src, retractedTgt);
        break;

      case 'orthogonal':
      default:
        pts = avoidObstacles(src, retractedTgt, obstacles ?? []);
        break;
    }
  }

  // Target labels must clear the marker depth (e.g. 24px diamond for COMPOSITION,
  // or the crow's foot glyph of an ER participation).
  const targetAlong = erGlyph
    ? Math.max(LABEL_ALONG, retract + 16, crowsFootDepth(erGlyph) + 8)
    : Math.max(LABEL_ALONG, retract + 16);

  return {
    points: pts,
    bezier: isBezier,
    markerX: tgt.x,
    markerY: tgt.y,
    markerFace: tgt.face,
    markerAngle,
    srcX: src.x,
    srcY: src.y,
    srcFace: src.face,
    srcMarkerAngle,
    labelPositions: computeLabelPositions(pts, src.x, src.y, tgt.x, tgt.y, targetAlong, isBezier),
  };
}
