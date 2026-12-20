/**
 * svgRecorder.ts — a Canvas 2D context that writes SVG instead of pixels.
 *
 * Konva draws every shape through a 2D context. Handing Konva this recorder in
 * place of the real one turns whatever the canvas shows into vector markup, so
 * the SVG export is the canvas by construction: a new shape, edge or diagram
 * type exports correctly the day it can be drawn, with no second copy of its
 * geometry to keep in step (ADR-0020).
 *
 * Pure: no Konva, no DOM beyond an optional measuring canvas. It implements the
 * subset of `CanvasRenderingContext2D` that Konva's `Context` forwards to.
 *
 * Konva keeps a shape that is translucent, or shadowed with both fill and
 * stroke, in an off-screen "buffer" canvas and blits it. A `RecordingSurface`
 * stands in for that canvas too: blitting one writes its recording as a group,
 * so opacity and shadow apply to the shape as a whole, as Konva intends.
 * Anything SVG cannot express (a bitmap, a pattern) is counted in `unsupported`
 * instead of being silently dropped.
 */

export type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function isIdentity(m: Matrix): boolean {
  return m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
}

function invert(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

function sameMatrix(a: Matrix, b: Matrix): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3] && a[4] === b[4] && a[5] === b[5];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * A canvas path is transformed *as it is built*: Konva's ellipse scales, draws
 * the arc and restores the scale before it fills. So each segment keeps the
 * matrix it was made under, and the path is written out in the space the fill
 * or stroke happens in.
 */
type Seg =
  | { k: 'M' | 'L'; x: number; y: number; m: Matrix }
  | { k: 'C'; v: readonly [number, number, number, number, number, number]; m: Matrix }
  | { k: 'Q'; v: readonly [number, number, number, number]; m: Matrix }
  | { k: 'E'; cx: number; cy: number; rx: number; ry: number; rot: number; a0: number; delta: number; m: Matrix }
  | { k: 'Z' };

/** Rounds to 3 decimals and drops trailing zeros: keeps the markup short. */
function num(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return String(Math.round(v * 1000) / 1000);
}

function matrixAttr(m: Matrix): string {
  return `matrix(${m.map(num).join(' ')})`;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── Gradients ───────────────────────────────────────────────────────────────

/** What `createLinearGradient` / `createRadialGradient` hand back. */
export class RecordedGradient {
  readonly stops: Array<{ offset: number; color: string }> = [];
  readonly kind: 'linear' | 'radial';
  readonly coords: readonly number[];
  constructor(kind: 'linear' | 'radial', coords: readonly number[]) {
    this.kind = kind;
    this.coords = coords;
  }
  addColorStop(offset: number, color: string): void {
    this.stops.push({ offset, color });
  }
}

type Paint = string | RecordedGradient | unknown;

// ─── Bounding box ────────────────────────────────────────────────────────────

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

class BoxAccumulator {
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;
  add(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < this.minX) this.minX = x;
    if (y < this.minY) this.minY = y;
    if (x > this.maxX) this.maxX = x;
    if (y > this.maxY) this.maxY = y;
  }
  reset(): void {
    this.minX = this.minY = Infinity;
    this.maxX = this.maxY = -Infinity;
  }
  get box(): Box | null {
    if (this.minX === Infinity) return null;
    return { x: this.minX, y: this.minY, width: this.maxX - this.minX, height: this.maxY - this.minY };
  }
}

// ─── State ───────────────────────────────────────────────────────────────────

interface GState {
  ctm: Matrix;
  fillStyle: Paint;
  strokeStyle: Paint;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  miterLimit: number;
  dash: number[];
  dashOffset: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  globalAlpha: number;
  clipId: string | null;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
}

interface PathItem {
  kind: 'path';
  d: string;
  ctm: Matrix;
  clipId: string | null;
  alpha: number;
  fillRule: string;
  fill: string | null;
  stroke: StrokeSpec | null;
  shadow: string | null;
}

interface StrokeSpec {
  paint: string;
  width: number;
  cap: string;
  join: string;
  miter: number;
  dash: number[];
  dashOffset: number;
}

interface RawItem {
  kind: 'raw';
  svg: string;
  clipId: string | null;
}

type Item = PathItem | RawItem;

// ─── Font parsing ────────────────────────────────────────────────────────────

interface ParsedFont {
  family: string;
  size: number;
  weight: string;
  style: string;
}

