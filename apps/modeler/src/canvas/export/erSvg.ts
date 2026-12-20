/**
 * erSvg.ts — exportación SVG de los elementos del diagrama ER (plan ER F14).
 *
 * Funciones puras (sin React ni Konva en tiempo de ejecución; solo medición de
 * texto vía los `compute*Layout` de las formas). Reproducen las formas Konva
 * `ErEntityShape`, `ErRelationshipShape`, `ErAttributeShape` y
 * `ErSpecializationShape`, y la rama ER de `KonvaEdge` (anclas flotantes con el
 * contorno de `nodeOutline`, glifo de pata de gallo, línea doble, etiquetas).
 *
 * Las constantes de trazo/relleno se repiten aquí porque las formas no las
 * exportan; los tamaños y la disposición salen siempre de `computeEr*Layout`
 * para que el SVG no se desvíe del lienzo.
 *
 * `diagramToSvg.ts` solo delega aquí cuando el VM es ER o la arista trae `er`,
 * así que la ruta UML queda intacta.
 */

import type { ShapeDescriptor, EdgeDescriptor } from '../types/canvas.types';
import type {
  ErEntityViewModel,
  ErRelationshipViewModel,
  ErAttributeViewModel,
  ErSpecializationViewModel,
} from '../../adapters/view-models/node.view-model';
import { resolveErColors } from '../tokens/colors';
import { computeErEntityLayout } from '../shapes/ErEntityShape';
import { computeErRelationshipLayout } from '../shapes/ErRelationshipShape';
import { computeErAttributeLayout } from '../shapes/ErAttributeShape';
import { getErSpecializationShapeSize } from '../shapes/ErSpecializationShape';
import { ER_FONT_SANS, erRowLabel } from '../shapes/erShared';
import { borderDash } from '../shapes/borderStyle';
import { crowsFootPrimitives, crowsFootDepth, type CrowsFootGlyph } from '../edges/crowsFoot';
import {
  edgeIntersection,
  selectAnchors,
  resolveLockedAnchors,
  anchorFromRatio,
  retractAnchor,
  straightRoute,
  polylineRoute,
  orthogonalPolylineRoute,
  curvedRoute,
  selfLoopPath,
  faceToMarkerAngle,
  directionToAngle,
  arrivalAngle,
  shouldFloat,
  resolveRoutingMode,
  computeLabelPositions,
  LABEL_ALONG,
  ROLE_STACK,
  type NodeBounds,
  type NodeShape,
  type AnchorPoint,
  type AnchorFace,
  type LockedHandle,
  type LabelPositions,
  type Point,
} from '../edges/geometry';
import { avoidObstacles } from '../edges/obstacleAvoidance';
import { markerRetract } from '../edges/markers';

// ─── Utilidades locales ──────────────────────────────────────────────────────

const FONT_SANS_FALLBACK = ER_FONT_SANS;

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCSSVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function getEdgeColor(): string {
  return getCSSVar('--edge-base') || '#64748b';
}

function getCanvasBg(): string {
  return getCSSVar('--canvas-base') || '#f8fafc';
}

/** Redondea a 2 decimales para no inflar el SVG con flotantes de la geometría. */
function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Atributo `stroke-dasharray` (con espacio inicial) o cadena vacía. */
function dashAttr(dash: number[] | undefined): string {
  return dash && dash.length > 0 ? ` stroke-dasharray="${dash.join(' ')}"` : '';
}

/** Rect con las dos esquinas superiores redondeadas (cornerRadius=[r,r,0,0] de Konva). */
function roundedTopPath(W: number, H: number, r: number): string {
  if (r <= 0) return `M 0,0 L ${W},0 L ${W},${H} L 0,${H} Z`;
  return `M 0,${r} A ${r},${r} 0 0,1 ${r},0 L ${W - r},0 A ${r},${r} 0 0,1 ${W},${r} L ${W},${H} L 0,${H} Z`;
}

// ─── Formas ──────────────────────────────────────────────────────────────────

const ENTITY_BORDER_W = 2;
const ENTITY_H_PAD = 12;
const ENTITY_INDENT = 14;
const REL_BORDER_W = 2;
const REL_H_PAD = 12;
const ATTR_BORDER_W = 1.5;
const SPEC_BORDER_W = 2;

