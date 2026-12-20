/**
 * erReconcile.ts — keeps the Chen attribute ovals of an ER view in step with
 * the model (plan C5 / §3.3, F9).
 *
 * `reconcileErView` is PURE and IDEMPOTENT: it never mutates its inputs and
 * returns only what has to change; applying the result and calling it again
 * yields an empty result. It never moves an oval that is already correctly
 * linked to its owner.
 *
 * An oval is "correctly linked" when its ViewNode's `parentPackageId` points at
 * a ViewNode of the attribute's owner (entity, relationship, or — for a
 * sub-attribute — the composite attribute's oval). Ownership comes from the
 * single source of truth, `owner.attributeIds` (buildErAttributeOwnerIndex).
 */
import type {
  DiagramView,
  ErNotation,
  IRErAttribute,
  IRErEntity,
  IRErRelationship,
  SemanticModel,
  ViewNode,
} from '../../../../core/domain/vfs/vfs.types';
import { buildErAttributeOwnerIndex } from '../../../../store/erModelOps';
import {
  boxCenter,
  placeAttributeOvals,
  placeSubAttributeOvals,
  type Box,
  type Point,
  type Size,
} from '../../../../canvas/engine/erAttributeLayout';
import { getErAttributeShapeSize } from '../../../../canvas/shapes/ErAttributeShape';
import { getErEntityShapeSize } from '../../../../canvas/shapes/ErEntityShape';
import { getErRelationshipShapeSize } from '../../../../canvas/shapes/ErRelationshipShape';
import { getErSpecializationShapeSize } from '../../../../canvas/shapes/ErSpecializationShape';
import { buildErRows } from './erProjection';

// ─── Sizes ───────────────────────────────────────────────────────────────────

/** Node sizes as the canvas draws them. Injectable so tests and callers stay pure. */
export interface ErSizeMeasurer {
  entity(e: IRErEntity, vn: ViewNode | undefined, notation: ErNotation, model: SemanticModel): Size;
  relationship(r: IRErRelationship, vn: ViewNode | undefined, notation: ErNotation, model: SemanticModel): Size;
  attribute(a: IRErAttribute, vn: ViewNode | undefined): Size;
}

const NOTE_FALLBACK: Size = { width: 224, height: 120 };

const styleOf = (vn: ViewNode | undefined) => ({
  fontFamilyOverride: vn?.fontFamily,
  fontSizeOverride: vn?.fontSize,
});

/** Text measuring needs a 2D canvas; where there is none (jsdom) fall back to an estimate. */
function safeSize(measure: () => Size, estimate: () => Size): Size {
  try {
    const s = measure();
    if (Number.isFinite(s.width) && Number.isFinite(s.height) && s.width > 0 && s.height > 0) return s;
  } catch {
    // no canvas context: estimate below
  }
  return estimate();
}

const scaleOf = (vn: ViewNode | undefined) => (vn?.fontSize ?? 13) / 13;

/** Default measurer: the shapes' own size functions (same numbers the canvas uses). */
export const defaultErSizeMeasurer: ErSizeMeasurer = {
  entity: (e, vn, notation, model) =>
    safeSize(
      () =>
        getErEntityShapeSize({
          __brand: 'erEntity', id: vn?.id ?? e.id, domainId: e.id, name: e.name, notation,
          isWeak: !!e.isWeak, rows: notation === 'CROWS_FOOT' ? buildErRows(model, e.attributeIds) : [],
          ...styleOf(vn),
        }),
      () => ({ width: Math.max(140, e.name.length * 8 + 32), height: 56 * scaleOf(vn) }),
    ),
  relationship: (r, vn, notation, model) =>
    safeSize(
      () =>
        getErRelationshipShapeSize({
          __brand: 'erRelationship', id: vn?.id ?? r.id, domainId: r.id, name: r.name, notation,
          isIdentifying: !!r.isIdentifying,
          rows: notation === 'CROWS_FOOT' ? buildErRows(model, r.attributeIds) : [],
          participantCount: 0, ...styleOf(vn),
        }),
      () =>
        notation === 'CHEN'
          ? { width: Math.max(130, r.name.length * 7 * 1.8 + 24), height: 72 * scaleOf(vn) }
          : { width: Math.max(80, r.name.length * 7 + 24), height: 26 * scaleOf(vn) },
    ),
  attribute: (a, vn) =>
    safeSize(
      () =>
        getErAttributeShapeSize({
          __brand: 'erAttribute', id: vn?.id ?? a.id, domainId: a.id, name: a.name,
          isKey: !!a.isKey, isPartialKey: !!a.isPartialKey,
          isMultivalued: !!a.isMultivalued, isDerived: !!a.isDerived, ...styleOf(vn),
        }),
      () => ({ width: Math.max(112, a.name.length * 7 * 1.35 + 24), height: 40 * scaleOf(vn) }),
    ),
};

