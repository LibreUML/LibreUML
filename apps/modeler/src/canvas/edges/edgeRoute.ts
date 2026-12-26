/**
 * The path of an edge between two boxes and where its ends and labels go.
 */
import {
  selectAnchors,
  resolveLockedAnchors,
  retractAnchor,
  edgeIntersection,
  directionToAngle,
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
  let retractedTgt: Point;
  let markerAngle: number | undefined;
  // Rotation for a source-end navigability marker (tip points into the source
  // node). Mirrors markerAngle; undefined → fall back to faceToMarkerAngle(src.face).
  let srcMarkerAngle: number | undefined;

  if (useFloating) {
    // Anchors slide along each border toward the opposing node (or the nearest
    // waypoint when bent). Recalculated on every move → radial entry.
    const srcCenter = { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 };
    const tgtCenter = { x: targetBounds.x + targetBounds.width / 2, y: targetBounds.y + targetBounds.height / 2 };
    const srcAim = hasWaypoints ? effectiveWaypoints![0] : tgtCenter;
    const tgtAim = hasWaypoints ? effectiveWaypoints![effectiveWaypoints!.length - 1] : srcCenter;
    src = edgeIntersection(sourceBounds, srcCenter, srcAim, sourceShape);
    tgt = edgeIntersection(targetBounds, tgtCenter, tgtAim, targetShape);
    // Arrival direction = from the last route point toward the target anchor.
    let dx = tgt.x - tgtAim.x;
    let dy = tgt.y - tgtAim.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    markerAngle = directionToAngle(dx, dy);
    // Source marker points into the source node along the first segment.
    let sdx = src.x - srcAim.x;
    let sdy = src.y - srcAim.y;
    const slen = Math.hypot(sdx, sdy) || 1;
    sdx /= slen; sdy /= slen;
    srcMarkerAngle = directionToAngle(sdx, sdy);
    retractedTgt = retract > 0 ? { x: tgt.x - dx * retract, y: tgt.y - dy * retract } : tgt;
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
    retractedTgt = retract > 0 ? retractAnchor(tgt, retract) : tgt;
  }

  // P4 — free border anchors override the resolved endpoint(s), per side. Wins
  // over floating / locked handles. The target side recomputes its retract and
  // falls back to face-based marker rotation (anchorFromRatio assigns a face).
  if (sourceAnchor) {
    src = anchorFromRatio(sourceBounds, sourceAnchor);
  }
  if (targetAnchor) {
    tgt = anchorFromRatio(targetBounds, targetAnchor);
    retractedTgt = retract > 0 ? retractAnchor(tgt, retract) : tgt;
    markerAngle = undefined;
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

  // Phase A (edge fixed anchor): align the arrowhead with the real last
  // segment for straight / polyline bodies, where the diagonal arrival would
  // otherwise snap to the target face's cardinal angle and look distorted.
  // Orthogonal (axis-aligned final elbow) and bezier (tangent already equals
  // the face normal) keep the face-based angle, so legacy diagrams are
  // unchanged. Floating already sets markerAngle above.
  if (!useFloating && !isBezier && routing !== 'orthogonal') {
    const lastFrom = hasWaypoints
      ? effectiveWaypoints![effectiveWaypoints!.length - 1]
      : src;
    markerAngle = arrivalAngle(lastFrom, tgt) ?? markerAngle;
    // Symmetric source-side angle: from the first route point back toward src.
    const firstTo = hasWaypoints ? effectiveWaypoints![0] : tgt;
    srcMarkerAngle = arrivalAngle(firstTo, src) ?? srcMarkerAngle;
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