export function svgErEntity(shape: ShapeDescriptor, vm: ErEntityViewModel): string {
  const colors = resolveErColors();
  const layout = computeErEntityLayout(vm);
  const { width: W, height: H } = layout;
  const border = escapeXml(vm.colorOverride ?? colors.border);
  const borderW = vm.borderWidthOverride ?? ENTITY_BORDER_W;
  const dash = dashAttr(borderDash(vm.borderStyleOverride, borderW));
  const chen = vm.notation === 'CHEN';
  // Débil: rectángulo doble en Chen, esquinas redondeadas en pata de gallo.
  const radius = !chen && vm.isWeak ? 10 : chen ? 0 : 4;
  const family = escapeXml(layout.fontFamily);
  const text = escapeXml(colors.text);

  const out: string[] = [`<g transform="translate(${shape.x},${shape.y})">`];
  out.push(
    `  <rect width="${W}" height="${H}" fill="${escapeXml(colors.bg)}" stroke="${border}"` +
    ` stroke-width="${borderW}"${dash} rx="${radius}" ry="${radius}"/>`,
  );

  if (chen) {
    if (vm.isWeak) {
      out.push(
        `  <rect x="4" y="4" width="${W - 8}" height="${H - 8}" fill="none" stroke="${border}" stroke-width="${borderW}"/>`,
      );
    }
    out.push(
      `  <text x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${layout.nameFont}" font-weight="bold" fill="${text}">${escapeXml(vm.name)}</text>`,
    );
  } else {
    out.push(
      `  <path d="${roundedTopPath(W, layout.headerH, radius)}" fill="${escapeXml(vm.colorOverride ?? colors.headerBg)}"/>`,
    );
    out.push(
      `  <text x="${W / 2}" y="${layout.headerH / 2}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${layout.nameFont}" font-weight="bold" fill="${text}">${escapeXml(vm.name)}</text>`,
    );
    out.push(
      `  <line x1="0" y1="${layout.headerH}" x2="${W}" y2="${layout.headerH}" stroke="${border}" stroke-width="${borderW}"/>`,
    );
    vm.rows.forEach((row, i) => {
      const rowY = layout.rowsY + i * layout.rowH;
      const tag = row.isKey ? 'PK' : row.isPartialKey ? 'PPK' : '';
      if (tag) {
        out.push(
          `  <text x="${ENTITY_H_PAD - 4}" y="${rowY + 2}" dominant-baseline="hanging" font-family="${family}"` +
          ` font-size="${layout.rowFont - 2}" font-weight="bold" fill="${escapeXml(colors.border)}">${tag}</text>`,
        );
      }
      const rowX = ENTITY_H_PAD + (tag ? 24 : 0) + row.depth * ENTITY_INDENT;
      out.push(
        `  <text x="${rowX}" y="${rowY + 2}" dominant-baseline="hanging" font-family="${family}"` +
        ` font-size="${layout.rowFont}" font-weight="${row.isKey ? 'bold' : 'normal'}"` +
        `${row.isKey ? ' text-decoration="underline"' : ''} fill="${escapeXml(colors.textMuted)}">${escapeXml(erRowLabel(row))}</text>`,
      );
    });
  }

  out.push('</g>');
  return out.join('\n');
}