/** `"italic bold 12px Inter, sans-serif"` → pieces SVG can take as attributes. */
export function parseFont(font: string): ParsedFont {
  const m = /^(.*?)(\d+(?:\.\d+)?)px\s+(.+)$/.exec(font.trim());
  if (!m) return { family: 'sans-serif', size: 10, weight: 'normal', style: 'normal' };
  const prefix = (m[1] ?? '').toLowerCase();
  const weightMatch = /\b(bold|bolder|lighter|[1-9]00)\b/.exec(prefix);
  return {
    family: (m[3] ?? 'sans-serif').trim(),
    size: Number(m[2]),
    weight: weightMatch?.[1] ?? 'normal',
    style: /\b(italic|oblique)\b/.test(prefix) ? 'italic' : 'normal',
  };
}

// ─── The recorder ────────────────────────────────────────────────────────────

export class SvgRecordingContext {
  // Public so Konva can read and write them as it would on a real context.
  fillStyle: Paint = '#000000';
  strokeStyle: Paint = '#000000';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  miterLimit = 10;
  lineDashOffset = 0;
  font = '10px sans-serif';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  direction = 'inherit';
  letterSpacing = '0px';
  globalAlpha = 1;
  globalCompositeOperation = 'source-over';
  imageSmoothingEnabled = true;
  shadowColor = 'rgba(0,0,0,0)';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;

  /** Things the recording could not express (name → how many times). */
  readonly unsupported = new Map<string, number>();

  private ctm: Matrix = IDENTITY;
  private clipId: string | null = null;
  private dash: number[] = [];
  private readonly stack: GState[] = [];
  private segs: Seg[] = [];
  /** Corners the path touches, already in device space — for the content box. */
  private pathPoints: Array<[number, number]> = [];
  private cx = 0;
  private cy = 0;
  private startX = 0;
  private startY = 0;
  private hasPoint = false;
  private readonly items: Item[] = [];
  private readonly defs: string[] = [];
  private readonly boxAcc = new BoxAccumulator();
  private idSeq = 0;
  private readonly idPrefix: string;
  private measureCtx: { font: string; measureText(t: string): { width: number } } | null | undefined;

  constructor(options: { idPrefix?: string } = {}) {
    this.idPrefix = options.idPrefix ?? '';
  }

  private nextId(kind: string): string {
    return `${this.idPrefix}${kind}${++this.idSeq}`;
  }

  // ── state stack ──

  private snapshot(): GState {
    return {
      ctm: this.ctm,
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      lineCap: this.lineCap,
      lineJoin: this.lineJoin,
      miterLimit: this.miterLimit,
      dash: this.dash,
      dashOffset: this.lineDashOffset,
      font: this.font,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
      globalAlpha: this.globalAlpha,
      clipId: this.clipId,
      shadowColor: this.shadowColor,
      shadowBlur: this.shadowBlur,
      shadowOffsetX: this.shadowOffsetX,
      shadowOffsetY: this.shadowOffsetY,
    };
  }

  save(): void {
    this.stack.push(this.snapshot());
  }

  restore(): void {
    const s = this.stack.pop();
    if (!s) return;
    this.ctm = s.ctm;
    this.fillStyle = s.fillStyle;
    this.strokeStyle = s.strokeStyle;
    this.lineWidth = s.lineWidth;
    this.lineCap = s.lineCap;
    this.lineJoin = s.lineJoin;
    this.miterLimit = s.miterLimit;
    this.dash = s.dash;
    this.lineDashOffset = s.dashOffset;
    this.font = s.font;
    this.textAlign = s.textAlign;
    this.textBaseline = s.textBaseline;
    this.globalAlpha = s.globalAlpha;
    this.clipId = s.clipId;
    this.shadowColor = s.shadowColor;
    this.shadowBlur = s.shadowBlur;
    this.shadowOffsetX = s.shadowOffsetX;
    this.shadowOffsetY = s.shadowOffsetY;
  }

  // ── transform ──