// ─── View analysis (shared by reconcile, addErAttribute, createBinaryErRelationship) ─

export interface ErViewAnalysis {
  model: SemanticModel;
  view: DiagramView;
  notation: ErNotation;
  measure: ErSizeMeasurer;
  byId: Map<string, ViewNode>;
  ownerIndex: Map<string, string>;
  /** Absolute boxes of every node that is drawn in `notation`. */
  boxes: Map<string, Box>;
  /** Attribute ViewNodes that are correctly linked to an owner ViewNode. */
  linked: Set<string>;
}

const isErOwnerElement = (model: SemanticModel, id: string) =>
  !!(model.erEntities?.[id] || model.erRelationships?.[id]);

const isErElement = (model: SemanticModel, id: string) =>
  !!(model.erEntities?.[id] || model.erRelationships?.[id] || model.erAttributes?.[id] || model.erSpecializations?.[id]);

function absolutePosition(vn: ViewNode, byId: Map<string, ViewNode>): Point {
  let x = vn.x;
  let y = vn.y;
  const seen = new Set([vn.id]);
  let parentId = vn.parentPackageId;
  while (parentId) {
    const parent = byId.get(parentId);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    x += parent.x;
    y += parent.y;
    parentId = parent.parentPackageId;
  }
  return { x, y };
}

function sizeOf(a: Pick<ErViewAnalysis, 'model' | 'notation' | 'measure'>, vn: ViewNode): Size | null {
  if (vn.width && vn.height) return { width: vn.width, height: vn.height };
  const { model, notation, measure } = a;
  const id = vn.elementId;
  if (!id) return { width: vn.width ?? NOTE_FALLBACK.width, height: vn.height ?? NOTE_FALLBACK.height };
  if (model.erEntities?.[id]) return measure.entity(model.erEntities[id], vn, notation, model);
  if (model.erRelationships?.[id]) return measure.relationship(model.erRelationships[id], vn, notation, model);
  if (model.erAttributes?.[id]) return measure.attribute(model.erAttributes[id], vn);
  if (model.erSpecializations?.[id]) {
    return getErSpecializationShapeSize({
      __brand: 'erSpecialization', id: vn.id, domainId: id,
      isDisjoint: model.erSpecializations[id].isDisjoint, isTotal: model.erSpecializations[id].isTotal,
    });
  }
  return null; // unknown element: not drawn
}

export function analyzeErView(
  model: SemanticModel,
  view: DiagramView,
  notation: ErNotation,
  measure: ErSizeMeasurer = defaultErSizeMeasurer,
): ErViewAnalysis {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const ownerIndex = buildErAttributeOwnerIndex(model);
  const linked = new Set<string>();
  for (const vn of view.nodes) {
    if (!model.erAttributes?.[vn.elementId]) continue;
    const parent = vn.parentPackageId ? byId.get(vn.parentPackageId) : undefined;
    if (parent && parent.elementId === ownerIndex.get(vn.elementId)) linked.add(vn.id);
  }
  const analysis: ErViewAnalysis = { model, view, notation, measure, byId, ownerIndex, boxes: new Map(), linked };
  for (const vn of view.nodes) {
    const isAttr = !!model.erAttributes?.[vn.elementId];
    // Attribute ovals are drawn only in Chen and only when linked.
    if (isAttr && (notation !== 'CHEN' || !linked.has(vn.id))) continue;
    const size = sizeOf(analysis, vn);
    if (!size) continue;
    const p = absolutePosition(vn, byId);
    analysis.boxes.set(vn.id, { x: p.x, y: p.y, ...size });
  }
  return analysis;
}

/** Attribute ids in layout order: keys (and partial keys) first so the PK sits on top. */
function layoutOrder(model: SemanticModel, attributeIds: readonly string[] | undefined): string[] {
  const ids = (attributeIds ?? []).filter((id) => !!model.erAttributes?.[id]);
  const isKey = (id: string) => !!(model.erAttributes![id].isKey || model.erAttributes![id].isPartialKey);
  return [...ids.filter(isKey), ...ids.filter((id) => !isKey(id))];
}

/**
 * Relative positions for `entries` (attribute ids + their slot in the owner's
 * layout order) under `ownerVn`. `boxes` must already hold `ownerVn`.
 */