export function svgErRelationship(shape: ShapeDescriptor, vm: ErRelationshipViewModel): string {
  const colors = resolveErColors();
  const layout = computeErRelationshipLayout(vm);
  const { width: W, height: H } = layout;
  const border = escapeXml(vm.colorOverride ?? colors.relBorder);
  const borderW = vm.borderWidthOverride ?? REL_BORDER_W;
  const dash = dashAttr(borderDash(vm.borderStyleOverride, borderW));
  const family = escapeXml(layout.fontFamily);
  const text = escapeXml(colors.text);
  const fill = escapeXml(colors.relBg);

  const out: string[] = [`<g transform="translate(${shape.x},${shape.y})">`];

  if (vm.notation === 'CHEN') {
    const diamond = `${W / 2},0 ${W},${H / 2} ${W / 2},${H} 0,${H / 2}`;
    out.push(
      `  <polygon points="${diamond}" fill="${fill}" stroke="${border}" stroke-width="${borderW}"${dash} stroke-linejoin="miter"/>`,
    );
    if (vm.isIdentifying) {
      const inset = 7;
      const k = W / H;
      const inner = `${W / 2},${inset} ${W - inset * k},${H / 2} ${W / 2},${H - inset} ${inset * k},${H / 2}`;
      out.push(`  <polygon points="${inner}" fill="none" stroke="${border}" stroke-width="${borderW}"/>`);
    }
    out.push(
      `  <text x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${layout.nameFont}" font-weight="bold" fill="${text}">${escapeXml(vm.name)}</text>`,
    );
  } else if (layout.inline) {
    if (!vm.name) {
      out.push(`  <rect width="${W}" height="${H}" rx="${H / 2}" fill="none" stroke="${border}" stroke-width="1" stroke-dasharray="4 3"/>`);
    }
    out.push(
      `  <text x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${layout.nameFont}" font-weight="bold" fill="${text}">${escapeXml(vm.name)}</text>`,
    );
  } else {
    const radius = layout.rowH === 0 ? H / 2 : 6;
    out.push(
      `  <rect width="${W}" height="${H}" fill="${fill}" stroke="${border}" stroke-width="${borderW}"${dash}` +
      ` rx="${radius}" ry="${radius}"/>`,
    );
    out.push(
      `  <text x="${W / 2}" y="${layout.headerH / 2}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${layout.nameFont}" font-weight="bold" fill="${text}">${escapeXml(vm.name)}</text>`,
    );
    if (vm.rows.length > 0) {
      out.push(
        `  <line x1="0" y1="${layout.headerH}" x2="${W}" y2="${layout.headerH}" stroke="${border}" stroke-width="${borderW}"/>`,
      );
      vm.rows.forEach((row, i) => {
        out.push(
          `  <text x="${REL_H_PAD}" y="${layout.headerH + 2 + i * layout.rowH}" dominant-baseline="hanging"` +
          ` font-family="${family}" font-size="${layout.rowFont}" fill="${escapeXml(colors.textMuted)}">${escapeXml(erRowLabel(row))}</text>`,
        );
      });
    }
  }

  out.push('</g>');
  return out.join('\n');
}

export function svgErAttribute(shape: ShapeDescriptor, vm: ErAttributeViewModel): string {
  const colors = resolveErColors();
  const layout = computeErAttributeLayout(vm);
  const { width: W, height: H } = layout;
  const border = escapeXml(vm.colorOverride ?? colors.attrBorder);
  const borderW = vm.borderWidthOverride ?? ATTR_BORDER_W;
  const dash = dashAttr(vm.isDerived ? [6, 4] : borderDash(vm.borderStyleOverride, borderW));
  const family = escapeXml(layout.fontFamily);
  const text = escapeXml(colors.text);
  const underlineY = H / 2 + layout.font / 2 + 1;
  const underlineX = (W - layout.textWidth) / 2;

  const out: string[] = [`<g transform="translate(${shape.x},${shape.y})">`];
  out.push(
    `  <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2}" ry="${H / 2}" fill="${escapeXml(colors.attrBg)}"` +
    ` stroke="${border}" stroke-width="${borderW}"${dash}/>`,
  );
  if (vm.isMultivalued) {
    out.push(
      `  <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2 - 4}" ry="${H / 2 - 4}" fill="none"` +
      ` stroke="${border}" stroke-width="${borderW}"${dash}/>`,
    );
  }
  out.push(
    `  <text x="${W / 2}" y="${H / 2}" text-anchor="middle" dominant-baseline="central" font-family="${family}"` +
    ` font-size="${layout.font}" font-weight="${vm.isKey ? 'bold' : 'normal'}" fill="${text}">${escapeXml(vm.name)}</text>`,
  );
  if (vm.isKey || vm.isPartialKey) {
    // Clave = subrayado continuo; clave parcial (sin ser clave) = discontinuo.
    const underlineDash = vm.isPartialKey && !vm.isKey ? ' stroke-dasharray="4 3"' : '';
    out.push(
      `  <line x1="${underlineX}" y1="${underlineY}" x2="${underlineX + layout.textWidth}" y2="${underlineY}"` +
      ` stroke="${text}" stroke-width="1"${underlineDash}/>`,
    );
  }
  out.push('</g>');
  return out.join('\n');
}

