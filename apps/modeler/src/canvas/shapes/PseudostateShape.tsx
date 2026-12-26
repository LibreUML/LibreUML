import { Group, Circle, Line, Rect, Text } from 'react-konva';
import type { PseudostateViewModel } from '../../adapters/view-models/node.view-model';
import { nodeGroupProps, type NodeShapeProps } from './nodeGroupProps';

const FILLED = '#fef3c7';
const BORDER = '#f59e0b';
const SELECTED = '#22d3ee';

const DOT = 24;
const JUNCTION = 16;
const BAR = { width: 80, height: 8 };

export function getPseudostateShapeSize(vm: PseudostateViewModel): { width: number; height: number } {
  if (vm.vertexType === 'FORK' || vm.vertexType === 'JOIN') return BAR;
  const side = vm.vertexType === 'JUNCTION' ? JUNCTION : vm.vertexType === 'CHOICE' ? 32 : DOT;
  return { width: side, height: side };
}

/** The pseudostates of UML 2.5 §14.2: the glyph says what each one is, so none carries a label. */
export default function PseudostateShape({ viewModel: vm, ...props }: NodeShapeProps<PseudostateViewModel>) {
  const { width: W, height: H } = getPseudostateShapeSize(vm);
  const cx = W / 2;
  const cy = H / 2;
  const r = Math.min(W, H) / 2 - 1;
  const stroke = props.selected ? SELECTED : BORDER;
  const fill = vm.colorOverride ?? FILLED;
  const line = { stroke, strokeWidth: 2, perfectDrawEnabled: false };
  const history = vm.vertexType === 'SHALLOW_HISTORY' ? 'H' : vm.vertexType === 'DEEP_HISTORY' ? 'H*' : null;

  return (
    <Group {...nodeGroupProps(vm.id, props)}>
      {/* Unpainted, so that the whole glyph can be grabbed, not just its strokes. */}
      <Rect width={W} height={H} fill="transparent" />

      {(vm.vertexType === 'INITIAL' || vm.vertexType === 'JUNCTION') && (
        <Circle x={cx} y={cy} radius={r} fill={fill} stroke={props.selected ? SELECTED : undefined} strokeWidth={props.selected ? 2.5 : 0} perfectDrawEnabled={false} />
      )}

      {vm.vertexType === 'FINAL' && (
        <>
          <Circle x={cx} y={cy} radius={r} {...line} />
          <Circle x={cx} y={cy} radius={r * 0.55} fill={fill} perfectDrawEnabled={false} />
        </>
      )}

      {vm.vertexType === 'CHOICE' && <Line points={[cx, 0, W, cy, cx, H, 0, cy]} closed {...line} />}

      {(vm.vertexType === 'FORK' || vm.vertexType === 'JOIN') && (
        <Rect width={W} height={H} cornerRadius={2} fill={fill} stroke={props.selected ? SELECTED : undefined} strokeWidth={props.selected ? 2 : 0} perfectDrawEnabled={false} />
      )}

      {history && (
        <>
          <Circle x={cx} y={cy} radius={r} {...line} />
          <Text width={W} height={H} text={history} fontSize={11} fontStyle="bold" fill={fill} align="center" verticalAlign="middle" listening={false} />
        </>
      )}

      {vm.vertexType === 'TERMINATE' && (
        <>
          <Line points={[4, 4, W - 4, H - 4]} {...line} strokeWidth={2.5} />
          <Line points={[W - 4, 4, 4, H - 4]} {...line} strokeWidth={2.5} />
        </>
      )}
    </Group>
  );
}