function placeUnder(
  a: ErViewAnalysis,
  ownerVn: ViewNode,
  entries: ReadonlyArray<{ attrId: string; slot: number }>,
  total: number,
): Point[] {
  const ownerBox = a.boxes.get(ownerVn.id)!;
  const occupied = [...a.boxes.entries()].filter(([id]) => id !== ownerVn.id).map(([, b]) => b);
  const sizes = entries.map((e) => a.measure.attribute(a.model.erAttributes![e.attrId], undefined));
  const opts = { slots: entries.map((e) => e.slot), total };

  if (a.model.erAttributes?.[ownerVn.elementId]) {
    // Composite attribute: fan outward from whatever the oval hangs off.
    const grand = ownerVn.parentPackageId ? a.boxes.get(ownerVn.parentPackageId) : undefined;
    const c = boxCenter(ownerBox);
    const from = grand ? boxCenter(grand) : { x: c.x, y: c.y + 1 };
    return placeSubAttributeOvals(ownerBox, from, sizes, occupied, opts);
  }
  const shape = a.model.erRelationships?.[ownerVn.elementId] && a.notation === 'CHEN' ? 'diamond' : 'rect';
  return placeAttributeOvals({ ...ownerBox, shape }, sizes, occupied, opts);
}

function attributeIdsOf(model: SemanticModel, elementId: string): readonly string[] | undefined {
  return (
    model.erEntities?.[elementId]?.attributeIds ??
    model.erRelationships?.[elementId]?.attributeIds ??
    model.erAttributes?.[elementId]?.attributeIds
  );
}

// ─── Reconcile ───────────────────────────────────────────────────────────────

export interface ErReconcileOptions {
  genId?: () => string;
  measure?: ErSizeMeasurer;
}

export interface ErReconcileResult {
  /** New oval ViewNodes to append (elementId = attribute, parentPackageId = owner ViewNode). */
  nodes: ViewNode[];
  /**
   * Existing oval ViewNodes that had lost their owner (e.g. the owner was
   * removed from the diagram and dropped back): same id, re-parented and placed.
   * Replace by id. Correctly linked ovals never appear here.
   */
  relinked: ViewNode[];
  /** Stale oval ViewNodes whose attribute no longer exists in the model. */
  removedIds: string[];
}

const emptyResult = (): ErReconcileResult => ({ nodes: [], relinked: [], removedIds: [] });

export function isErReconcileEmpty(r: ErReconcileResult): boolean {
  return r.nodes.length === 0 && r.relinked.length === 0 && r.removedIds.length === 0;
}

/**
 * Stale ovals: their element is gone from the model and they hang off an ER
 * node (or off another stale oval). Notes and foreign nodes are never touched.
 */
function findStale(model: SemanticModel, view: DiagramView, byId: Map<string, ViewNode>): Set<string> {
  const stale = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const vn of view.nodes) {
      if (stale.has(vn.id) || !vn.elementId || isErElement(model, vn.elementId) || !vn.parentPackageId) continue;
      const parent = byId.get(vn.parentPackageId);
      if (parent && (stale.has(parent.id) || (parent.elementId && isErElement(model, parent.elementId)))) {
        stale.add(vn.id);
        changed = true;
      }
    }
  }
  // Ovals already detached from their owner (it was removed from the diagram)
  // and whose attribute was then deleted. Notes carry `content` and are spared.
  for (const vn of view.nodes) {
    if (stale.has(vn.id) || !vn.elementId || isErElement(model, vn.elementId)) continue;
    if (vn.parentPackageId === undefined || 'content' in vn || 'noteTitle' in vn) continue;
    if (!vn.parentPackageId || !byId.has(vn.parentPackageId)) stale.add(vn.id);
  }
  return stale;
}

/**
 * What the ER view needs so every attribute of every owner on the diagram has
 * its oval (Chen only). Owners that are not on the diagram are ignored; in
 * CROWS_FOOT the result is always empty.
 */
