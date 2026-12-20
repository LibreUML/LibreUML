/**
 * erCommands.ts — ER diagram commands that span model + view (plan F7/F9/F12).
 *
 * Every command reads the CURRENT store state for `tabId` (global model from
 * useModelStore, or the file's `localModel` for standalone files), computes
 * everything up front with pure helpers, and then commits in ONE undo
 * transaction:
 *   - project-backed: 'model' + 'vfs' mutations (scope 'global'), or only
 *     'vfs' (scope = tabId) when the model is untouched;
 *   - standalone: a single 'vfs' mutation that edits `node.localModel` and
 *     `node.content` together (scope = tabId).
 * All commands are no-ops (null) for anything that is not an ER_DIAGRAM file,
 * so UML diagrams can never be affected.
 */
import { produce } from 'immer';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useModelStore } from '../../../../store/model.store';
import { getLocalModel } from '../../../../store/standaloneModelOps';
import { undoTransaction, withUndo } from '../../../../core/undo/undoBridge';
import {
  applyAddErAttribute,
  applyCreateErParticipation,
  applyCreateErRelationship,
  applyCreateErSpecialization,
  applyCreateErIsaLink,
  checkErIsaLink,
  getErIsaLinks,
  type ErIsaRejection,
  type ErIsaRole,
} from '../../../../store/erModelOps';
import { defaultParticipationCardinality } from '../../../../hooks/canvas/erConnect';
import type { ChenCardinalityStyle } from '../../../../core/domain/er/erCardinality';
import type {
  DiagramView,
  ErNotation,
  IRErAttribute,
  IRErEntity,
  IRErRelationship,
  SemanticModel,
  VFSFile,
  ViewEdge,
  ViewNode,
} from '../../../../core/domain/vfs/vfs.types';
import { notationOf } from './erProjection';
import {
  analyzeErView,
  applyErReconcile,
  isErReconcileEmpty,
  planErAttributeOval,
  reconcileErView,
  type ErReconcileResult,
} from './erReconcile';
import { boxesOverlap, boxCenter, type Box } from '../../../../canvas/engine/erAttributeLayout';

// ─── Context ─────────────────────────────────────────────────────────────────

interface ErTabContext {
  tabId: string;
  standalone: boolean;
  /** Project-backed file marked external: new elements inherit the flag. */
  external: boolean;
  model: SemanticModel;
  view: DiagramView;
  notation: ErNotation;
}

function isView(content: unknown): content is DiagramView {
  return (
    !!content &&
    typeof content === 'object' &&
    Array.isArray((content as DiagramView).nodes) &&
    Array.isArray((content as DiagramView).edges)
  );
}

/** Current state of an ER tab, or null if `tabId` is not an ER diagram with a model. */
function readErTab(tabId: string): ErTabContext | null {
  const node = useVFSStore.getState().project?.nodes[tabId];
  if (!node || node.type !== 'FILE') return null;
  const file = node as VFSFile;
  if (file.diagramType !== 'ER_DIAGRAM' || !isView(file.content)) return null;
  const standalone = file.standalone === true;
  const model = standalone ? getLocalModel(tabId) : useModelStore.getState().model;
  if (!model) return null;
  const external = !standalone && file.isExternal === true;
  return { tabId, standalone, external, model, view: file.content, notation: notationOf(file.content) };
}

/** Draft accessor for the tab's view inside a 'vfs' mutation. */
type VfsDraft = { project?: { nodes: Record<string, { type?: string; content?: unknown; localModel?: SemanticModel }> } | null };
type ModelDraft = { model?: SemanticModel | null };

function draftFile(draft: VfsDraft, tabId: string): { content: DiagramView; localModel?: SemanticModel } | null {
  const node = draft.project?.nodes[tabId];
  if (!node || node.type !== 'FILE' || !isView(node.content)) return null;
  return { content: node.content, localModel: node.localModel };
}

/**
 * Commits a model change + a view change as one undo step on either surface.
 * `mutateModel` receives the global model draft or the file's localModel draft.
 */
