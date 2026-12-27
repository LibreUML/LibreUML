/**
 * Draws elements that come without places: what is inside something goes inside
 * it, and each level is laid out by its lines, with what has none in rows below.
 */
import type { graphlib } from 'dagre';
import type { DiagramType, RelationKind, SemanticModel, ViewEdge, ViewNode } from '../../core/domain/vfs/vfs.types';
import type { AnyNodeViewModel } from '../../adapters/view-models/node.view-model';
import { absolutePosition } from '../../core/domain/vfs/packageViews';
import { containerPathOf, parentPath } from '../../core/domain/vfs/packages';
import { DEFAULT_PARTITION_WIDTH, PARTITION_HEADER_H } from '../../canvas/engine/partitionLayout';
import { getPackageShapeSize } from '../../canvas/shapes/PackageShape';
import { getShapeSize } from '../../canvas/ShapeRouter';
import { boxNestingFor } from '../../features/diagram/hooks/controllers/boxNesting';
import { routeNodes } from '../../features/diagram/hooks/controllers/nodeBuilders';
import { placeLifelines, placeNotes } from './lifelines';

type Dagre = { graphlib: typeof graphlib; layout: (graph: graphlib.Graph) => void };

export interface DiagramToArrange {
  type: DiagramType;
  elementIds: string[];
  notes: { text: string; title?: string; about: string[] }[];
  /** `TB` if it is not said. */
  direction?: string;
  /** Element → the one it is drawn inside of, for the kinds whose model does not say it. */
  drawnIn?: ReadonlyMap<string, string>;
}

/** Parents, interfaces and wholes go first, as any hand would draw them. */
const TARGET_FIRST = new Set<RelationKind>(['GENERALIZATION', 'REALIZATION', 'COMPOSITION', 'AGGREGATION']);
const PAD = 24;
const GAP = 48;
/** Room for the title of what holds something and keeps the size it is given. */
const TITLE = 44;
const PIN_STEP = 26;

interface Size { width: number; height: number }
interface Point { x: number; y: number }

/** Whether the segment from `a` to `b` goes over the box. */
function crosses(a: Point, b: Point, box: Point & Size): boolean {
  let [from, to] = [0, 1];
  for (const [at, step, low, high] of [
    [a.x, b.x - a.x, box.x, box.x + box.width], [a.y, b.y - a.y, box.y, box.y + box.height],
  ]) {
    if (step === 0) { if (at < low || at > high) return false; continue; }
    const [first, last] = [(low - at) / step, (high - at) / step].sort((m, n) => m - n);
    [from, to] = [Math.max(from, first), Math.min(to, last)];
  }
  return from <= to;
}