export function svgErSpecialization(shape: ShapeDescriptor, vm: ErSpecializationViewModel): string {
  const colors = resolveErColors();
  const { width: S } = getErSpecializationShapeSize(vm);
  const border = escapeXml(vm.colorOverride ?? colors.border);
  return [
    `<g transform="translate(${shape.x},${shape.y})">`,
    `  <circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}" fill="${escapeXml(colors.bg)}" stroke="${border}"` +
      ` stroke-width="${vm.borderWidthOverride ?? SPEC_BORDER_W}"/>`,
    `  <text x="${S / 2}" y="${S / 2}" text-anchor="middle" dominant-baseline="central" font-family="${escapeXml(FONT_SANS_FALLBACK)}"` +
      ` font-size="14" font-weight="bold" fill="${escapeXml(colors.text)}">${vm.isDisjoint ? 'd' : 'o'}</text>`,
    `</g>`,
  ].join('\n');
}

// ─── Glifo de pata de gallo ──────────────────────────────────────────────────

/**
 * Glifo de pata de gallo como grupo SVG. Recorre `crowsFootPrimitives` (la misma
 * lista que `CrowsFootMarker` dibuja en Konva): punta en (x,y), cuerpo hacia −x,
 * girado `angle` grados. Los círculos se rellenan con `bg` para tapar la arista.
 */
export function svgCrowsFoot(
  glyph: CrowsFootGlyph,
  x: number,
  y: number,
  angle: number,
  stroke: string,
  bg: string,
): string {
  const { lines, circles } = crowsFootPrimitives(glyph);
  const s = escapeXml(stroke);
  const parts = [
    ...lines.map(
      ([x1, y1, x2, y2]) =>
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" stroke-width="2" stroke-linecap="round"/>`,
    ),
    ...circles.map(
      (c) =>
        `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${escapeXml(bg)}" stroke="${s}" stroke-width="2"/>`,
    ),
  ];
  return `<g transform="translate(${r2(x)}, ${r2(y)}) rotate(${r2(angle)})">${parts.join('')}</g>`;
}

// ─── Aristas ER ──────────────────────────────────────────────────────────────

interface ErRoute {
  points: number[];
  bezier: boolean;
  tgt: Point;
  tgtFace: AnchorFace;
  src: Point;
  /** Ángulo de llegada flotante; undefined → `faceToMarkerAngle(tgtFace)`. */
  markerAngle: number | undefined;
  labels: LabelPositions;
}

