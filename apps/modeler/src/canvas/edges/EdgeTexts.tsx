/** What is written along an edge: end names, its own label and its kind. */
import { Text, Label, Tag } from 'react-konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { RelationKind } from '../../core/domain/vfs/vfs.types';
import type { LabelPositions } from './geometry';
import type { KonvaEdgeProps } from './KonvaEdge';

function getLabelTextColor(): string {
  return (
    getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim() || '#94a3b8'
  );
}

function getLabelBg(): string {
  const base = getComputedStyle(document.documentElement).getPropertyValue('--canvas-base').trim();
  const isDark = /^#[0-2]/.test(base);
  return isDark ? 'rgba(10,16,36,0.84)' : 'rgba(248,250,252,0.92)';
}

function formatKindLabel(kind: RelationKind): string {
  return kind
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function getStereotypeLabel(kind: RelationKind): string | null {
  switch (kind) {
    case 'INCLUDE':
      return '«include»';
    case 'EXTEND':
      return '«extend»';
    case 'PACKAGE_IMPORT':
      return '«import»';
    case 'PACKAGE_MERGE':
      return '«merge»';
    case 'PACKAGE_ACCESS':
      return '«access»';
    case 'EXCEPTION_HANDLER':
      return '«handler»';
    case 'DEPLOYMENT':
      return '«deploy»';
    case 'MANIFESTATION':
      return '«manifest»';
    default:
      return null;
  }
}

interface EdgeTextsProps extends Pick<KonvaEdgeProps,
  'id' | 'onSelect' | 'onDblClick' | 'onContextMenu' | 'sourceMultiplicity' | 'sourceRole'
  | 'targetMultiplicity' | 'targetRole' | 'label' | 'condition'> {
  kind: RelationKind;
  positions: LabelPositions;
  /** The line's colour, which the kind badge takes. */
  stroke: string;
  isHovered: boolean;
  isHighlighted: boolean;
  fontSize?: number;
  fontFamily?: string;
  labelShift: number;
  flowLabel: string | null | undefined;
}

export default function EdgeTexts({
  id, kind, positions: labelPositions, stroke, isHovered, isHighlighted, fontSize, fontFamily: labelFamily,
  sourceMultiplicity, sourceRole, targetMultiplicity, targetRole, label, labelShift, condition, flowLabel,
  onSelect, onDblClick, onContextMenu,
}: EdgeTextsProps) {
  const multStyle      = isHighlighted ? 'bold' : 'normal';
  const roleStyle      = isHighlighted ? 'bold italic' : 'italic';
  // A per-edge size scales the base 11px, and the offsets with it.
  const labelScale     = (fontSize ?? 11) / 11;
  const labelSize      = 11 * labelScale;
  const stereotypeLabel = getStereotypeLabel(kind);
  const kindLabel      = formatKindLabel(kind);
  // Architecture has a single kind of line, so naming it says nothing and covers the verb.
  const hasKindBadge   = kind !== 'ARCH_RELATION';
  const labelTextColor = getLabelTextColor();
  const labelBgFill    = getLabelBg();
  const labelBorder    = 'rgba(148,163,184,0.18)';
  const labelPad       = 3;

  return (
    <>
      {/* Kind badge — hover state (tooltip) */}
      {isHovered && hasKindBadge && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY - 16}
          offsetX={Math.round(kindLabel.length * 3.6 + 5)}
          offsetY={10}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onDblClick={() => onDblClick?.(id)}
        >
          <Tag
            fill={labelBgFill}
            stroke={stroke}
            strokeWidth={1}
            cornerRadius={4}
            shadowColor="rgba(0,0,0,0.30)"
            shadowBlur={6}
            shadowOffsetY={2}
          />
          <Text
            text={kindLabel}
            fontSize={12}
            fontStyle="bold"
            fill={stroke}
            padding={4}
            listening={false}
          />
        </Label>
      )}

      {/* Kind badge — highlighted/selected state */}
      {isHighlighted && !isHovered && hasKindBadge && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY - 16}
          offsetX={Math.round(kindLabel.length * 3.6 + 5)}
          offsetY={10}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onDblClick={() => onDblClick?.(id)}
        >
          <Tag
            fill={labelBgFill}
            stroke={stroke}
            strokeWidth={0.75}
            cornerRadius={4}
          />
          <Text
            text={kindLabel}
            fontSize={12}
            fontStyle="bold"
            fill={stroke}
            padding={4}
            listening={false}
          />
        </Label>
      )}

      {/* Multiplicity and role at each end */}
      {([
        [sourceMultiplicity, labelPositions.sourceMultX, labelPositions.sourceMultY, multStyle],
        [sourceRole, labelPositions.sourceRoleX, labelPositions.sourceRoleY, roleStyle],
        [targetMultiplicity, labelPositions.targetMultX, labelPositions.targetMultY, multStyle],
        [targetRole, labelPositions.targetRoleX, labelPositions.targetRoleY, roleStyle],
      ] as const).map(([text, x, y, fontStyle], i) => text && (
        <Label
          key={i}
          x={x}
          y={y}
          offsetX={Math.round(text.length * 3.2 * labelScale + labelPad)}
          offsetY={Math.round((labelSize + labelPad * 2) / 2)}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onDblClick={() => onDblClick?.(id)}
        >
          <Tag
            fill={labelBgFill}
            stroke={labelBorder}
            strokeWidth={0.5}
            cornerRadius={3}
          />
          <Text
            text={text}
            fontSize={labelSize}
            fontFamily={labelFamily}
            fontStyle={fontStyle}
            fill={labelTextColor}
            padding={labelPad}
            listening={false}
          />
        </Label>
      ))}

      {/* Stereotype label (<<import>>, <<merge>>, etc.) */}
      {stereotypeLabel && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY}
          offsetX={Math.round(stereotypeLabel.length * 3.3 + labelPad)}
          offsetY={Math.round((12 + labelPad * 2) / 2)}
          onDblClick={() => onDblClick?.(id)}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
        >
          <Tag
            fill={labelBgFill}
            stroke={labelBorder}
            strokeWidth={0.5}
            cornerRadius={3}
          />
          <Text
            text={stereotypeLabel}
            fontSize={12}
            fontStyle="italic"
            fill={labelTextColor}
            padding={labelPad}
            listening={false}
          />
        </Label>
      )}

      {/* Verb label — domain model associations */}
      {!stereotypeLabel && label && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY + labelShift}
          offsetX={Math.round(Math.max(...label.split('\n').map((l) => l.length)) * 3.3 * labelScale + labelPad)}
          offsetY={Math.round((labelSize * label.split('\n').length + labelPad * 2) / 2)}
          // The label covers the middle of its line, so it answers for it.
          {...(onContextMenu ? { onContextMenu: (e: KonvaEventObject<PointerEvent>) => onContextMenu(e, id) } : {})}
          onDblClick={() => onDblClick?.(id)}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
        >
          <Tag
            fill={labelBgFill}
            stroke={labelBorder}
            strokeWidth={0.5}
            cornerRadius={3}
          />
          <Text
            text={label}
            fontSize={labelSize}
            fontFamily={labelFamily}
            fontStyle="italic"
            fill={labelTextColor}
            padding={labelPad}
            listening={false}
          />
        </Label>
      )}

      {/* «extend» condition note */}
      {kind === 'EXTEND' && condition && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY + 20}
          offsetX={Math.round((condition.length + 2) * 3.2 + labelPad)}
          offsetY={Math.round((10 + labelPad * 2) / 2)}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onDblClick={() => onDblClick?.(id)}
        >
          <Tag
            fill={labelBgFill}
            stroke={labelBorder}
            strokeWidth={0.5}
            cornerRadius={3}
          />
          <Text
            text={`[${condition}]`}
            fontSize={10}
            fontStyle="italic"
            fill={labelTextColor}
            padding={labelPad}
            listening={false}
          />
        </Label>
      )}

      {/* Control/object flow guard + weight (A2, UML 2.5 §15.3) */}
      {(kind === 'CONTROL_FLOW' || kind === 'OBJECT_FLOW' || kind === 'TRANSITION') && flowLabel && (
        <Label
          x={labelPositions.centerX}
          y={labelPositions.centerY + 20}
          offsetX={Math.round(flowLabel.length * 3.2 * labelScale + labelPad)}
          offsetY={Math.round((labelSize + labelPad * 2) / 2)}
          onClick={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onTap={(e) => { e.cancelBubble = true; onSelect?.(id); }}
          onDblClick={() => onDblClick?.(id)}
        >
          <Tag
            fill={labelBgFill}
            stroke={labelBorder}
            strokeWidth={0.5}
            cornerRadius={3}
          />
          <Text
            text={flowLabel}
            fontSize={labelSize}
            fontFamily={labelFamily}
            fontStyle="italic"
            fill={labelTextColor}
            padding={labelPad}
            listening={false}
          />
        </Label>
      )}
    </>
  );
}
