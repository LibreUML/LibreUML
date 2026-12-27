/**
 * Where a node goes when it is dropped at a point: centred on it, at the size it
 * will really be drawn. Shapes differ too much (an actor is 60 wide, a class
 * 170) for one assumed box, and a wrong guess lands a node away from the
 * pointer, even out of sight.
 */
import { produce } from 'immer';
import type { DiagramType, DiagramView, SemanticModel, ViewNode } from '../../core/domain/vfs/vfs.types';
import type { PackageViewModel } from '../../adapters/view-models/node.view-model';
import { emptyModel } from '../../store/emptyModel';
import { routeNodes } from '../../features/diagram/hooks/controllers/nodeBuilders';
import { getShapeSize } from '../ShapeRouter';
import { getPackageShapeSize } from '../shapes/PackageShape';
import { computePackageSize } from '../engine/packageLayout';
import type { NodeBounds } from '../edges/geometry';

export interface Point {
  x: number;
  y: number;
}

interface Placement {
  point: Point;
  diagramType: DiagramType;
  view: DiagramView;
  /** The model the node's element lives in, or will live in. */
  model: SemanticModel | null | undefined;
  /** The view node about to be added, without its position. */
  viewNode: Omit<ViewNode, 'x' | 'y'>;
  /** Writes an element that does not exist yet, on a throwaway copy of the model. */
  addElement?: (draft: SemanticModel) => void;
}

/** Top-left corner that puts the middle of the new node on `point`. */
export function cornerForCentre({ point, diagramType, view, model, viewNode, addElement }: Placement): Point {
  const base = model ?? emptyModel();
  const preview = addElement ? produce(base, (draft) => addElement(draft)) : base;
  const built = routeNodes(diagramType, {
    diagramView: { ...view, nodes: [...view.nodes, { ...viewNode, x: 0, y: 0 }], edges: [] },
    model: preview,
    isStandalone: false,
    activeTabId: null,
    handleNoteUpdate: () => {},
  }).find((node) => node.id === viewNode.id);

  // A diagram that does not draw this element has no size to centre on.
  if (!built) return point;

  const { width, height } = built.type === 'umlPackage'
    ? getPackageShapeSize(built.data as PackageViewModel)
    : getShapeSize(built.data);
  return { x: point.x - width / 2, y: point.y - height / 2 };
}

/** The innermost open package drawn at a point of the canvas: its view node and its path. */
export function packageUnder(
  point: Point, diagramType: DiagramType, view: DiagramView, model: SemanticModel,
): { viewId: string; path: string } | undefined {
  const parentOf = new Map(view.nodes.map((n) => [n.id, n]));
  const drawn = routeNodes(diagramType, {
    diagramView: { ...view, edges: [] }, model, isStandalone: false, activeTabId: null, handleNoteUpdate: () => {},
  });
  const inside = new Map<string, NodeBounds[]>();
  const add = (id: string, box: NodeBounds) => {
    const holder = parentOf.get(id)?.parentPackageId;
    if (holder) inside.set(holder, [...(inside.get(holder) ?? []), box]);
  };
  for (const node of drawn) {
    if (node.type !== 'umlPackage') add(node.id, { ...node.position, ...getShapeSize(node.data) });
  }
  const depth = (node: (typeof drawn)[number]) => (node.data as PackageViewModel).depth;
  // The innermost first: what is around it is at least as big as it is.
  const packages = drawn.filter((n) => n.type === 'umlPackage').sort((a, b) => depth(b) - depth(a));
  let found: { viewId: string; path: string } | undefined;
  for (const node of packages) {
    const own = parentOf.get(node.id)!;
    const size = computePackageSize(node.position, inside.get(node.id) ?? [], !!own.collapsed, own.width, own.height);
    add(node.id, { ...node.position, ...size });
    const { x, y } = node.position;
    const hit = !own.collapsed && point.x >= x && point.x <= x + size.width && point.y >= y && point.y <= y + size.height;
    const path = model.packages[own.elementId]?.name;
    if (hit && path) found ??= { viewId: node.id, path };
  }
  return found;
}
