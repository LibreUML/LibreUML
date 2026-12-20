/**
 * erAttributeLayout.ts — radial placement of Chen attribute ovals (plan §3.3, F9).
 *
 * Pure and deterministic: no React, no Konva, no text measuring. The caller
 * passes the owner's outline and the oval sizes (e.g. from
 * `getErAttributeShapeSize`) in ABSOLUTE canvas coordinates, plus every box that
 * is already taken; positions come back RELATIVE to the owner's top-left corner,
 * because the oval ViewNode stores x/y relative to its `parentPackageId`
 * (see `getAbsolutePosition` in sharedNodeBuilders.ts).
 *
 * Algorithm (per oval, in the order given):
 *   1. A base angle: the slot's angle on a fan that starts at the top (−90°)
 *      and alternates right / left in steps of 360°/total (sub-attributes: an
 *      arc of ±60° around the owner→parent direction).
 *   2. Along that ray, the smallest distance at which the oval clears the
 *      owner's outline (rect, diamond or ellipse) by OWNER_GAP.
 *   3. If the oval would overlap an occupied box (or an oval placed earlier in
 *      this call), try ±15° up to 12 times each way; if still blocked, grow the
 *      radius by RING_STEP and repeat (3 rings, then a bounded fallback).
 */

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
/** Axis-aligned box, top-left + size, absolute canvas coordinates. */
export interface Box { x: number; y: number; width: number; height: number }
export type OutlineShape = 'rect' | 'diamond' | 'ellipse';
/** The node the ovals hang off. `shape` defaults to 'rect'. */
export interface OwnerOutline extends Box { shape?: OutlineShape }

export interface PlacementOptions {
  /**
   * Angular slot of each oval (default: its index). Lets a caller place only
   * the missing ovals of an owner while keeping the angle they would have in a
   * fresh layout.
   */
  slots?: readonly number[];
  /** Number of slots on the fan (default: number of ovals). */
  total?: number;
}

/** Clearance between the owner's outline and an oval's bounding box. */
export const ER_ATTR_OWNER_GAP = 28;
/** Minimum clearance between two ovals / an oval and any occupied box. */
export const ER_ATTR_SPACING = 10;
/** How much the radius grows when a ring is full. */
export const ER_ATTR_RING_STEP = 40;

const DEG = Math.PI / 180;
const ANGLE_STEP = 15 * DEG;
const ANGLE_TRIES = 12;
const PRIMARY_RINGS = 3;
/** Fallback rings after the 3 of the plan, so a crowded canvas still never overlaps. */
const MAX_RINGS = 24;
const SUB_FAN_HALF = 60 * DEG;

// ─── Geometry helpers ────────────────────────────────────────────────────────