function routeErEdge(
  edge: EdgeDescriptor,
  sourceBounds: NodeBounds,
  targetBounds: NodeBounds,
  sourceShape: NodeShape,
  targetShape: NodeShape,
  obstacles: NodeBounds[],
  targetAlongBase: number,
): ErRoute {
  const retract = markerRetract(edge.kind);
  const isSelfLoop = edge.sourceId === edge.targetId;

  if (isSelfLoop) {
    const loop = selfLoopPath(sourceBounds, retract);
    const srcX = sourceBounds.x + sourceBounds.width + 20;
    const srcY = sourceBounds.y;
    const tgtX = srcX;
    const tgtY = sourceBounds.y + 30;
    return {
      points: loop.points,
      bezier: true,
      tgt: { x: loop.markerX, y: loop.markerY },
      tgtFace: loop.markerFace,
      src: { x: loop.points[0]!, y: loop.points[1]! },
      markerAngle: undefined,
      labels: {
        sourceMultX: srcX + 6, sourceMultY: srcY - 14,
        sourceRoleX: srcX + 6, sourceRoleY: srcY - 14 + ROLE_STACK,
        targetMultX: tgtX + 6, targetMultY: tgtY - 14,
        targetRoleX: tgtX + 6, targetRoleY: tgtY - 14 + ROLE_STACK,
        centerX: sourceBounds.x + sourceBounds.width + 15,
        centerY: sourceBounds.y - 20,
      },
    };
  }

  const waypoints = edge.waypoints && edge.waypoints.length > 0 ? edge.waypoints : null;
  const routing = resolveRoutingMode(edge.routingMode);
  const floating = shouldFloat({
    isUseCaseDiagram: false,
    isSelfLoop: false,
    anchorLocked: edge.anchorLocked,
    routingMode: edge.routingMode,
  }) && !(edge.anchorLocked && edge.sourceHandle && edge.targetHandle);

  let src: AnchorPoint;
  let tgt: AnchorPoint;
  let retractedTgt: Point;
  let markerAngle: number | undefined;

  if (floating) {
    // Ancla flotante sobre el contorno de cada nodo (rect / elipse / rombo).
    const srcCenter = { x: sourceBounds.x + sourceBounds.width / 2, y: sourceBounds.y + sourceBounds.height / 2 };
    const tgtCenter = { x: targetBounds.x + targetBounds.width / 2, y: targetBounds.y + targetBounds.height / 2 };
    const srcAim = waypoints ? waypoints[0]! : tgtCenter;
    const tgtAim = waypoints ? waypoints[waypoints.length - 1]! : srcCenter;
    src = edgeIntersection(sourceBounds, srcCenter, srcAim, sourceShape);
    tgt = edgeIntersection(targetBounds, tgtCenter, tgtAim, targetShape);
    let dx = tgt.x - tgtAim.x;
    let dy = tgt.y - tgtAim.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    markerAngle = directionToAngle(dx, dy);
    retractedTgt = retract > 0 ? { x: tgt.x - dx * retract, y: tgt.y - dy * retract } : tgt;
  } else {
    ({ src, tgt } =
      edge.anchorLocked && edge.sourceHandle && edge.targetHandle
        ? resolveLockedAnchors(
            sourceBounds, targetBounds,
            edge.sourceHandle as LockedHandle, edge.targetHandle as LockedHandle,
          )
        : selectAnchors(sourceBounds, targetBounds));
    retractedTgt = retract > 0 ? retractAnchor(tgt, retract) : tgt;
  }

  // Anclas libres sobre el borde (P4): ganan al ancla resuelta, por extremo.
  if (edge.sourceAnchor) src = anchorFromRatio(sourceBounds, edge.sourceAnchor);
  if (edge.targetAnchor) {
    tgt = anchorFromRatio(targetBounds, edge.targetAnchor);
    retractedTgt = retract > 0 ? retractAnchor(tgt, retract) : tgt;
    markerAngle = undefined;
  }

  let points: number[];
  let bezier = false;
  if (waypoints) {
    points = routing === 'orthogonal' && !floating
      ? orthogonalPolylineRoute(src, waypoints, retractedTgt, obstacles)
      : polylineRoute(src, waypoints, retractedTgt);
  } else if (floating) {
    points = straightRoute(src, retractedTgt);
  } else if (routing === 'curved') {
    points = curvedRoute(src, retractedTgt, tgt.face);
    bezier = true;
  } else if (routing === 'straight') {
    points = straightRoute(src, retractedTgt);
  } else {
    points = avoidObstacles(src, retractedTgt, obstacles);
  }

  // Igual que KonvaEdge: en cuerpos rectos o con quiebres, el glifo sigue al último tramo.
  if (!floating && !bezier && routing !== 'orthogonal') {
    const lastFrom = waypoints ? waypoints[waypoints.length - 1]! : src;
    markerAngle = arrivalAngle(lastFrom, tgt) ?? markerAngle;
  }

  return {
    points,
    bezier,
    tgt,
    tgtFace: tgt.face,
    src,
    markerAngle,
    labels: computeLabelPositions(
      points, src.x, src.y, tgt.x, tgt.y,
      Math.max(LABEL_ALONG, retract + 16, targetAlongBase), bezier,
    ),
  };
}