  transform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.ctm = multiply(this.ctm, [a, b, c, d, e, f]);
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.ctm = [a, b, c, d, e, f];
  }
  resetTransform(): void {
    this.ctm = IDENTITY;
  }
  translate(x: number, y: number): void {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x: number, y: number): void {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.transform(cos, sin, -sin, cos, 0, 0);
  }

  // ── line dash ──

  setLineDash(segments: number[]): void {
    this.dash = segments.length % 2 === 1 ? [...segments, ...segments] : [...segments];
  }
  getLineDash(): number[] {
    return [...this.dash];
  }

  // ── path construction ──

  private point(x: number, y: number): void {
    this.pathPoints.push(apply(this.ctm, x, y));
  }

  beginPath(): void {
    this.segs = [];
    this.pathPoints = [];
    this.hasPoint = false;
  }

  moveTo(x: number, y: number): void {
    this.segs.push({ k: 'M', x, y, m: this.ctm });
    this.point(x, y);
    this.cx = this.startX = x;
    this.cy = this.startY = y;
    this.hasPoint = true;
  }

  lineTo(x: number, y: number): void {
    if (!this.hasPoint) {
      this.moveTo(x, y);
      return;
    }
    this.segs.push({ k: 'L', x, y, m: this.ctm });
    this.point(x, y);
    this.cx = x;
    this.cy = y;
  }

  closePath(): void {
    if (!this.hasPoint) return;
    // Closing a closed subpath is a no-op in canvas (Konva closes after `rect`).
    if (this.segs[this.segs.length - 1]?.k !== 'Z') this.segs.push({ k: 'Z' });
    this.cx = this.startX;
    this.cy = this.startY;
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    if (!this.hasPoint) this.moveTo(c1x, c1y);
    this.segs.push({ k: 'C', v: [c1x, c1y, c2x, c2y, x, y], m: this.ctm });
    this.point(c1x, c1y);
    this.point(c2x, c2y);
    this.point(x, y);
    this.cx = x;
    this.cy = y;
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    if (!this.hasPoint) this.moveTo(cx, cy);
    this.segs.push({ k: 'Q', v: [cx, cy, x, y], m: this.ctm });
    this.point(cx, cy);
    this.point(x, y);
    this.cx = x;
    this.cy = y;
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
    // After a closed rect the current point is its origin, as in canvas. SVG's
    // `Z` already leaves it there, so nothing more is written.
    this.cx = this.startX = x;
    this.cy = this.startY = y;
  }

  roundRect(x: number, y: number, w: number, h: number, radii?: number | number[]): void {
    const list = (Array.isArray(radii) ? radii : [radii ?? 0]).map((v) => Math.max(0, Number(v) || 0));
    const [tl, tr, br, bl] =
      list.length === 1 ? [list[0]!, list[0]!, list[0]!, list[0]!]
      : list.length === 2 ? [list[0]!, list[1]!, list[0]!, list[1]!]
      : list.length === 3 ? [list[0]!, list[1]!, list[2]!, list[1]!]
      : [list[0]!, list[1]!, list[2]!, list[3]!];
    const H = Math.PI / 2;
    this.moveTo(x + tl, y);
    this.lineTo(x + w - tr, y);
    if (tr > 0) this.arc(x + w - tr, y + tr, tr, -H, 0);
    this.lineTo(x + w, y + h - br);
    if (br > 0) this.arc(x + w - br, y + h - br, br, 0, H);
    this.lineTo(x + bl, y + h);
    if (bl > 0) this.arc(x + bl, y + h - bl, bl, H, Math.PI);
    this.lineTo(x, y + tl);
    if (tl > 0) this.arc(x + tl, y + tl, tl, Math.PI, Math.PI + H);
    this.closePath();
  }

  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    this.ellipse(x, y, r, r, 0, a0, a1, ccw);
  }

  ellipse(
    x: number, y: number, rx: number, ry: number, rotation: number,
    a0: number, a1: number, ccw = false,
  ): void {
    const TAU = Math.PI * 2;
    let delta = a1 - a0;
    if (!ccw && delta < 0) delta = ((delta % TAU) + TAU) % TAU;
    else if (ccw && delta > 0) delta = -(((-delta % TAU) + TAU) % TAU);
    if (delta >= TAU) delta = TAU;
    if (delta <= -TAU) delta = -TAU;

    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);
    const [sx, sy] = ellipsePoint(x, y, rx, ry, rotation, a0);
    if (this.hasPoint) this.lineTo(sx, sy);
    else this.moveTo(sx, sy);

    // Bounding box of the whole ellipse (conservative for a partial arc).
    const halfW = Math.hypot(rx * cosR, ry * sinR);
    const halfH = Math.hypot(rx * sinR, ry * cosR);
    for (const [px, py] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      this.point(x + px * halfW, y + py * halfH);
    }

    this.segs.push({ k: 'E', cx: x, cy: y, rx, ry, rot: rotation, a0, delta, m: this.ctm });
    const [ex, ey] = ellipsePoint(x, y, rx, ry, rotation, a0 + delta);
    this.cx = ex;
    this.cy = ey;
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void {
    if (!this.hasPoint) this.moveTo(x1, y1);
    const v0x = this.cx - x1;
    const v0y = this.cy - y1;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const len0 = Math.hypot(v0x, v0y);
    const len2 = Math.hypot(v2x, v2y);
    const cross = v0x * v2y - v0y * v2x;
    if (r <= 0 || len0 === 0 || len2 === 0 || Math.abs(cross) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }
    const cosA = (v0x * v2x + v0y * v2y) / (len0 * len2);
    const half = Math.acos(Math.max(-1, Math.min(1, cosA))) / 2;
    const d = r / Math.tan(half);
    // The arc's centre sits on the bisector of the corner.
    const bx = v0x / len0 + v2x / len2;
    const by = v0y / len0 + v2y / len2;
    const bl = Math.hypot(bx, by);
    const dist = r / Math.sin(half);
    const ccx = x1 + (bx / bl) * dist;
    const ccy = y1 + (by / bl) * dist;
    const t0x = x1 + (v0x / len0) * d;
    const t0y = y1 + (v0y / len0) * d;
    const t2x = x1 + (v2x / len2) * d;
    const t2y = y1 + (v2y / len2) * d;
    this.arc(ccx, ccy, r, Math.atan2(t0y - ccy, t0x - ccx), Math.atan2(t2y - ccy, t2x - ccx), cross > 0);
  }

  /** The path as SVG data, written in the space whose matrix is `target`. */
  private pathData(target: Matrix): string | null {
    const inv = invert(target);
    if (!inv) return null;
    const out: string[] = [];
    for (const seg of this.segs) {
      if (seg.k === 'Z') {
        out.push('Z');
        continue;
      }
      const same = sameMatrix(seg.m, target);
      const t: Matrix = same ? IDENTITY : multiply(inv, seg.m);
      const p = (x: number, y: number): string => {
        const [px, py] = same ? [x, y] : apply(t, x, y);
        return `${num(px)} ${num(py)}`;
      };
      switch (seg.k) {
        case 'M': out.push(`M${p(seg.x, seg.y)}`); break;
        case 'L': out.push(`L${p(seg.x, seg.y)}`); break;
        case 'C': out.push(`C${p(seg.v[0], seg.v[1])} ${p(seg.v[2], seg.v[3])} ${p(seg.v[4], seg.v[5])}`); break;
        case 'Q': out.push(`Q${p(seg.v[0], seg.v[1])} ${p(seg.v[2], seg.v[3])}`); break;
        case 'E': out.push(...ellipseData(seg, same ? null : t)); break;
      }
    }
    return out.join('');
  }

  // ── painting ──

  private resolvePaint(paint: Paint): string | null {
    if (paint instanceof RecordedGradient) return this.gradientRef(paint);
    if (typeof paint !== 'string') {
      this.mark('pattern');
      return null;
    }
    const v = paint.trim();
    if (v === '' || v === 'transparent') return null;
    return v;
  }

  private gradientRef(g: RecordedGradient): string {
    const id = this.nextId('g');
    const stops = g.stops
      .map((s) => `<stop offset="${num(s.offset)}" stop-color="${escapeXml(s.color)}"/>`)
      .join('');
    const c = g.coords.map(num);
    const tf = isIdentity(this.ctm) ? '' : ` gradientTransform="${matrixAttr(this.ctm)}"`;
    this.defs.push(
      g.kind === 'linear'
        ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${c[0]}" y1="${c[1]}" x2="${c[2]}" y2="${c[3]}"${tf}>${stops}</linearGradient>`
        : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" fx="${c[0]}" fy="${c[1]}" fr="${c[2]}" cx="${c[3]}" cy="${c[4]}" r="${c[5]}"${tf}>${stops}</radialGradient>`,
    );
    return `url(#${id})`;
  }

  private shadowRef(): string | null {
    const color = this.shadowColor;
    if (!color || /^rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(color) || color === 'transparent') return null;
    if (this.shadowBlur === 0 && this.shadowOffsetX === 0 && this.shadowOffsetY === 0) return null;
    const id = this.nextId('s');
    // Canvas blur is about twice the Gaussian deviation.
    this.defs.push(
      `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">` +
      `<feDropShadow dx="${num(this.shadowOffsetX)}" dy="${num(this.shadowOffsetY)}" ` +
      `stdDeviation="${num(this.shadowBlur / 2)}" flood-color="${escapeXml(color)}"/></filter>`,
    );
    return `url(#${id})`;
  }

  private mark(what: string): void {
    this.unsupported.set(what, (this.unsupported.get(what) ?? 0) + 1);
  }

  /** Grows the content box by the current path (already in device space). */
  private growBox(withStroke: boolean, ctm: Matrix = this.ctm): void {
    const pad = withStroke ? this.lineWidth / 2 : 0;
    const s = Math.max(Math.hypot(ctm[0], ctm[1]), Math.hypot(ctm[2], ctm[3]));
    for (const [dx, dy] of this.pathPoints) {
      this.boxAcc.add(dx - pad * s, dy - pad * s);
      this.boxAcc.add(dx + pad * s, dy + pad * s);
    }
  }

  fill(rule?: string | unknown): void {
    const d = this.segs.length > 0 ? this.pathData(this.ctm) : null;
    if (!d) return;
    const paint = this.resolvePaint(this.fillStyle);
    if (!paint) return;
    this.growBox(false);
    this.items.push({
      kind: 'path',
      d,
      ctm: this.ctm,
      clipId: this.clipId,
      alpha: this.globalAlpha,
      fillRule: rule === 'evenodd' ? 'evenodd' : 'nonzero',
      fill: paint,
      stroke: null,
      shadow: this.shadowRef(),
    });
  }

  stroke(): void {
    const d = this.segs.length > 0 ? this.pathData(this.ctm) : null;
    if (!d) return;
    const paint = this.resolvePaint(this.strokeStyle);
    if (!paint || this.lineWidth <= 0) return;
    this.growBox(true);
    const spec: StrokeSpec = {
      paint,
      width: this.lineWidth,
      cap: this.lineCap,
      join: this.lineJoin,
      miter: this.miterLimit,
      dash: this.dash,
      dashOffset: this.lineDashOffset,
    };
    // Konva fills, then strokes, the same path. One element keeps a shadow and
    // an opacity from being applied twice.
    const last = this.items[this.items.length - 1];
    if (
      last && last.kind === 'path' && last.stroke === null && last.d === d &&
      last.clipId === this.clipId && last.alpha === this.globalAlpha &&
      sameMatrix(last.ctm, this.ctm)
    ) {
      last.stroke = spec;
      return;
    }
    this.items.push({
      kind: 'path',
      d,
      ctm: this.ctm,
      clipId: this.clipId,
      alpha: this.globalAlpha,
      fillRule: 'nonzero',
      fill: null,
      stroke: spec,
      shadow: this.shadowRef(),
    });
  }

  /** Runs `fn` on a scratch path, leaving the caller's path as it was. */
  private withScratchPath(fn: () => void): void {
    const saved = {
      segs: this.segs, points: this.pathPoints, has: this.hasPoint,
      cx: this.cx, cy: this.cy, sx: this.startX, sy: this.startY,
    };
    this.beginPath();
    try {
      fn();
    } finally {
      this.segs = saved.segs;
      this.pathPoints = saved.points;
      this.hasPoint = saved.has;
      this.cx = saved.cx;
      this.cy = saved.cy;
      this.startX = saved.sx;
      this.startY = saved.sy;
    }
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    this.withScratchPath(() => {
      this.rect(x, y, w, h);
      this.fill();
    });
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    this.withScratchPath(() => {
      this.rect(x, y, w, h);
      this.stroke();
    });
  }

  clearRect(): void {
    /* The recording starts blank: there is nothing to erase. */
  }

  clip(rule?: string | unknown): void {
    const d = this.segs.length > 0 ? this.pathData(this.ctm) : null;
    if (!d) return;
    const id = this.nextId('c');
    const tf = isIdentity(this.ctm) ? '' : ` transform="${matrixAttr(this.ctm)}"`;
    const inherit = this.clipId ? ` clip-path="url(#${this.clipId})"` : '';
    const ruleAttr = rule === 'evenodd' ? ' clip-rule="evenodd"' : '';
    this.defs.push(`<clipPath id="${id}"${inherit}><path d="${d}"${tf}${ruleAttr}/></clipPath>`);
    this.clipId = id;
  }

  // ── text ──

  private measurer(): { font: string; measureText(t: string): { width: number } } | null {
    if (this.measureCtx !== undefined) return this.measureCtx;
    this.measureCtx = null;
    try {
      if (typeof document !== 'undefined') {
        const c = document.createElement('canvas').getContext('2d');
        if (c && c !== (this as unknown)) this.measureCtx = c;
      }
    } catch {
      this.measureCtx = null;
    }
    return this.measureCtx;
  }

  measureText(text: string): { width: number } {
    const f = parseFont(this.font);
    const m = this.measurer();
    if (m) {
      m.font = this.font;
      const w = m.measureText(text).width;
      if (Number.isFinite(w) && w > 0) return { width: w };
    }
    // No canvas to ask (a test environment): an average glyph width.
    return { width: text.length * f.size * 0.55 };
  }

  fillText(text: string, x: number, y: number): void {
    this.text(text, x, y, false);
  }

  strokeText(text: string, x: number, y: number): void {
    this.text(text, x, y, true);
  }

  private text(text: string, x: number, y: number, stroked: boolean): void {
    if (text === '') return;
    const paint = this.resolvePaint(stroked ? this.strokeStyle : this.fillStyle);
    if (!paint) return;
    const f = parseFont(this.font);
    const width = this.measureText(text).width;
    const left = this.textAlign === 'center' ? x - width / 2 : this.textAlign === 'right' || this.textAlign === 'end' ? x - width : x;
    const top = y - f.size * (this.textBaseline === 'middle' ? 0.5 : this.textBaseline === 'top' || this.textBaseline === 'hanging' ? 0 : this.textBaseline === 'bottom' ? 1 : 0.8);
    const savedPath = this.pathPoints;
    this.pathPoints = [
      apply(this.ctm, left, top), apply(this.ctm, left + width, top),
      apply(this.ctm, left, top + f.size), apply(this.ctm, left + width, top + f.size),
    ];
    this.growBox(false);
    this.pathPoints = savedPath;

    const anchor = this.textAlign === 'center' ? 'middle' : this.textAlign === 'right' || this.textAlign === 'end' ? 'end' : 'start';
    const baseline =
      this.textBaseline === 'middle' ? ' dominant-baseline="central"'
      : this.textBaseline === 'top' || this.textBaseline === 'hanging' ? ' dominant-baseline="hanging"'
      : this.textBaseline === 'bottom' ? ' dominant-baseline="text-after-edge"'
      : '';
    const tf = isIdentity(this.ctm) ? '' : ` transform="${matrixAttr(this.ctm)}"`;
    const alpha = this.globalAlpha !== 1 ? ` opacity="${num(this.globalAlpha)}"` : '';
    const shadow = this.shadowRef();
    const filter = shadow ? ` filter="${shadow}"` : '';
    const paintAttr = stroked
      ? `fill="none" stroke="${escapeXml(paint)}" stroke-width="${num(this.lineWidth)}"`
      : `fill="${escapeXml(paint)}"`;
    const weight = f.weight !== 'normal' ? ` font-weight="${f.weight}"` : '';
    const style = f.style !== 'normal' ? ` font-style="${f.style}"` : '';
    this.items.push({
      kind: 'raw',
      clipId: this.clipId,
      svg:
        `<text x="${num(x)}" y="${num(y)}"${tf} font-family="${escapeXml(f.family)}" font-size="${num(f.size)}"` +
        `${weight}${style} text-anchor="${anchor}"${baseline} ${paintAttr}${alpha}${filter}` +
        ` xml:space="preserve">${escapeXml(text)}</text>`,
    });
  }

  // ── things a recording cannot express ──

  /**
   * Konva blits a shape it drew into a buffer. When the source is one of our
   * surfaces, its recording becomes a group carrying the opacity and shadow in
   * force here; any other image cannot be vectorised.
   */
  drawImage(source?: unknown, dx = 0, dy = 0): void {
    if (!(source instanceof RecordingSurface)) {
      this.mark('drawImage');
      return;
    }
    const taken = source.recorder.take();
    if (!taken.body) return;
    for (const d of taken.defs) this.defs.push(d);
    if (taken.box) {
      const { x, y, width, height } = taken.box;
      for (const [px, py] of [[x, y], [x + width, y], [x, y + height], [x + width, y + height]] as const) {
        this.boxAcc.add(px + dx, py + dy);
      }
    }
    const moved = multiply(this.ctm, [1, 0, 0, 1, dx, dy]);
    const tf = isIdentity(moved) ? '' : ` transform="${matrixAttr(moved)}"`;
    const alpha = this.globalAlpha !== 1 ? ` opacity="${num(this.globalAlpha)}"` : '';
    const shadow = this.shadowRef();
    const filter = shadow ? ` filter="${shadow}"` : '';
    this.items.push({
      kind: 'raw',
      clipId: this.clipId,
      svg: `<g${tf}${alpha}${filter}>\n${taken.body}\n</g>`,
    });
  }
  createPattern(): null {
    this.mark('pattern');
    return null;
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): RecordedGradient {
    return new RecordedGradient('linear', [x0, y0, x1, y1]);
  }
  createRadialGradient(
    x0: number, y0: number, r0: number, x1: number, y1: number, r1: number,
  ): RecordedGradient {
    return new RecordedGradient('radial', [x0, y0, r0, x1, y1, r1]);
  }
  getImageData(): never {
    throw new Error('getImageData is not available on an SVG recording');
  }
  putImageData(): void {
    this.mark('putImageData');
  }
  createImageData(): never {
    throw new Error('createImageData is not available on an SVG recording');
  }
  isPointInPath(): boolean {
    return false;
  }

  // ── output ──

  /** Painted area in device space, strokes and text included. Null if nothing was painted. */
  get contentBox(): Box | null {
    return this.boxAcc.box;
  }

  /** The markup for everything recorded: elements, grouped by clip, in order. */
  toBody(): string {
    const out: string[] = [];
    let openClip: string | null = null;
    for (const item of this.items) {
      if (item.clipId !== openClip) {
        if (openClip) out.push('</g>');
        if (item.clipId) out.push(`<g clip-path="url(#${item.clipId})">`);
        openClip = item.clipId;
      }
      out.push(item.kind === 'raw' ? item.svg : pathElement(item));
    }
    if (openClip) out.push('</g>');
    return out.join('\n');
  }

  /** What assigning a canvas its width does: blank bitmap, default state, identity transform. */
  reset(): void {
    this.ctm = IDENTITY;
    this.stack.length = 0;
    this.clipId = null;
    this.dash = [];
    this.fillStyle = '#000000';
    this.strokeStyle = '#000000';
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.lineJoin = 'miter';
    this.miterLimit = 10;
    this.lineDashOffset = 0;
    this.font = '10px sans-serif';
    this.textAlign = 'start';
    this.textBaseline = 'alphabetic';
    this.globalAlpha = 1;
    this.shadowColor = 'rgba(0,0,0,0)';
    this.shadowBlur = this.shadowOffsetX = this.shadowOffsetY = 0;
    this.beginPath();
    this.items.length = 0;
    this.defs.length = 0;
    this.boxAcc.reset();
  }

  /** Hands over what has been recorded and starts afresh (a buffer is emptied each use). */
  take(): { body: string; defs: string[]; box: Box | null } {
    const out = { body: this.toBody(), defs: [...this.defs], box: this.boxAcc.box };
    this.items.length = 0;
    this.defs.length = 0;
    this.boxAcc.reset();
    return out;
  }

  /** `<defs>` for gradients, clip paths and filters, or '' when none were needed. */
  toDefs(): string {
    return this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '';
  }
}