export function boxCenter(b: Box): Point {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** True when the boxes overlap or are closer than `margin`. */
export function boxesOverlap(a: Box, b: Box, margin = 0): boolean {
  return (
    a.x < b.x + b.width + margin &&
    b.x < a.x + a.width + margin &&
    a.y < b.y + b.height + margin &&
    b.y < a.y + a.height + margin
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * True when `box` (already inflated by the gap) does not touch the outline.
 * For diamond and ellipse the norm is separable per axis, so the closest point
 * of the box to the outline's center is the clamped center.
 */
export function clearsOutline(box: Box, outline: OwnerOutline): boolean {
  const shape = outline.shape ?? 'rect';
  if (shape === 'rect') return !boxesOverlap(box, outline);
  const c = boxCenter(outline);
  const hw = outline.width / 2;
  const hh = outline.height / 2;
  if (hw <= 0 || hh <= 0) return !boxesOverlap(box, outline);
  const dx = Math.abs(clamp(c.x, box.x, box.x + box.width) - c.x) / hw;
  const dy = Math.abs(clamp(c.y, box.y, box.y + box.height) - c.y) / hh;
  return shape === 'diamond' ? dx + dy >= 1 : dx * dx + dy * dy >= 1;
}

function boxAt(center: Point, size: Size): Box {
  return { x: center.x - size.width / 2, y: center.y - size.height / 2, width: size.width, height: size.height };
}

function inflate(b: Box, d: number): Box {
  return { x: b.x - d, y: b.y - d, width: b.width + 2 * d, height: b.height + 2 * d };
}

/**
 * Smallest distance from the outline's center, along `angle`, at which an oval
 * of `size` clears the outline by `gap`. Monotone in t for a convex outline,
 * so a fixed-iteration bisection is exact enough and fully deterministic.
 */
function minClearDistance(outline: OwnerOutline, size: Size, angle: number, gap: number): number {
  const c = boxCenter(outline);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const clears = (t: number) => clearsOutline(inflate(boxAt({ x: c.x + t * cos, y: c.y + t * sin }, size), gap), outline);
  let lo = 0;
  let hi = 2 * (Math.max(outline.width, outline.height) / 2 + Math.max(size.width, size.height) / 2 + gap) + 1;
  if (clears(lo)) return 0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (clears(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Fan angle of slot `slot` among `total`: top first, then right/left alternately. */
export function attributeSlotAngle(slot: number, total: number): number {
  const n = Math.max(1, total);
  const step = (2 * Math.PI) / n;
  const k = Math.ceil(slot / 2);
  const sign = slot % 2 === 1 ? 1 : -1;
  return -Math.PI / 2 + sign * k * step;
}

/** Sub-attribute arc: ±60° around `outward`, evenly spread. */
export function subAttributeSlotAngle(outward: number, slot: number, total: number): number {
  if (total <= 1) return outward;
  return outward - SUB_FAN_HALF + (2 * SUB_FAN_HALF * slot) / (total - 1);
}

/** Angle deltas tried for one oval: 0, +15°, −15°, +30°, … ±180°. */
function angleDeltas(): number[] {
  const out = [0];
  for (let k = 1; k <= ANGLE_TRIES; k++) out.push(k * ANGLE_STEP, -k * ANGLE_STEP);
  return out;
}
const DELTAS = angleDeltas();

/** Core loop shared by owners and composite attributes. Returns absolute top-left points. */
function placeAround(
  anchor: OwnerOutline,
  sizes: readonly Size[],
  baseAngles: readonly number[],
  occupied: readonly Box[],
): Point[] {
  const c = boxCenter(anchor);
  const taken: Box[] = [...occupied];
  const out: Point[] = [];

  sizes.forEach((size, i) => {
    const base = baseAngles[i];
    let chosen: Box | null = null;
    let fallback: Box | null = null;
    for (let ring = 0; ring < MAX_RINGS && !chosen; ring++) {
      // The plan's 3 rings try every angle; past them only the base angle and
      // its nearest neighbours, to keep the fallback cheap.
      const deltas = ring < PRIMARY_RINGS ? DELTAS : DELTAS.slice(0, 5);
      for (const delta of deltas) {
        const angle = base + delta;
        const t = minClearDistance(anchor, size, angle, ER_ATTR_OWNER_GAP) + ring * ER_ATTR_RING_STEP;
        const candidate = roundBox(boxAt({ x: c.x + t * Math.cos(angle), y: c.y + t * Math.sin(angle) }, size));
        if (!taken.some((b) => boxesOverlap(candidate, b, ER_ATTR_SPACING))) {
          chosen = candidate;
          break;
        }
        // Base angle of the outermost ring: used only if everything is blocked.
        if (delta === 0) fallback = candidate;
      }
    }
    const box = chosen ?? fallback!;
    taken.push(box);
    out.push({ x: box.x, y: box.y });
  });
  return out;
}

/** Integer coordinates (persisted ViewNode positions); ±0.5 px is well inside the gaps. */
function roundBox(b: Box): Box {
  return { x: Math.round(b.x), y: Math.round(b.y), width: b.width, height: b.height };
}

function resolveSlots(n: number, opts?: PlacementOptions): { slots: number[]; total: number } {
  const slots = opts?.slots ? [...opts.slots] : Array.from({ length: n }, (_, i) => i);
  const total = Math.max(opts?.total ?? n, ...slots.map((s) => s + 1), 1);
  return { slots, total };
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Positions for `ovalSizes` around an entity (rect) or relationship (diamond),
 * relative to the owner's top-left. `occupied` = every other box on the canvas
 * (absolute), NOT including the owner itself — the owner is handled by its
 * outline.
 */
export function placeAttributeOvals(
  owner: OwnerOutline,
  ovalSizes: readonly Size[],
  occupied: readonly Box[] = [],
  opts?: PlacementOptions,
): Point[] {
  const { slots, total } = resolveSlots(ovalSizes.length, opts);
  const angles = slots.map((s) => attributeSlotAngle(s, total));
  return placeAround(owner, ovalSizes, angles, occupied).map((p) => ({ x: p.x - owner.x, y: p.y - owner.y }));
}

/**
 * Positions for the sub-attributes of a composite attribute, fanned (±60°)
 * around the outward direction `ownerCenter → parent oval`, relative to the
 * parent oval's top-left. `occupied` should include the owner's box.
 */
export function placeSubAttributeOvals(
  parentOval: Box,
  ownerCenter: Point,
  sizes: readonly Size[],
  occupied: readonly Box[] = [],
  opts?: PlacementOptions,
): Point[] {
  const { slots, total } = resolveSlots(sizes.length, opts);
  const pc = boxCenter(parentOval);
  const dx = pc.x - ownerCenter.x;
  const dy = pc.y - ownerCenter.y;
  const outward = dx === 0 && dy === 0 ? -Math.PI / 2 : Math.atan2(dy, dx);
  const angles = slots.map((s) => subAttributeSlotAngle(outward, s, total));
  const anchor: OwnerOutline = { ...parentOval, shape: 'ellipse' };
  return placeAround(anchor, sizes, angles, occupied).map((p) => ({ x: p.x - parentOval.x, y: p.y - parentOval.y }));
}
