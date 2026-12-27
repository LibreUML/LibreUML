/**
 * The boxes of the combined fragments: each around its messages and around the
 * fragments inside it, with its tab beside the first lifeline and every operand
 * separated right above its own messages.
 */
import type { IRInteractionFragment } from '../../../../core/domain/vfs/vfs.types';
import { fragmentTabText, fragmentTabWidth } from '../../../../canvas/shapes/fragmentTab';
import {
  EMPTY_OPERAND_H,
  FRAGMENT_BOTTOM_PAD,
  FRAGMENT_HEADER_ROOM,
  FRAGMENT_MIN_H,
  FRAGMENT_TOP_PAD,
  LIFELINE_HEAD_H,
  MESSAGE_BAND_H,
  TIMELINE_TOP_PAD,
  fragmentHorizontalBounds,
  messageYForIndex,
  type SlotLayout,
} from './sequenceLayout';

export interface FragmentBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Where each operand begins, from the top of the box. */
  operandTops: number[];
  /** Where the guards are written, from the left of the box: past the bars of the first lifeline. */
  guardX: number;
  depth: number;
}

/** Clears an activation bar and one nested in it. */
const BAR_ROOM = 14;
const NEST_X = 10;
const NEST_BOTTOM = 10;
/** Past this the tab reaches over the lifeline: a long message set would push the box away. */
const MAX_TAB_ROOM = 90;

const messagesOf = (f: IRInteractionFragment) => f.operands.flatMap((op) => op.messageIds);

/** The fragment each one is inside of: the one it says, or the tightest around its messages. */
function parents(fragments: IRInteractionFragment[]): Map<string, string> {
  const contents = new Map(fragments.map((f) => [f.id, new Set(messagesOf(f))]));
  const result = new Map<string, string>();
  for (const f of fragments) {
    if (f.parentFragmentId && contents.has(f.parentFragmentId)) { result.set(f.id, f.parentFragmentId); continue; }
    const own = contents.get(f.id)!;
    if (own.size === 0) continue;
    const around = fragments
      .filter((o) => contents.get(o.id)!.size > own.size && [...own].every((m) => contents.get(o.id)!.has(m)))
      .sort((a, b) => contents.get(a.id)!.size - contents.get(b.id)!.size)[0];
    if (around) result.set(f.id, around.id);
  }
  return result;
}

export function layoutFragments(
  fragments: IRInteractionFragment[],
  lifelineCenterX: Map<string, number>,
  messageIndex: Map<string, number>,
  slotLayout?: SlotLayout,
): Map<string, FragmentBox> {
  const parentOf = parents(fragments);
  const boxes = new Map<string, FragmentBox>();

  const depthOf = (id: string): number => {
    const seen = new Set([id]);
    let depth = 0;
    for (let at = parentOf.get(id); at && !seen.has(at); at = parentOf.get(at)) { seen.add(at); depth += 1; }
    return depth;
  };
  const inside = fragments.map((f) => ({ f, depth: depthOf(f.id) })).sort((a, b) => b.depth - a.depth);

  for (const { f, depth } of inside) {
    const bounds = fragmentHorizontalBounds(f.coveredLifelineIds, lifelineCenterX);
    if (!bounds) continue;
    const children = fragments.flatMap((c) => {
      const box = parentOf.get(c.id) === f.id ? boxes.get(c.id) : undefined;
      return box ? [{ id: c.id, box, messages: messagesOf(c) }] : [];
    });

    const tab = Math.min(fragmentTabWidth(fragmentTabText(f.fragmentKind, f.messageSet)), MAX_TAB_ROOM);
    const firstBar = bounds.left + bounds.pad;
    const left = Math.min(firstBar - tab - BAR_ROOM, ...children.map((c) => c.box.left - NEST_X));
    const right = Math.max(bounds.right, ...children.map((c) => c.box.right + NEST_X));

    // Each operand spans its messages and the boxes inside it.
    const spans = f.operands.map((op) => {
      const own = new Set(op.messageIds);
      const boxed = children.filter((c) => op.fragmentIds.includes(c.id) || c.messages.some((m) => own.has(m)));
      const ys = op.messageIds.flatMap((id) => {
        const slot = messageIndex.get(id);
        return slot === undefined ? [] : [messageYForIndex(slot, slotLayout)];
      });
      if (ys.length + boxed.length === 0) return null;
      return {
        top: Math.min(...ys.map((y) => y - FRAGMENT_TOP_PAD), ...boxed.map((c) => c.box.top - FRAGMENT_HEADER_ROOM)),
        bottom: Math.max(...ys.map((y) => y + MESSAGE_BAND_H / 2 + FRAGMENT_BOTTOM_PAD), ...boxed.map((c) => c.box.bottom + NEST_BOTTOM)),
      };
    });

    let top: number;
    let bottom: number;
    const tops: number[] = [];
    if (spans.every((s) => !s)) {
      // Nothing in it yet: under the heads, its operands shared out evenly.
      top = LIFELINE_HEAD_H + TIMELINE_TOP_PAD;
      const each = Math.max(EMPTY_OPERAND_H, FRAGMENT_MIN_H / Math.max(1, spans.length));
      spans.forEach((_, i) => tops.push(top + i * each));
      bottom = top + each * Math.max(1, spans.length);
    } else {
      bottom = Math.max(...spans.flatMap((s) => s?.bottom ?? []));
      const lastFull = spans.reduce((last, s, i) => (s ? i : last), 0);
      for (let i = spans.length - 1; i > lastFull; i -= 1) tops[i] = bottom + (i - lastFull - 1) * EMPTY_OPERAND_H;
      bottom += (spans.length - 1 - lastFull) * EMPTY_OPERAND_H;
      // An empty operand sits right above the one that follows it.
      for (let i = lastFull; i >= 0; i -= 1) tops[i] = spans[i]?.top ?? tops[i + 1] - EMPTY_OPERAND_H;
      top = Math.min(...tops);
    }
    boxes.set(f.id, {
      left, right, top, bottom, depth,
      operandTops: tops.map((y) => y - top),
      guardX: firstBar + BAR_ROOM - left,
    });
  }
  return boxes;
}
