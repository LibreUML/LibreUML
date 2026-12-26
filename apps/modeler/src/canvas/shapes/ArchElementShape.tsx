import { Group, Rect, Circle, Path, Text } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { ArchElementViewModel } from '../../adapters/view-models/node.view-model';
import { measureTextWidth } from './measureText';
import { borderDash } from './borderStyle';
import { archNotation } from './archNotation';
import { NODE_SIZE } from '../../core/architecture';
import { EDITOR_ONLY } from '../export/editorOnly';

const FONT_SANS = 'Inter, ui-sans-serif, system-ui, sans-serif';
const PAD = 12;
const MIN_W = 170;
const MAX_W = 260;
const NAME_FONT = 15;
const TAG_FONT = 11;
const DESC_FONT = 12;
const LINE_GAP = 1.25;
const PERSON_GLYPH_H = 30;
const RADIUS = 8;

/**
 * The fill a type gets by default, following the C4 convention so a diagram
 * reads the same to anyone who knows it: person, system, container, component
 * from dark to light blue, and grey for anything outside the boundary.
 */
export function archFill(vm: Pick<ArchElementViewModel, 'elementType' | 'external'>): { fill: string; text: string } {
  if (vm.external) return { fill: vm.elementType === 'PERSON' ? '#686868' : '#999999', text: '#ffffff' };
  switch (vm.elementType) {
    case 'PERSON': return { fill: '#08427B', text: '#ffffff' };
    case 'CONTAINER': return { fill: '#438DD5', text: '#ffffff' };
    case 'COMPONENT': return { fill: '#85BBF0', text: '#0b1f33' };
    case 'INFRA_NODE': return { fill: '#4A5568', text: '#ffffff' };
    default: return { fill: '#1168BD', text: '#ffffff' };
  }
}

/** The bracketed line under the name: what kind of thing this is, and with what. */
export function archTag(vm: Pick<ArchElementViewModel, 'elementType' | 'external' | 'technology' | 'lifecycle' | 'language'>): string {
  const words = archNotation(vm.language);
  const label = (words.type as Record<string, string>)[vm.elementType] ?? vm.elementType;
  // What is in use is the normal case and says nothing.
  const stage = vm.lifecycle && vm.lifecycle !== 'ACTIVE' ? ` (${words.lifecycle[vm.lifecycle]})` : '';
  const ext = `${vm.external ? ` (${words.external})` : ''}${stage}`;
  return vm.technology ? `[${label}: ${vm.technology}]${ext}` : `[${label}]${ext}`;
}

function wrap(text: string, font: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measureTextWidth(next, font) > width) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out.length > 1 ? out.filter((l) => l !== '') : out;
}

interface Layout {
  width: number;
  height: number;
  descLines: string[];
  nameTop: number;
}

function layout(vm: ArchElementViewModel): Layout {
  const family = vm.fontFamilyOverride ?? FONT_SANS;
  const scale = (vm.fontSizeOverride ?? NAME_FONT) / NAME_FONT;
  const nameFont = NAME_FONT * scale;
  const tagFont = TAG_FONT * scale;
  const descFont = DESC_FONT * scale;

  const widest = Math.max(
    measureTextWidth(vm.name, `bold ${nameFont}px ${family}`),
    measureTextWidth(archTag(vm), `italic ${tagFont}px ${family}`),
  );
  const width = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(widest + PAD * 2)));
  const descLines = vm.description ? wrap(vm.description, `${descFont}px ${family}`, width - PAD * 2) : [];

  const glyph = vm.elementType === 'PERSON' ? PERSON_GLYPH_H : 0;
  const nameTop = PAD + glyph;
  const height = Math.ceil(
    nameTop + nameFont * LINE_GAP + 2 + tagFont * LINE_GAP + (descLines.length ? 8 + descLines.length * descFont * LINE_GAP : 0) + PAD,
  );
  return { width, height: Math.max(height, 84), descLines, nameTop };
}

export function getArchElementShapeSize(vm: ArchElementViewModel): { width: number; height: number } {
  // An empty frame; one with contents is measured around them (see archNesting).
  if (vm.frame) return NODE_SIZE;
  const { width, height } = layout(vm);
  return { width, height };
}

interface ArchElementShapeProps {
  viewModel: ArchElementViewModel;
  x: number;
  y: number;
  selected?: boolean;
  opacity?: number;
  visible?: boolean;
  onNodeClick?: (id: string, ctrlKey: boolean) => void;
  onDblClick?: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu?: (e: KonvaEventObject<PointerEvent>, nodeId: string) => void;
  draggable?: boolean;
  onDragStart?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragMove?: (e: KonvaEventObject<MouseEvent>) => void;
  onDragEnd?: (e: KonvaEventObject<MouseEvent>) => void;
}