export function reconcileErView(
  model: SemanticModel | null | undefined,
  view: DiagramView,
  notation: ErNotation,
  options: ErReconcileOptions = {},
): ErReconcileResult {
  if (!model || notation !== 'CHEN') return emptyResult();
  const genId = options.genId ?? (() => crypto.randomUUID());
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const stale = findStale(model, view, byId);
  const liveView: DiagramView = stale.size ? { ...view, nodes: view.nodes.filter((n) => !stale.has(n.id)) } : view;
  const a = analyzeErView(model, liveView, notation, options.measure);

  // attribute id → its linked oval ViewNode (first one wins).
  const ovalOf = new Map<string, ViewNode>();
  for (const vn of liveView.nodes) {
    if (a.linked.has(vn.id) && !ovalOf.has(vn.elementId)) ovalOf.set(vn.elementId, vn);
  }
  // attribute id → detached ovals (not linked), candidates for relinking.
  const detached = new Map<string, ViewNode[]>();
  for (const vn of liveView.nodes) {
    if (!model.erAttributes?.[vn.elementId] || a.linked.has(vn.id)) continue;
    const list = detached.get(vn.elementId) ?? [];
    list.push(vn);
    detached.set(vn.elementId, list);
  }

  const nodes: ViewNode[] = [];
  const relinked: ViewNode[] = [];
  const visitedOvals = new Set<string>();

  const visit = (ownerVn: ViewNode, path: Set<string>) => {
    const order = layoutOrder(model, attributeIdsOf(model, ownerVn.elementId));
    const missing = order
      .map((attrId, slot) => ({ attrId, slot }))
      .filter((e) => !ovalOf.has(e.attrId) && !path.has(e.attrId));

    if (missing.length > 0) {
      const positions = placeUnder(a, ownerVn, missing, order.length);
      missing.forEach((e, i) => {
        const pos = positions[i];
        const reuse = detached.get(e.attrId)?.shift();
        const vn: ViewNode = reuse
          ? { ...reuse, x: pos.x, y: pos.y, parentPackageId: ownerVn.id }
          : { id: genId(), elementId: e.attrId, x: pos.x, y: pos.y, parentPackageId: ownerVn.id };
        (reuse ? relinked : nodes).push(vn);
        ovalOf.set(e.attrId, vn);
        const ownerBox = a.boxes.get(ownerVn.id)!;
        a.boxes.set(vn.id, {
          x: ownerBox.x + pos.x, y: ownerBox.y + pos.y,
          ...a.measure.attribute(model.erAttributes![e.attrId], undefined),
        });
      });
    }

    // Sub-attributes of composites, depth-first, in layout order.
    for (const attrId of order) {
      if (path.has(attrId) || !model.erAttributes?.[attrId]?.attributeIds?.length) continue;
      const oval = ovalOf.get(attrId);
      if (!oval || visitedOvals.has(oval.id) || !a.boxes.has(oval.id)) continue;
      visitedOvals.add(oval.id);
      visit(oval, new Set([...path, attrId]));
    }
  };

  for (const vn of liveView.nodes) {
    if (isErOwnerElement(model, vn.elementId)) visit(vn, new Set());
  }

  return { nodes, relinked, removedIds: [...stale] };
}

/**
 * Applies a reconcile result to a view IN PLACE (an Immer draft inside an undo
 * transaction). No-op for an empty result.
 */
export function applyErReconcile(view: DiagramView, result: ErReconcileResult): void {
  if (isErReconcileEmpty(result)) return;
  if (result.removedIds.length) {
    const removed = new Set(result.removedIds);
    view.nodes = view.nodes.filter((n) => !removed.has(n.id));
  }
  if (result.relinked.length) {
    const byId = new Map(result.relinked.map((n) => [n.id, n]));
    view.nodes = view.nodes.map((n) => byId.get(n.id) ?? n);
  }
  for (const n of result.nodes) view.nodes.push(n);
}

/**
 * The oval ViewNode for ONE attribute under `ownerViewNodeId` (used by
 * `addErAttribute`). `model` must already contain the attribute, listed in its
 * owner's `attributeIds`. Null when the owner ViewNode or the attribute is
 * missing, or the notation is not Chen.
 */
export function planErAttributeOval(
  model: SemanticModel,
  view: DiagramView,
  notation: ErNotation,
  ownerViewNodeId: string,
  attributeId: string,
  options: ErReconcileOptions = {},
): ViewNode | null {
  if (notation !== 'CHEN' || !model.erAttributes?.[attributeId]) return null;
  const a = analyzeErView(model, view, notation, options.measure);
  const ownerVn = a.byId.get(ownerViewNodeId);
  if (!ownerVn || !a.boxes.has(ownerVn.id)) return null;
  const order = layoutOrder(model, attributeIdsOf(model, ownerVn.elementId));
  const slot = order.indexOf(attributeId);
  if (slot < 0) return null;
  const [pos] = placeUnder(a, ownerVn, [{ attrId: attributeId, slot }], order.length);
  return {
    id: (options.genId ?? (() => crypto.randomUUID()))(),
    elementId: attributeId,
    x: pos.x,
    y: pos.y,
    parentPackageId: ownerVn.id,
  };
}