/** `<polyline>` o `<path>` cúbico con el estilo de línea de la arista. */
function lineElement(
  points: number[],
  bezier: boolean,
  stroke: string,
  width: number,
  dash: number[] | undefined,
): string {
  const common =
    ` fill="none" stroke="${escapeXml(stroke)}" stroke-width="${width}"${dashAttr(dash)}` +
    ` stroke-linecap="round" stroke-linejoin="round"/>`;
  if (bezier && points.length >= 8) {
    const [x0, y0, c1x, c1y, c2x, c2y, x1, y1] = points.map(r2) as [number, number, number, number, number, number, number, number];
    return `<path d="M ${x0},${y0} C ${c1x},${c1y} ${c2x},${c2y} ${x1},${y1}"${common}`;
  }
  const pts: string[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) pts.push(`${r2(points[i]!)},${r2(points[i + 1]!)}`);
  return `<polyline points="${pts.join(' ')}"${common}`;
}

/**
 * Arista ER: línea (doble si hay participación total), glifo de pata de gallo en
 * el extremo destino y etiquetas de cardinalidad / rol. La arista derivada (conector
 * de atributo Chen) es una línea simple sin glifo ni etiquetas.
 *
 * `outlineOf` devuelve el contorno del nodo (`nodeOutlineOf` sobre su VM).
 */
export function svgErEdge(
  edge: EdgeDescriptor,
  boundsMap: Map<string, NodeBounds>,
  outlineOf: (nodeId: string) => NodeShape,
): string {
  const er = edge.er;
  if (!er) return '';
  const sourceBounds = boundsMap.get(edge.sourceId);
  const targetBounds = edge.sourceId === edge.targetId ? sourceBounds : boundsMap.get(edge.targetId);
  if (!sourceBounds || !targetBounds) return '';

  const stroke = edge.color ?? getEdgeColor();
  const bg = getCanvasBg();
  const width = edge.lineWidth ?? 2;
  const dash = edge.lineStyle ? borderDash(edge.lineStyle, width) : undefined;
  const glyph = er.derived ? null : (er.targetGlyph ?? null);

  const obstacles = [...boundsMap.entries()]
    .filter(([id]) => id !== edge.sourceId && id !== edge.targetId)
    .map(([, b]) => b);

  const route = routeErEdge(
    edge, sourceBounds, targetBounds,
    outlineOf(edge.sourceId), outlineOf(edge.targetId),
    obstacles,
    glyph ? crowsFootDepth(glyph) + 8 : 0,
  );

  const parts: string[] = [];
  const doubleLine = !er.derived && !!er.doubleLine;
  // Línea doble: trazo triple en el color de la arista y encima uno del fondo.
  parts.push(lineElement(route.points, route.bezier, stroke, doubleLine ? width * 3 : width, dash));
  if (doubleLine) parts.push(lineElement(route.points, route.bezier, bg, width, dash));

  if (glyph) {
    parts.push(svgCrowsFoot(
      glyph, route.tgt.x, route.tgt.y,
      route.markerAngle ?? faceToMarkerAngle(route.tgtFace), stroke, bg,
    ));
  }

  if (!er.derived) {
    const family = escapeXml(edge.fontFamily ?? FONT_SANS_FALLBACK);
    const size = edge.fontSize ?? 11;
    const label = (x: number, y: number, text: string, italic: boolean): string =>
      `<text x="${r2(x)}" y="${r2(y)}" text-anchor="middle" dominant-baseline="central"` +
      ` font-family="${family}" font-size="${size}"${italic ? ' font-style="italic"' : ''}` +
      ` fill="${escapeXml(getEdgeColor())}" style="paint-order:stroke" stroke="${escapeXml(bg)}"` +
      ` stroke-width="3" stroke-linejoin="round">${escapeXml(text)}</text>`;
    const lp = route.labels;
    if (edge.sourceMultiplicity) parts.push(label(lp.sourceMultX, lp.sourceMultY, edge.sourceMultiplicity, false));
    if (edge.sourceRole) parts.push(label(lp.sourceRoleX, lp.sourceRoleY, edge.sourceRole, true));
    if (edge.targetMultiplicity) parts.push(label(lp.targetMultX, lp.targetMultY, edge.targetMultiplicity, false));
    if (edge.targetRole) parts.push(label(lp.targetRoleX, lp.targetRoleY, edge.targetRole, true));
    if (edge.label) parts.push(label(lp.centerX, lp.centerY, edge.label, true));
  }

  return parts.join('\n');
}