function commit(
  ctx: ErTabContext,
  label: string,
  mutateModel: ((m: SemanticModel) => void) | null,
  mutateView: (v: DiagramView) => void,
  siblings: ReadonlyMap<string, ErReconcileResult> = new Map(),
): void {
  if (!mutateModel) {
    withUndo('vfs', label, ctx.tabId, (draft: VfsDraft) => {
      const file = draftFile(draft, ctx.tabId);
      if (file) mutateView(file.content);
    });
    return;
  }
  if (ctx.standalone) {
    undoTransaction({
      label,
      scope: ctx.tabId,
      mutations: [{
        store: 'vfs',
        mutate: (draft: VfsDraft) => {
          const file = draftFile(draft, ctx.tabId);
          if (!file?.localModel) return;
          mutateModel(file.localModel);
          mutateView(file.content);
        },
      }],
    });
    return;
  }
  undoTransaction({
    label,
    scope: 'global',
    mutations: [
      {
        store: 'model',
        mutate: (draft: ModelDraft) => {
          if (draft.model) mutateModel(draft.model);
        },
      },
      {
        store: 'vfs',
        mutate: (draft: VfsDraft) => {
          const file = draftFile(draft, ctx.tabId);
          if (file) mutateView(file.content);
          for (const [fileId, result] of siblings) {
            const other = draftFile(draft, fileId);
            if (other) applyErReconcile(other.content, result);
          }
        },
      },
    ],
  });
}

