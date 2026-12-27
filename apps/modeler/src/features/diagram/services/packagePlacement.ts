/**
 * Puts a package of the model on a diagram: by itself, or with everything
 * inside it laid out, at any depth.
 */
import { measureElementSize } from '../../../canvas/engine/elementSize';
import {
  containerPathOf, ensurePackage, packageAt, packageMembers, packagePaths, parentPath,
} from '../../../core/domain/vfs/packages';
import { absolutePosition, putInPackage } from '../../../core/domain/vfs/packageViews';
import type { DiagramView, SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';
import { editDiagram, modelOfFile } from '../../../store/editDiagram';
import { useVFSStore } from '../../../store/project-vfs.store';
import { isDiagramView } from '../hooks/useVFSCanvasController';

type Point = { x: number; y: number };
type Size = { width: number; height: number };

/** Inside a package: room at the edges, its header, and what is left between things. */
const PAD = 40;
const HEADER = 24;
const GAP = 28;
const MAX_ROW = 1100;
const SMALLEST: Size = { width: 240, height: 160 };

export function viewOfFile(fileId: string): DiagramView | null {
  const node = useVFSStore.getState().project?.nodes[fileId];
  return node?.type === 'FILE' && isDiagramView(node.content) ? node.content : null;
}

/** The node that draws the package at `path` on this diagram. */
export const drawnPackage = (model: SemanticModel | null, nodes: readonly ViewNode[], path: string): ViewNode | undefined => {
  const id = packageAt(model, path)?.id;
  return id ? nodes.find((n) => n.elementId === id) : undefined;
};

/**
 * Draws one package, inside its parent when that is drawn too. Without a
 * position it goes below what the parent already shows.
 */
export function placePackage({ fileId, path, position }: { fileId: string; path: string; position?: Point }): boolean {
  const model = modelOfFile(fileId);
  const view = viewOfFile(fileId);
  if (!view || drawnPackage(model, view.nodes, path)) return false;

  const known = packageAt(model, path);
  const parent = drawnPackage(model, view.nodes, parentPath(path));
  const inside = parent ? view.nodes.filter((n) => n.parentPackageId === parent.id) : [];
  const below = {
    x: PAD, y: inside.length > 0 ? Math.max(...inside.map((n) => n.y + (n.height ?? SMALLEST.height))) + GAP : HEADER + PAD,
  };
  const origin = parent ? absolutePosition(parent, view.nodes) : { x: 200, y: 200 };
  const at = position ?? (parent ? { x: origin.x + below.x, y: origin.y + below.y } : origin);

  const viewId = crypto.randomUUID();
  let packageId = known?.id;
  editDiagram({
    fileId,
    label: `Add to canvas: ${path}`,
    model: known ? undefined : (draft) => { packageId = ensurePackage(draft, path)?.id; },
    view: (draft) => {
      if (!packageId) return;
      draft.nodes.push({ id: viewId, elementId: packageId, ...at, collapsed: false, parentPackageId: null });
      if (parent) putInPackage(draft.nodes, viewId, parent.id);
    },
    affectedElementIds: packageId ? [packageId] : undefined,
  });
  return true;
}

/** What is drawn directly in a package: its classifiers and the packages one level down. */
export function contentsOf(model: SemanticModel | null, path: string): { members: string[]; packages: string[] } {
  if (!model) return { members: [], packages: [] };
  return {
    members: packageMembers(model).filter((m) => containerPathOf(model, m.id) === path).map((m) => m.id),
    packages: packagePaths(model).filter((p) => parentPath(p) === path),
  };
}

function sizeOfElement(model: SemanticModel, id: string): Size {
  const cls = model.classes[id];
  if (cls) return measureElementSize(model, cls, cls.isAbstract ? 'ABSTRACT_CLASS' : 'CLASS');
  if (model.interfaces[id]) return measureElementSize(model, model.interfaces[id], 'INTERFACE');
  if (model.enums[id]) return measureElementSize(model, model.enums[id], 'ENUM');
  return { width: 256, height: 120 };
}

/** A package with what it holds: its nodes, the first being its own, at the origin. */
function layOut(model: SemanticModel, path: string, skip: ReadonlySet<string>): { nodes: ViewNode[]; size: Size } {
  const own = crypto.randomUUID();
  const contents = contentsOf(model, path);
  const nodes: ViewNode[] = [];
  let [x, y, row, right] = [PAD, HEADER + PAD, 0, 0];
  const place = (size: Size): Point => {
    // As tall as the tallest of its row, so that nothing overlaps.
    if (x > PAD && x + size.width > PAD + MAX_ROW) [x, y, row] = [PAD, y + row + GAP, 0];
    const at = { x, y };
    x += size.width + GAP;
    row = Math.max(row, size.height);
    right = Math.max(right, at.x + size.width);
    return at;
  };

  for (const elementId of contents.members) {
    if (skip.has(elementId)) continue;
    nodes.push({ id: crypto.randomUUID(), elementId, ...place(sizeOfElement(model, elementId)), parentPackageId: own });
  }
  if (nodes.length > 0) [x, y, row] = [PAD, y + row + GAP, 0];
  for (const inner of contents.packages) {
    if (skip.has(packageAt(model, inner)!.id)) continue;
    const laid = layOut(model, inner, skip);
    nodes.push({ ...laid.nodes[0], ...place(laid.size), parentPackageId: own }, ...laid.nodes.slice(1));
  }

  const size = {
    width: Math.max(SMALLEST.width, right + PAD),
    height: Math.max(SMALLEST.height, y + row + PAD),
  };
  const box: ViewNode = {
    id: own, elementId: packageAt(model, path)!.id, x: 0, y: 0, ...size, collapsed: false, parentPackageId: null,
  };
  return { nodes: [box, ...nodes], size };
}

/** Draws a package with everything inside it that is not on the diagram yet, and the relations between it all. */
export function placePackageHierarchy({ fileId, path, position }: { fileId: string; path: string; position: Point }): boolean {
  const model = modelOfFile(fileId);
  const view = viewOfFile(fileId);
  if (!model || !view || !packageAt(model, path)) return false;
  const drawn = new Set(view.nodes.map((n) => n.elementId));
  if (drawn.has(packageAt(model, path)!.id)) return false;

  const { nodes } = layOut(model, path, drawn);
  const parent = drawnPackage(model, view.nodes, parentPath(path));
  const added = new Set(nodes.map((n) => n.elementId));
  const lines = new Set(view.edges.map((e) => e.relationId));
  const edges = Object.values(model.relations)
    .filter((r) => added.has(r.sourceId) && added.has(r.targetId) && !lines.has(r.id))
    .map((r) => ({ id: crypto.randomUUID(), relationId: r.id, waypoints: [], routingMode: 'straight' as const }));

  editDiagram({
    fileId,
    label: `Place Hierarchy: ${path}`,
    view: (draft) => {
      draft.nodes.push({ ...nodes[0], ...position }, ...nodes.slice(1));
      if (parent) putInPackage(draft.nodes, nodes[0].id, parent.id);
      draft.edges.push(...edges);
    },
    affectedElementIds: [...added],
  });
  return true;
}
