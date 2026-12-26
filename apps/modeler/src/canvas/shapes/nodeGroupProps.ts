/** What every node shape receives, and the handlers its Konva group needs for it. */
import type { KonvaEventObject } from 'konva/lib/Node';

export interface NodeShapeProps<VM> {
  viewModel: VM;
  x: number;
  y: number;
  selected?: boolean;
  opacity?: number;
  visible?: boolean;
  draggable?: boolean;
  onNodeClick?: (id: string, ctrlKey: boolean) => void;
  onDblClick?: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, nodeId: string) => void;
  onDragStart?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragMove?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragEnd?: (e: KonvaEventObject<MouseEvent>) => void;
  dragBoundFunc?: (pos: { x: number; y: number }) => { x: number; y: number };
}

export function nodeGroupProps(id: string, props: Omit<NodeShapeProps<unknown>, 'viewModel' | 'selected'>) {
  const { x, y, opacity, visible = true, draggable = false } = props;
  return {
    id,
    x,
    y,
    opacity,
    visible,
    listening: true,
    draggable,
    onDragStart: props.onDragStart,
    onDragMove: props.onDragMove,
    onDragEnd: props.onDragEnd,
    dragBoundFunc: props.dragBoundFunc,
    onClick: (e: KonvaEventObject<MouseEvent>) => {
      e.cancelBubble = true;
      props.onNodeClick?.(id, e.evt.ctrlKey || e.evt.metaKey);
    },
    onDblClick: (e: KonvaEventObject<MouseEvent>) => {
      e.cancelBubble = true;
      props.onDblClick?.(e);
    },
    onContextMenu: (e: KonvaEventObject<PointerEvent>) => {
      e.evt.preventDefault();
      e.cancelBubble = true;
      props.onContextMenu?.(e, id);
    },
  };
}