/** `base`, then `base 2`, `base 3`, … — the first one not in `taken`. */
export function uniqueErName(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Other project-backed ER diagrams (Chen) share the global model, so a change
 * to attributes must reach their ovals too — within the same undo step.
 * Standalone files own their model: nothing else to update.
 */
function reconcileSiblings(ctx: ErTabContext, future: SemanticModel): Map<string, ErReconcileResult> {
  const out = new Map<string, ErReconcileResult>();
  if (ctx.standalone) return out;
  for (const node of Object.values(useVFSStore.getState().project?.nodes ?? {})) {
    if (node.id === ctx.tabId || node.type !== 'FILE') continue;
    const file = node as VFSFile;
    if (file.standalone === true || file.diagramType !== 'ER_DIAGRAM' || !isView(file.content)) continue;
    if (notationOf(file.content) !== 'CHEN') continue;
    const result = reconcileErView(future, file.content, 'CHEN');
    if (!isErReconcileEmpty(result)) out.set(file.id, result);
  }
  return out;
}

// ─── Commands ────────────────────────────────────────────────────────────────

/**
 * Saves a property modal as ONE undo step: the model edits plus the attribute
 * ovals they add or remove (here and in the other ER diagrams of the project).
 * `mutate` runs twice (preview, then commit), so ids must come from `genId`.
 */
export function saveErElementProps(
  tabId: string,
  label: string,
  mutate: (model: SemanticModel, genId: () => string) => void,
): void {
  const ctx = readErTab(tabId);
  if (!ctx) return;
  const ids: string[] = [];
  const replay = () => {
    let i = 0;
    return () => (ids[i++] ??= crypto.randomUUID());
  };
  const previewGen = replay();
  const future = produce(ctx.model, (draft) => mutate(draft as SemanticModel, previewGen));
  const result = ctx.notation === 'CHEN' ? reconcileErView(future, ctx.view, 'CHEN') : null;
  const commitGen = replay();
  commit(
    ctx,
    label,
    (model) => mutate(model, commitGen),
    (view) => {
      if (result) applyErReconcile(view, result);
    },
    reconcileSiblings(ctx, future),
  );
}

/**
 * Adds the attribute ovals that are missing from the tab's view (Chen only),
 * as one 'vfs' undo step. Idempotent; a no-op in CROWS_FOOT, for non-ER tabs,
 * or when nothing is missing. Called by the property modals after saving.
 */
export function syncErAttributeNodes(tabId: string): void {
  const ctx = readErTab(tabId);
  if (!ctx || ctx.notation !== 'CHEN') return;
  const result = reconcileErView(ctx.model, ctx.view, 'CHEN');
  if (isErReconcileEmpty(result)) return;
  commit(ctx, 'Sync ER Attributes', null, (view) => applyErReconcile(view, result));
}

/**
 * Creates a new attribute on the element shown by `ownerViewNodeId` (entity,
 * relationship, or composite attribute → sub-attribute) and, in Chen, its
 * oval at the next radial slot — one undo step. Returns the new attribute id,
 * or null if the owner is not an ER element on this tab.
 */
export function addErAttribute(tabId: string, ownerViewNodeId: string, name?: string): string | null {
  const ctx = readErTab(tabId);
  if (!ctx) return null;
  const ownerVn = ctx.view.nodes.find((n) => n.id === ownerViewNodeId);
  if (!ownerVn?.elementId) return null;
  const ownerId = ownerVn.elementId;
  const m = ctx.model;
  const owner = m.erEntities?.[ownerId] ?? m.erRelationships?.[ownerId] ?? m.erAttributes?.[ownerId];
  if (!owner) return null;

  const siblingNames = (owner.attributeIds ?? []).map((id) => m.erAttributes?.[id]?.name ?? '');
  const finalName = name?.trim() || uniqueErName('Attribute', siblingNames);
  const attrId = crypto.randomUUID();
  const data: Omit<IRErAttribute, 'id' | 'kind'> = { name: finalName };

  // Plan the oval against the model as it WILL be (attribute appended to its owner).
  let oval: ViewNode | null = null;
  let siblings = new Map<string, ErReconcileResult>();
  {
    // Copy-on-write: the store state is frozen, so never run the mutating op on it.
    const grown = { ...owner, attributeIds: [...(owner.attributeIds ?? []), attrId] };
    const future: SemanticModel = {
      ...m,
      erAttributes: { ...m.erAttributes, [attrId]: { ...data, id: attrId, kind: 'ER_ATTRIBUTE' } },
      ...(m.erEntities?.[ownerId] ? { erEntities: { ...m.erEntities, [ownerId]: grown as IRErEntity } } : {}),
      ...(m.erRelationships?.[ownerId] ? { erRelationships: { ...m.erRelationships, [ownerId]: grown as IRErRelationship } } : {}),
    };
    if (m.erAttributes?.[ownerId]) future.erAttributes![ownerId] = grown as IRErAttribute;
    if (ctx.notation === 'CHEN') {
      oval = planErAttributeOval(future, ctx.view, 'CHEN', ownerViewNodeId, attrId);
    }
    siblings = reconcileSiblings(ctx, future);
  }

  commit(
    ctx,
    'Add Attribute',
    (model) => applyAddErAttribute(model, ownerId, attrId, data),
    (view) => {
      if (oval) view.nodes.push(oval);
    },
    siblings,
  );
  return attrId;
}

const RECURSIVE_OFFSET = 70;
const NODE_SPACING = 10;

/**
 * The "Relate" tool (entity → entity): creates a relationship between the two
 * entities, its ViewNode at the midpoint (above/below the entity when
 * recursive), two participations — first (0,N), second (1,1) — and their two
 * straight ViewEdges, as ONE undo step. Recursive relationships get distinct
 * anchors per edge so the two lines never overlap. Returns the relationship's
 * element id, or null if either ViewNode is not an ER entity on this tab.
 */
export function createBinaryErRelationship(
  tabId: string,
  srcEntityVnId: string,
  tgtEntityVnId: string,
): string | null {
  const ctx = readErTab(tabId);
  if (!ctx) return null;
  const m = ctx.model;
  const srcVn = ctx.view.nodes.find((n) => n.id === srcEntityVnId);
  const tgtVn = ctx.view.nodes.find((n) => n.id === tgtEntityVnId);
  if (!srcVn || !tgtVn || !m.erEntities?.[srcVn.elementId] || !m.erEntities?.[tgtVn.elementId]) return null;

  const relId = crypto.randomUUID();
  const name = uniqueErName('Relationship', Object.values(m.erRelationships ?? {}).map((r) => r.name));
  const analysis = analyzeErView(m, ctx.view, ctx.notation);
  const relSize = analysis.measure.relationship(
    { id: relId, kind: 'ER_RELATIONSHIP', name, attributeIds: [] }, undefined, ctx.notation, m,
  );
  const srcBox = analysis.boxes.get(srcVn.id);
  const tgtBox = analysis.boxes.get(tgtVn.id);
  if (!srcBox || !tgtBox) return null;

  const recursive = srcVn.elementId === tgtVn.elementId;
  const at = (cx: number, cy: number): Box => ({
    x: Math.round(cx - relSize.width / 2), y: Math.round(cy - relSize.height / 2), ...relSize,
  });

  let relBox: Box;
  let above = true;
  if (!recursive) {
    const a = boxCenter(srcBox);
    const b = boxCenter(tgtBox);
    relBox = at((a.x + b.x) / 2, (a.y + b.y) / 2);
  } else {
    // Above the entity, else below, moving further out until it is free.
    const c = boxCenter(srcBox);
    const obstacles = [...analysis.boxes.entries()].filter(([id]) => id !== srcVn.id).map(([, b]) => b);
    const base = srcBox.height / 2 + RECURSIVE_OFFSET + relSize.height / 2;
    relBox = at(c.x, c.y - base);
    for (let k = 0; k < 8; k++) {
      const up = k % 2 === 0;
      const d = base + Math.floor(k / 2) * (relSize.height + RECURSIVE_OFFSET);
      const candidate = at(c.x, up ? c.y - d : c.y + d);
      if (!obstacles.some((o) => boxesOverlap(candidate, o, NODE_SPACING))) {
        relBox = candidate;
        above = up;
        break;
      }
    }
  }

  const relVn: ViewNode = { id: crypto.randomUUID(), elementId: relId, x: relBox.x, y: relBox.y };
  const p1 = crypto.randomUUID();
  const p2 = crypto.randomUUID();
  const c1 = defaultParticipationCardinality(0);
  const c2 = defaultParticipationCardinality(1);

  // Recursive: each line leaves its own diamond vertex and lands on its own
  // point of the entity's facing side (plan §3.2.7).
  const ny = above ? 0 : 1;
  const edge = (relationId: string, i: 0 | 1): ViewEdge => ({
    id: crypto.randomUUID(),
    relationId,
    waypoints: [],
    routingMode: 'straight',
    ...(recursive
      ? {
          sourceAnchor: { nx: i === 0 ? 0 : 1, ny: 0.5 },
          targetAnchor: { nx: i === 0 ? 0.3 : 0.7, ny },
        }
      : {}),
  });
  const edges = [edge(p1, 0), edge(p2, 1)];

  commit(
    ctx,
    'Create Relationship',
    (model) => {
      applyCreateErRelationship(model, relId, { name, ...(ctx.external ? { isExternal: true } : {}) });
      // Roles stay empty by default (also for recursive ones): the user names them.
      applyCreateErParticipation(model, p1, relId, srcVn.elementId, c1);
      applyCreateErParticipation(model, p2, relId, tgtVn.elementId, c2);
    },
    (view) => {
      view.nodes.push(relVn);
      view.edges.push(...edges);
    },
  );
  return relId;
}

/**
 * Switches the tab's notation (one 'vfs' undo step). Switching to CHEN also
 * adds the missing attribute ovals in that SAME step, so a single undo goes
 * back to the previous notation with the view exactly as it was.
 */
export function setErNotation(tabId: string, notation: ErNotation): void {
  if (notation !== 'CHEN' && notation !== 'CROWS_FOOT') return;
  const ctx = readErTab(tabId);
  if (!ctx) return;
  const result: ErReconcileResult | null =
    notation === 'CHEN' ? reconcileErView(ctx.model, { ...ctx.view, erNotation: notation }, 'CHEN') : null;
  if (ctx.notation === notation && (!result || isErReconcileEmpty(result))) return;
  commit(ctx, 'Change ER Notation', null, (view) => {
    view.erNotation = notation;
    if (result) applyErReconcile(view, result);
  });
}

const CHEN_STYLES: readonly ChenCardinalityStyle[] = ['MINMAX', 'MINMAX_ACROSS', 'RATIO'];

/**
 * How Chen writes cardinality on this diagram: (min,max), the other end's
 * (min,max), or the 1/N ratio with double lines. A view-only change — the model
 * is untouched — recorded as one undo step.
 */
export function setErChenStyle(tabId: string, style: ChenCardinalityStyle): void {
  if (!CHEN_STYLES.includes(style)) return;
  const ctx = readErTab(tabId);
  if (!ctx) return;
  if ((ctx.view.erChenCardinalityStyle ?? 'MINMAX') === style) return;
  commit(ctx, 'Change Cardinality Style', null, (view) => {
    view.erChenCardinalityStyle = style;
  });
}

/** Entity ViewNodes a relationship ViewNode is connected to (each entity once). */
function participantViewNodes(ctx: ErTabContext, relationshipId: string): ViewNode[] {
  const entityIds = new Set(
    Object.values(ctx.model.relations ?? {})
      .filter((r) => r.kind === 'ER_PARTICIPATION' && r.sourceId === relationshipId)
      .map((r) => r.targetId),
  );
  const out: ViewNode[] = [];
  for (const id of entityIds) {
    const vn = ctx.view.nodes.find((n) => n.elementId === id);
    if (vn) out.push(vn);
  }
  return out;
}

/**
 * "Center relationship": puts the relationship in the middle of the entities it
 * joins (one 'vfs' undo step). Its attribute ovals travel with it. No-op when
 * fewer than two distinct entities are on the diagram (e.g. recursive).
 */
export function centerErRelationship(tabId: string, viewNodeId: string): boolean {
  const ctx = readErTab(tabId);
  if (!ctx) return false;
  const relVn = ctx.view.nodes.find((n) => n.id === viewNodeId);
  if (!relVn?.elementId || !ctx.model.erRelationships?.[relVn.elementId]) return false;
  const entities = participantViewNodes(ctx, relVn.elementId);
  if (entities.length < 2) return false;

  const { boxes } = analyzeErView(ctx.model, ctx.view, ctx.notation);
  const own = boxes.get(relVn.id);
  const centers = entities.map((vn) => boxes.get(vn.id)).filter((b): b is Box => !!b).map(boxCenter);
  if (!own || centers.length < 2) return false;

  const cx = centers.reduce((s, c) => s + c.x, 0) / centers.length;
  const cy = centers.reduce((s, c) => s + c.y, 0) / centers.length;
  // Relationships are never nested, but keep the parent offset if one ever is.
  const x = Math.round(cx - own.width / 2 - (own.x - relVn.x));
  const y = Math.round(cy - own.height / 2 - (own.y - relVn.y));
  if (x === relVn.x && y === relVn.y) return false;

  commit(ctx, 'Center Relationship', null, (view) => {
    const vn = view.nodes.find((n) => n.id === viewNodeId);
    if (vn) {
      vn.x = x;
      vn.y = y;
    }
  });
  return true;
}

const straightEdge = (relationId: string): ViewEdge => ({
  id: crypto.randomUUID(), relationId, waypoints: [], routingMode: 'straight',
});

/**
 * Draws an inheritance line between a specialization and an entity (either
 * direction). The first line of a specialization is the supertype, the next
 * ones are subtypes. One undo step. Returns the rejection reason, or null on
 * success.
 */
export function createErIsaLink(
  tabId: string,
  sourceVnId: string,
  targetVnId: string,
): ErIsaRejection | null {
  const ctx = readErTab(tabId);
  if (!ctx) return 'MISSING';
  const m = ctx.model;
  const ends = [sourceVnId, targetVnId].map((id) => ctx.view.nodes.find((n) => n.id === id));
  const spec = ends.find((n) => n && m.erSpecializations?.[n.elementId]);
  const entity = ends.find((n) => n && m.erEntities?.[n.elementId]);
  if (!spec || !entity) return 'MISSING';

  const role: ErIsaRole = getErIsaLinks(m, spec.elementId).some((l) => l.kind === 'ER_ISA_SUPER') ? 'SUB' : 'SUPER';
  const rejection = checkErIsaLink(m, spec.elementId, entity.elementId, role);
  if (rejection) return rejection;

  const relationId = crypto.randomUUID();
  commit(
    ctx,
    'Create Inheritance Link',
    (model) => {
      applyCreateErIsaLink(model, relationId, spec.elementId, entity.elementId, role);
      if (ctx.external && model.relations[relationId]) model.relations[relationId].isExternal = true;
    },
    (view) => {
      view.edges.push(straightEdge(relationId));
    },
  );
  return null;
}

const SPECIALIZATION_DROP = 60;

/**
 * Entity menu "Add inheritance": a specialization circle below the entity,
 * already linked to it as the supertype — one undo step. Returns its element id.
 */
export function addErSpecialization(tabId: string, entityVnId: string): string | null {
  const ctx = readErTab(tabId);
  if (!ctx) return null;
  const entityVn = ctx.view.nodes.find((n) => n.id === entityVnId);
  if (!entityVn || !ctx.model.erEntities?.[entityVn.elementId]) return null;
  const { boxes } = analyzeErView(ctx.model, ctx.view, ctx.notation);
  const box = boxes.get(entityVn.id);
  if (!box) return null;

  const specId = crypto.randomUUID();
  const relationId = crypto.randomUUID();
  const SIZE = 36;
  const x = Math.round(entityVn.x + box.width / 2 - SIZE / 2);
  let y = Math.round(entityVn.y + box.height + SPECIALIZATION_DROP);
  // Several specializations of the same entity stack downwards.
  const taken = () => [...boxes.values()].some((b) => boxesOverlap({ x, y, width: SIZE, height: SIZE }, b, 4));
  while (taken()) y += SIZE + 14;
  const specVn: ViewNode = { id: crypto.randomUUID(), elementId: specId, x, y };

  commit(
    ctx,
    'Add Inheritance',
    (model) => {
      applyCreateErSpecialization(model, specId, { isExternal: ctx.external });
      applyCreateErIsaLink(model, relationId, specId, entityVn.elementId, 'SUPER');
    },
    (view) => {
      view.nodes.push(specVn);
      view.edges.push(straightEdge(relationId));
    },
  );
  return specId;
}

/**
 * Ovals that a ViewNode about to be added would need (Chen), so the caller can
 * add both in the same undo step. Null when there is nothing to add.
 */
export function planErOvalsForNewNode(tabId: string, viewNode: ViewNode): ErReconcileResult | null {
  const ctx = readErTab(tabId);
  if (!ctx || ctx.notation !== 'CHEN') return null;
  const future: DiagramView = { ...ctx.view, nodes: [...ctx.view.nodes, viewNode] };
  const result = reconcileErView(ctx.model, future, 'CHEN');
  return isErReconcileEmpty(result) ? null : result;
}