/** The points where a line really turns. */
function bends(points: Point[]): Point[] {
  const kept = [points[0]];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [a, b, c] = [kept.at(-1)!, points[i], points[i + 1]];
    const off = Math.abs((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / (Math.hypot(c.x - a.x, c.y - a.y) || 1);
    if (off > 4) kept.push(b);
  }
  return kept.slice(1);
}

/** The packages drawn on it hold what is theirs, or what is in one inside them. */
function drawnPackageOf(model: SemanticModel, id: string, drawn: ReadonlySet<string>): string | undefined {
  const own = Object.values(model.packages).filter((p) => drawn.has(p.id) && p.id !== id);
  for (let path = containerPathOf(model, id); path; path = parentPath(path)) {
    const found = own.find((p) => p.name === path);
    if (found) return found.id;
  }
  return undefined;
}

function holderOf(model: SemanticModel, { type, drawnIn }: DiagramToArrange, id: string, drawn: ReadonlySet<string>): string | undefined {
  const nesting = boxNestingFor(type);
  const holder = nesting ? nesting.holderOf(model, id)
    : model.activityNodes?.[id] ? model.activityNodes[id].containerId
    : drawnIn?.get(id) ?? drawnPackageOf(model, id, drawn);
  return holder && drawn.has(holder) ? holder : undefined;
}

export function arrangeDiagram(
  dagre: Dagre, model: SemanticModel, diagram: DiagramToArrange, newId: () => string = () => crypto.randomUUID(),
): { nodes: ViewNode[]; edges: ViewEdge[] } {
  const { type, elementIds } = diagram;
  if (type === 'SEQUENCE_DIAGRAM') {
    const messages = Object.values(model.messages ?? {});
    const notes = diagram.notes.map(({ text, title, about }) => ({
      text, about: title ?? about.flatMap((id) => model.lifelines?.[id]?.name ?? []).join(', '),
      after: messages.find((m) => about.includes(m.id))?.sequenceNumber ?? 0,
    }));
    return { nodes: [...placeLifelines(model, elementIds), ...placeNotes(model, elementIds, notes)], edges: [] };
  }

  const drawn = new Set(elementIds);
  const nodes: ViewNode[] = [
    ...elementIds.map((elementId) => ({ id: newId(), elementId, x: 0, y: 0 })),
    ...diagram.notes.map(({ text, title }) => ({ id: newId(), elementId: '', x: 0, y: 0, content: text, ...(title ? { noteTitle: title } : {}) })),
  ];
  const byElement = new Map(nodes.filter((n) => n.elementId).map((n) => [n.elementId, n]));
  const edges: ViewEdge[] = Object.values(model.relations)
    .filter((r) => drawn.has(r.sourceId) && drawn.has(r.targetId))
    .map((r) => ({ id: newId(), relationId: r.id, waypoints: [], routingMode: 'straight' }));

  // ── What each one measures, as the canvas would draw it alone ──────────────
  const isLane = (node: ViewNode) => !!model.activityPartitions?.[node.elementId];
  const sizes = new Map<string, Size>(routeNodes(type, {
    diagramView: { diagramId: '', nodes: nodes.filter((n) => !isLane(n)), edges: [] }, model, isStandalone: false, activeTabId: null, handleNoteUpdate: () => {},
  }).map((node) => {
    const element = nodes.find((n) => n.id === node.id)!.elementId;
    return [node.id, model.packages[element] ? getPackageShapeSize({ collapsed: false }) : getShapeSize(node.data as AnyNodeViewModel)];
  }));
  const sizeOf = (node: ViewNode): Size => sizes.get(node.id) ?? { width: 160, height: 80 };

  // ── Who is inside whom ─────────────────────────────────────────────────────
  const lanes = nodes.filter(isLane)
    .sort((a, b) => model.activityPartitions![a.elementId].index - model.activityPartitions![b.elementId].index);
  /** Pins and expansion nodes sit on the edge of theirs, and move with it. */
  const ownerOf = (node: ViewNode) => {
    const element = model.activityNodes?.[node.elementId];
    return byElement.get(element?.ownerActionId ?? element?.ownerRegionId ?? '');
  };
  const attached = new Map<ViewNode, ViewNode[]>();
  const children = new Map<ViewNode | undefined, ViewNode[]>();
  const add = <K,>(to: Map<K, ViewNode[]>, key: K, node: ViewNode) => to.set(key, [...(to.get(key) ?? []), node]);
  const parentOf = new Map<ViewNode, ViewNode | undefined>();
  for (const node of nodes) {
    if (lanes.includes(node)) continue;
    const owner = ownerOf(node);
    if (owner) { add(attached, owner, node); continue; }
    const holder = node.elementId ? byElement.get(holderOf(model, diagram, node.elementId, drawn) ?? '') : undefined;
    parentOf.set(node, holder);
    add(children, holder, node);
  }

  const nesting = boxNestingFor(type);
  const rules = nesting?.rules(model);
  const headerOf = (node: ViewNode) => (rules ? rules.headerOf(node) + 12 : TITLE);

  /** The one of a level that a node is, or is inside of. */
  const standsFor = (elementId: string, level: ReadonlySet<ViewNode>): ViewNode | undefined => {
    let at = byElement.get(elementId);
    at = at && (ownerOf(at) ?? at);
    while (at && !level.has(at)) at = parentOf.get(at);
    return at;
  };

  const lines = edges.map(({ relationId }) => {
    const r = model.relations[relationId];
    const [from, to] = TARGET_FIRST.has(r.kind) ? [r.targetId, r.sourceId] : [r.sourceId, r.targetId];
    return { from, to, id: r.id, text: r.name ?? r.guard ?? '' };
  });
  const noteOf = diagram.notes.map((note, i) => ({ node: nodes[elementIds.length + i], about: note.about }));

  // ── One level at a time, from the inside out ───────────────────────────────
  /** Room around a node for what hangs from its sides. */
  const margins = (node: ViewNode) => {
    const [left, right] = sidesOf(node).map((side) => (side.length > 0 ? Math.max(...side.map((n) => sizeOf(n).width)) : 0));
    return { left, right };
  };
  function sidesOf(node: ViewNode): [ViewNode[], ViewNode[]] {
    const all = attached.get(node) ?? [];
    const isInput = (n: ViewNode) => ['INPUT_PIN', 'INPUT_EXPANSION_NODE'].includes(model.activityNodes[n.elementId].activityType);
    return [all.filter(isInput), all.filter((n) => !isInput(n))];
  }
  const outer = (node: ViewNode): Size => {
    const { width, height } = sizeOf(node);
    const { left, right } = margins(node);
    return { width: width + left + right, height: Math.max(height, ...sidesOf(node).map((side) => side.length * PIN_STEP)) };
  };

  /** Lines that go around what is between their ends, by the box they are drawn in. */
  const around: { edge: ViewEdge; inside: string | null | undefined; points: Point[] }[] = [];

  const arrange = (level: ViewNode[], origin: { x: number; y: number }): Size => {
    for (const node of level) {
      const inside = children.get(node);
      if (!inside) continue;
      const content = arrange(inside, { x: PAD, y: headerOf(node) });
      const least = sizeOf(node);
      const isPackage = !!model.packages[node.elementId];
      const size = {
        width: Math.max(rules || isPackage ? least.width : 200, content.width + 2 * PAD),
        height: Math.max(rules || isPackage ? least.height : 120, content.height + headerOf(node) + PAD),
      };
      sizes.set(node.id, size);
      // The others grow with what they hold: only these keep a size of their own.
      if (!rules && !isPackage) Object.assign(node, size);
      for (const child of inside) child.parentPackageId = node.id;
    }

    const here = new Set(level);
    const graph = new dagre.graphlib.Graph({ multigraph: true });
    graph.setGraph({ rankdir: diagram.direction ?? (type === 'USE_CASE_DIAGRAM' ? 'LR' : 'TB'), nodesep: 70, ranksep: 90, edgesep: 30 });
    graph.setDefaultEdgeLabel(() => ({}));
    const joined = new Set<ViewNode>();
    const join = (from: ViewNode | undefined, to: ViewNode | undefined, id: string, text = '') => {
      if (!from || !to || from === to) return;
      for (const node of [from, to]) if (!joined.has(node)) { joined.add(node); graph.setNode(node.id, { ...outer(node) }); }
      graph.setEdge(from.id, to.id, text ? { width: text.length * 7, height: 16 } : {}, id);
    };
    for (const { from, to, id, text } of lines) join(standsFor(from, here), standsFor(to, here), id, text);
    for (const { node, about } of noteOf) if (here.has(node)) about.forEach((id, i) => join(standsFor(id, here), node, `${node.id}${i}`));

    const put = (node: ViewNode, x: number, y: number) => {
      const { left } = margins(node);
      node.x = Math.round(origin.x + x + left);
      node.y = Math.round(origin.y + y);
    };
    const total: Size = { width: 0, height: 0 };
    if (joined.size > 0) {
      dagre.layout(graph);
      const places = [...joined].map((node) => {
        const at = graph.node(node.id);
        return { node, x: at.x - at.width / 2, y: at.y - at.height / 2, width: at.width, height: at.height };
      });
      const [left, top] = [Math.min(...places.map((p) => p.x)), Math.min(...places.map((p) => p.y))];
      for (const { node, x, y, width, height } of places) {
        put(node, x - left, y - top);
        total.width = Math.max(total.width, x - left + width);
        total.height = Math.max(total.height, y - top + height);
      }
      for (const edge of edges) {
        const relation = model.relations[edge.relationId];
        const ends = [byElement.get(relation.sourceId)!, byElement.get(relation.targetId)!];
        const [from, to] = ends.map((end) => places.find((p) => p.node === end));
        if (!from || !to || from === to) continue;
        const middle = (p: Point & Size) => ({ x: p.x + p.width / 2, y: p.y + p.height / 2 });
        if (!places.some((p) => p !== from && p !== to && crosses(middle(from), middle(to), p))) continue;
        const reversed = TARGET_FIRST.has(relation.kind);
        const route = graph.edge({ v: ends[reversed ? 1 : 0].id, w: ends[reversed ? 0 : 1].id, name: relation.id }).points;
        const points = bends(route).map((p) => ({ x: Math.round(origin.x + p.x - left), y: Math.round(origin.y + p.y - top) }));
        around.push({ edge, inside: level[0] && parentOf.get(level[0])?.id, points: reversed ? points.reverse() : points });
      }
    }

    // What has no lines, in rows about as wide as they are tall together.
    const loose = level.filter((node) => !joined.has(node));
    const area = loose.reduce((sum, node) => sum + (outer(node).width + GAP) * (outer(node).height + GAP), 0);
    const limit = Math.max(total.width, Math.sqrt(area) * 1.3);
    let [x, y, tallest] = [0, total.height > 0 ? total.height + GAP : 0, 0];
    for (const node of loose) {
      const size = outer(node);
      if (x > 0 && x + size.width > limit) { x = 0; y += tallest + GAP; tallest = 0; }
      put(node, x, y);
      total.width = Math.max(total.width, x + size.width);
      total.height = Math.max(total.height, y + size.height);
      tallest = Math.max(tallest, size.height);
      x += size.width + GAP;
    }
    return total;
  };
  const top = children.get(undefined) ?? [];
  arrange(top, { x: 0, y: 0 });
  if (lanes.length > 0) {
    intoLanes(top);
    // What was drawn outside of any box has moved.
    around.splice(0, around.length, ...around.filter((line) => line.inside));
  }

  /** Keeps the height each one got, and gives it a place in the width of its lane. */
  function intoLanes(level: ViewNode[]): void {
    const laneOf = (node: ViewNode): ViewNode | undefined => {
      const inside = [node, ...(children.get(node) ?? [])].flatMap((n) => model.activityNodes?.[n.elementId]?.partitionId ?? []);
      return new Set(inside).size === 1 ? byElement.get(inside[0]) : undefined;
    };
    let x = 0;
    for (const lane of [...lanes, undefined]) {
      // Those level with each other share a row.
      const rows: ViewNode[][] = [];
      let bottom = -Infinity;
      for (const node of level.filter((n) => laneOf(n) === lane).sort((a, b) => a.y - b.y)) {
        if (node.y >= bottom) rows.push([]);
        rows.at(-1)!.push(node);
        bottom = Math.max(bottom, node.y + outer(node).height);
      }
      const widths = rows.map((row) => row.reduce((sum, node) => sum + outer(node).width + PAD, PAD));
      const width = Math.max(DEFAULT_PARTITION_WIDTH, ...widths);
      rows.forEach((row, i) => {
        let at = (width - widths[i]) / 2 + PAD;
        for (const node of row.sort((a, b) => a.x - b.x)) {
          node.x = Math.round(at + margins(node).left + (lane ? 0 : x + GAP));
          node.y += PARTITION_HEADER_H + PAD;
          at += outer(node).width + PAD;
          if (lane) node.parentPackageId = lane.id;
        }
      });
      if (!lane) return;
      Object.assign(lane, { x, y: 0, width });
      x += width;
    }
  }

  for (const [owner, all] of attached) {
    const [left, right] = sidesOf(owner);
    left.forEach((node, i) => Object.assign(node, { x: owner.x - sizeOf(node).width, y: owner.y + i * PIN_STEP }));
    right.forEach((node, i) => Object.assign(node, { x: owner.x + sizeOf(owner).width, y: owner.y + i * PIN_STEP }));
    if (owner.parentPackageId) for (const node of all) node.parentPackageId = owner.parentPackageId;
  }
  for (const { edge, inside, points } of around) {
    const holder = nodes.find((n) => n.id === inside);
    const origin = holder ? absolutePosition(holder, nodes) : { x: 0, y: 0 };
    edge.waypoints = points.map((p) => ({ x: p.x + origin.x, y: p.y + origin.y }));
  }

  // What holds others is drawn behind them.
  const depth = (node: ViewNode): number => {
    const holder = nodes.find((n) => n.id === node.parentPackageId);
    return holder ? depth(holder) + 1 : 0;
  };
  const depths = new Map(nodes.map((n) => [n, lanes.includes(n) ? -1 : depth(n)]));
  return { nodes: [...nodes].sort((a, b) => depths.get(a)! - depths.get(b)!), edges };
}