function pathElement(p: PathItem): string {
  const attrs: string[] = [`d="${p.d}"`];
  if (!isIdentity(p.ctm)) attrs.push(`transform="${matrixAttr(p.ctm)}"`);
  attrs.push(p.fill ? `fill="${escapeXml(p.fill)}"` : 'fill="none"');
  if (p.fill && p.fillRule === 'evenodd') attrs.push('fill-rule="evenodd"');
  if (p.stroke) {
    const s = p.stroke;
    attrs.push(`stroke="${escapeXml(s.paint)}"`, `stroke-width="${num(s.width)}"`);
    if (s.cap !== 'butt') attrs.push(`stroke-linecap="${s.cap}"`);
    if (s.join !== 'miter') attrs.push(`stroke-linejoin="${s.join}"`);
    else if (s.miter !== 10) attrs.push(`stroke-miterlimit="${num(s.miter)}"`);
    if (s.dash.length > 0) {
      attrs.push(`stroke-dasharray="${s.dash.map(num).join(' ')}"`);
      if (s.dashOffset) attrs.push(`stroke-dashoffset="${num(s.dashOffset)}"`);
    }
  }
  if (p.alpha !== 1) attrs.push(`opacity="${num(p.alpha)}"`);
  if (p.shadow) attrs.push(`filter="${p.shadow}"`);
  return `<path ${attrs.join(' ')}/>`;
}


