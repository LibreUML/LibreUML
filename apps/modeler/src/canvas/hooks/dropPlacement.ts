/**
 * Where a node goes when it is dropped at a point: centred on it, at the size it
 * will really be drawn. Shapes differ too much (an actor is 60 wide, a class
 * 170) for one assumed box, and a wrong guess lands a node away from the
 * pointer, even out of sight.
 */
import { produce } from 'immer';
import type { DiagramType, DiagramView, SemanticModel, ViewNode } from '../../core/domain/vfs/vfs.types';
import type { PackageViewModel } from '../../adapters/view-models/node.view-model';
import { routeNodes } from '../../features/diagram/hooks/controllers/nodeBuilders';
import { getShapeSize } from '../ShapeRouter';
import { getPackageShapeSize } from '../shapes/PackageShape';

export interface Point {
  x: number;
  y: number;
}

const emptyModel = (): SemanticModel => ({
  id: '', name: '', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
  components: {}, nodes: {}, artifacts: {}, relations: {}, createdAt: 0, updatedAt: 0,
});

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