/** One shape for every architecture element: the type changes its colour, glyph and tag, not the code. */
export default function ArchElementShape({
  viewModel: vm,
  x,
  y,
  selected,
  opacity,
  visible = true,
  onNodeClick,
  onDblClick,
  onContextMenu,
  draggable,
  onDragStart,
  onDragMove,
  onDragEnd,
}: ArchElementShapeProps) {
  const { fill, text } = archFill(vm);
  const body = vm.colorOverride ?? fill;
  const family = vm.fontFamilyOverride ?? FONT_SANS;
  const scale = (vm.fontSizeOverride ?? NAME_FONT) / NAME_FONT;
  const nameFont = NAME_FONT * scale;
  const tagFont = TAG_FONT * scale;
  const descFont = DESC_FONT * scale;
  const { width: W, height: H, descLines, nameTop } = layout(vm);
  const strokeW = vm.borderWidthOverride ?? (selected ? 2.5 : 1);
  const stroke = selected ? '#f59e0b' : (vm.colorOverride ? vm.colorOverride : darker(fill));
  const dash = borderDash(vm.borderStyleOverride, strokeW) ?? (vm.external ? [6, 4] : undefined);
  const cx = W / 2;

  return (
    <Group
      id={vm.id}
      x={x}
      y={y}
      opacity={opacity}
      visible={visible}
      listening={true}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onClick={(e) => {
        e.cancelBubble = true;
        onNodeClick?.(vm.id, e.evt.ctrlKey || e.evt.metaKey);
      }}
      onDblClick={(e) => {
        e.cancelBubble = true;
        onDblClick?.(e);
      }}
      onContextMenu={(e) => {
        e.evt.preventDefault();
        e.cancelBubble = true;
        onContextMenu?.(e, vm.id);
      }}
    >
      <Rect
        width={W}
        height={H}
        cornerRadius={RADIUS}
        fill={body}
        stroke={stroke}
        strokeWidth={strokeW}
        dash={dash}
        perfectDrawEnabled={false}
      />

      {vm.elementType === 'PERSON' && (
        <>
          <Circle x={cx} y={PAD + 7} radius={7} fill={text} listening={false} perfectDrawEnabled={false} />
          <Path
            data={`M ${cx - 13} ${PAD + 27} Q ${cx - 13} ${PAD + 17} ${cx} ${PAD + 17} Q ${cx + 13} ${PAD + 17} ${cx + 13} ${PAD + 27} Z`}
            fill={text}
            listening={false}
            perfectDrawEnabled={false}
          />
        </>
      )}

      <Text
        x={PAD}
        y={nameTop}
        width={W - PAD * 2}
        text={vm.name}
        fontSize={nameFont}
        fontFamily={family}
        fontStyle="bold"
        fill={text}
        align="center"
        listening={false}
        perfectDrawEnabled={false}
      />
      <Text
        x={PAD}
        y={nameTop + nameFont * LINE_GAP + 2}
        width={W - PAD * 2}
        text={archTag(vm)}
        fontSize={tagFont}
        fontFamily={family}
        fontStyle="italic"
        fill={text}
        opacity={0.85}
        align="center"
        listening={false}
        perfectDrawEnabled={false}
      />
      {descLines.length > 0 && (
        <Text
          x={PAD}
          y={nameTop + nameFont * LINE_GAP + 2 + tagFont * LINE_GAP + 8}
          width={W - PAD * 2}
          text={descLines.join('\n')}
          fontSize={descFont}
          fontFamily={family}
          fill={text}
          align="center"
          lineHeight={LINE_GAP}
          listening={false}
          perfectDrawEnabled={false}
        />
      )}

      {vm.onEnter && !vm.frame && <EnterMark x={W - 14} y={H - 14} color={darker(fill)} onEnter={vm.onEnter} />}
    </Group>
  );
}

/** The corner button of a box with a level inside: the way down. */
function EnterMark({ x, y, color, onEnter }: { x: number; y: number; color: string; onEnter: () => void }) {
  const cursor = (e: KonvaEventObject<MouseEvent>, value: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = value;
  };
  return (
    <Group
      name={EDITOR_ONLY}
      x={x}
      y={y}
      onClick={(e) => {
        e.cancelBubble = true;
        if (e.evt.button !== 0) return;
        cursor(e, ''); // the box is about to go, and no mouse-leave would follow
        onEnter();
      }}
      onDblClick={(e) => { e.cancelBubble = true; }}
      onMouseEnter={(e) => cursor(e, 'pointer')}
      onMouseLeave={(e) => cursor(e, '')}
    >
      <Circle radius={9} fill="#ffffff" opacity={0.92} perfectDrawEnabled={false} />
      <Path data="M -4 0 L 4 0 M 0 -4 L 0 4" stroke={color} strokeWidth={2} listening={false} perfectDrawEnabled={false} />
    </Group>
  );
}

/** A border a step darker than the fill, so a box reads as a shape on any background. */
function darker(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.round(v * 0.78)).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}