/** A point on an ellipse, rotated about its centre. */
function ellipsePoint(
  cx: number, cy: number, rx: number, ry: number, rot: number, t: number,
): [number, number] {
  const px = rx * Math.cos(t);
  const py = ry * Math.sin(t);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return [cx + px * cos - py * sin, cy + px * sin + py * cos];
}

/**
 * SVG for an elliptical arc. Under the matrix it was drawn with, one `A` command
 * does it. Drawn under a different matrix than the path is written in (Konva's
 * ellipse is built under a scale), the arc becomes cubic curves, which any
 * affine map carries exactly.
 */
function ellipseData(
  seg: Extract<Seg, { k: 'E' }>,
  via: Matrix | null,
): string[] {
  const { cx, cy, rx, ry, rot, a0, delta } = seg;
  const TAU = Math.PI * 2;
  const out: string[] = [];
  const map = (x: number, y: number): string => {
    const [px, py] = via ? apply(via, x, y) : [x, y];
    return `${num(px)} ${num(py)}`;
  };

  if (!via) {
    const sweep = delta > 0 ? 1 : 0;
    const rotDeg = (rot * 180) / Math.PI;
    const arcTo = (t: number, large: number): void => {
      const [ex, ey] = ellipsePoint(cx, cy, rx, ry, rot, t);
      out.push(`A${num(rx)} ${num(ry)} ${num(rotDeg)} ${large} ${sweep} ${num(ex)} ${num(ey)}`);
    };
    if (Math.abs(delta) >= TAU - 1e-9) {
      // SVG cannot draw one arc whose ends coincide: split a full ellipse in two.
      arcTo(a0 + delta / 2, 1);
      arcTo(a0 + delta, 1);
    } else {
      arcTo(a0 + delta, Math.abs(delta) > Math.PI ? 1 : 0);
    }
    return out;
  }

  // Cubic approximation, at most a quarter turn per piece.
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (t: number): [number, number] => ellipsePoint(cx, cy, rx, ry, rot, t);
  const deriv = (t: number): [number, number] => {
    const dx = -rx * Math.sin(t);
    const dy = ry * Math.cos(t);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return [dx * cos - dy * sin, dx * sin + dy * cos];
  };
  for (let i = 0; i < pieces; i++) {
    const t0 = a0 + i * step;
    const t1 = t0 + step;
    const [p0x, p0y] = at(t0);
    const [p1x, p1y] = at(t1);
    const [d0x, d0y] = deriv(t0);
    const [d1x, d1y] = deriv(t1);
    out.push(
      `C${map(p0x + k * d0x, p0y + k * d0y)} ${map(p1x - k * d1x, p1y - k * d1y)} ${map(p1x, p1y)}`,
    );
  }
  return out;
}


/**
 * What Konva sees as a canvas element. Konva builds its canvases through
 * `Konva.Util.createCanvasElement` — the hook its own non-browser builds use —
 * so handing back a surface instead of an `HTMLCanvasElement` is enough for
 * everything Konva paints to land in `recorder`.
 */
export class RecordingSurface {
  private w = 0;
  private h = 0;
  readonly style: Record<string, string> = {};
  readonly recorder: SvgRecordingContext;

  constructor(idPrefix: string) {
    this.recorder = new SvgRecordingContext({ idPrefix });
  }

  /** As on a real canvas, resizing wipes the bitmap and resets the context. */
  get width(): number {
    return this.w;
  }
  set width(value: number) {
    this.w = value;
    this.recorder.reset();
  }
  get height(): number {
    return this.h;
  }
  set height(value: number) {
    this.h = value;
    this.recorder.reset();
  }

  getContext(): SvgRecordingContext {
    return this.recorder;
  }
}
