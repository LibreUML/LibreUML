/**
 * Where things sit on a sequence diagram: its measures, the message slots and
 * the conversions between a height and a position in the timeline.
 */
import type { IRMessage, IRInteractionFragment, SemanticModel } from '../../../../core/domain/vfs/vfs.types';

// ─── Layout constants ─────────────────────────────────────────────────────────

export const LIFELINE_HEAD_W = 140;
export const LIFELINE_HEAD_H = 50;
export const MESSAGE_BAND_H = 50;
export const TIMELINE_TOP_PAD = 30;
// A message is drawn on the line, so the line runs on past the last one: there
// is always room for the next two or three without stretching it by hand.
export const TIMELINE_BOTTOM_PAD = 140;
export const MIN_TIMELINE = 360;
export const ACTIVATION_W = 10;
export const ACTIVATION_END_PAD = 16; // extra height when activation is still open
export const CHILD_CONTAINMENT_PAD = 8; // px a parent bar extends below its deepest child
export const FRAGMENT_X_PAD = 20;
/** From the first message up to the top of its operand: a guard and the message's own text fit in it. */
export const FRAGMENT_TOP_PAD = 38;
export const FRAGMENT_BOTTOM_PAD = 16;
export const FRAGMENT_MIN_W = 120;
export const FRAGMENT_MIN_H = 60;
export const STATE_INVARIANT_H = 22;
export const STATE_INVARIANT_MIN_W = 56;
export const STATE_INVARIANT_CHAR_W = 6.2;
export const STATE_INVARIANT_PAD_X = 16;
export const INTERACTION_USE_H = 48;
export const FOUND_LOST_OFFSET = 70; // gap between a lifeline and its found/lost dot
export const GATE_SIZE = 10;

// ─── Variable slot layout (P4) ──────────────────────────────────────────────
//
// Slots are MESSAGE_BAND_H tall by default, but a message that *opens* one or
// more combined fragments needs extra room above it so the fragment header(s)
// don't compress into the message above — nested/stacked fragments each add a
// header band. The layout is a cumulative array of boundary offsets; absent a
// layout every helper degrades to the original uniform grid (backward compat).

/** Extra room reserved above the first message of each fragment for its header. */
export const FRAGMENT_HEADER_ROOM = 30;
/** Room before the first message of every operand after the first, for its separator and guard. */
export const OPERAND_ROOM = 18;
/** Room after the last message of each fragment, so the next one clears its bottom edge. */
export const FRAGMENT_FOOTER_ROOM = 18;
/** Height of an operand with nothing in it. */
export const EMPTY_OPERAND_H = 34;

export interface SlotLayout {
  /**
   * tops[s] = cumulative px offset (from HEAD + TOP_PAD) of the boundary *after*
   * s messages. tops[0] = 0; length = count + 1. Band i (1-based) is centred at
   * tops[i] - MESSAGE_BAND_H / 2.
   */
  tops: number[];
  /** Number of ordered messages (= tops.length - 1). */
  count: number;
}

export type SlotLayoutModel = Pick<SemanticModel, 'messages' | 'interactionFragments'>;

/**
 * Build the slot layout for a model: a cumulative boundary offset per message,
 * widening the band before any message that starts a fragment so nested/stacked
 * fragment headers each get their own room (P4). With no fragments this is the
 * uniform grid (tops[i] = i * MESSAGE_BAND_H).
 */
export function computeSlotLayoutFor(
  orderedMessages: IRMessage[],
  fragments: IRInteractionFragment[],
): SlotLayout {
  const slotOf = new Map<string, number>();
  orderedMessages.forEach((m, i) => slotOf.set(m.id, i + 1));

  // Extra room before each 1-based message slot.
  const roomBefore = new Map<number, number>();
  const reserve = (slot: number, room: number) => roomBefore.set(slot, (roomBefore.get(slot) ?? 0) + room);
  for (const frag of fragments) {
    const operands = frag.operands.map((op) => op.messageIds.map((id) => slotOf.get(id)).filter((s): s is number => s !== undefined));
    const slots = operands.flat();
    if (slots.length === 0) continue;
    reserve(Math.min(...slots), FRAGMENT_HEADER_ROOM);
    let begun = false;
    let empty = 0;
    for (const own of operands) {
      if (own.length === 0) { empty += 1; continue; }
      reserve(Math.min(...own), empty * EMPTY_OPERAND_H + (begun ? OPERAND_ROOM : 0));
      begun = true;
      empty = 0;
    }
    reserve(Math.max(...slots) + 1, FRAGMENT_FOOTER_ROOM + empty * EMPTY_OPERAND_H);
  }

  const tops = [0];
  for (let i = 1; i <= orderedMessages.length; i++) {
    tops.push(tops[i - 1] + (roomBefore.get(i) ?? 0) + MESSAGE_BAND_H);
  }
  return { tops, count: orderedMessages.length };
}

/** Model-level convenience wrapper (orders messages by sequenceNumber). */
export function computeSlotLayout(model: SlotLayoutModel): SlotLayout {
  const ordered = Object.values(model.messages ?? {}).sort(
    (a, b) => a.sequenceNumber - b.sequenceNumber,
  );
  return computeSlotLayoutFor(ordered, Object.values(model.interactionFragments ?? {}));
}

/** Offset (from HEAD + TOP_PAD) of band `i`'s centre. */
export function slotCenterOffset(i: number, layout?: SlotLayout): number {
  if (!layout) return (i - 0.5) * MESSAGE_BAND_H;
  if (i <= layout.count) return layout.tops[i] - MESSAGE_BAND_H / 2;
  // Beyond the last message (insertion append) — extrapolate on the uniform grid.
  return layout.tops[layout.count] + (i - layout.count - 0.5) * MESSAGE_BAND_H;
}

/** Offset (from HEAD + TOP_PAD) of the boundary *after* `slot` messages. */
export function boundaryOffset(slot: number, layout?: SlotLayout): number {
  if (!layout) return slot * MESSAGE_BAND_H;
  if (slot <= layout.count) return layout.tops[slot];
  return layout.tops[layout.count] + (slot - layout.count) * MESSAGE_BAND_H;
}

export function computeTimelineLength(messageCount: number, layout?: SlotLayout): number {
  const span = layout ? layout.tops[layout.count] : messageCount * MESSAGE_BAND_H;
  return Math.max(MIN_TIMELINE, TIMELINE_TOP_PAD + span + TIMELINE_BOTTOM_PAD);
}

export function messageYForIndex(index1Based: number, layout?: SlotLayout): number {
  return LIFELINE_HEAD_H + TIMELINE_TOP_PAD + slotCenterOffset(index1Based, layout);
}

/**
 * Y coordinate (centre) at which a state invariant anchored *after* message
 * slot `slot` sits — exactly on the boundary between slot and slot+1. slot 0
 * places it at the top of the timeline, before the first message.
 *
 * Exported for unit tests and for the StateInvariant layout below.
 */
export function stateInvariantSlotY(slot: number, layout?: SlotLayout): number {
  return LIFELINE_HEAD_H + TIMELINE_TOP_PAD + boundaryOffset(slot, layout);
}

/** Estimated stadium width for a state-invariant constraint string. */
export function estimateStateInvariantWidth(constraint: string): number {
  const textLen = (constraint?.length ?? 0) + 2; // +2 for the surrounding braces
  return Math.max(STATE_INVARIANT_MIN_W, textLen * STATE_INVARIANT_CHAR_W + STATE_INVARIANT_PAD_X);
}

/**
 * Horizontal bounds (left/right edge X) of a fragment-like box covering the
 * given lifelines. Returns null when none are present in the diagram. Shared by
 * combined fragments, interaction uses, and gate placement so edges stay aligned.
 */
export function fragmentHorizontalBounds(
  coveredLifelineIds: string[],
  lifelineCenterX: Map<string, number>,
): { left: number; right: number; pad: number } | null {
  const liveIds = coveredLifelineIds.filter((id) => lifelineCenterX.has(id));
  if (liveIds.length === 0) return null;
  const xs = liveIds.map((id) => lifelineCenterX.get(id)!).sort((a, b) => a - b);
  const left = xs[0] - FRAGMENT_X_PAD;
  const rawRight = xs[xs.length - 1] + FRAGMENT_X_PAD;
  return { left, right: Math.max(left + FRAGMENT_MIN_W, rawRight), pad: FRAGMENT_X_PAD };
}

/**
 * Convert a canvas Y coordinate (from a MessageShape drag) to a 1-based
 * slot index, clamped within [1, totalMessages].
 *
 * Inverse of `messageYForIndex`.
 */
export function yToMessageSlot(y: number, totalMessages: number, layout?: SlotLayout): number {
  const localY = y - LIFELINE_HEAD_H - TIMELINE_TOP_PAD;
  if (!layout) {
    const raw = localY / MESSAGE_BAND_H + 0.5;
    return Math.max(1, Math.min(totalMessages, Math.round(raw)));
  }
  // Nearest band centre over [1, totalMessages]; totalMessages may be count + 1
  // for insertion (the extra slot extrapolates below the last message).
  let best = 1;
  let bestDist = Infinity;
  for (let i = 1; i <= totalMessages; i++) {
    const d = Math.abs(localY - slotCenterOffset(i, layout));
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

/**
 * Convert a canvas Y coordinate (from a StateInvariant / Gate / InteractionUse
 * drag) to a 0-based slot index, clamped within [0, totalMessages].
 *
 * Inverse of `stateInvariantSlotY`.
 */
export function yToInvariantSlot(y: number, totalMessages: number, layout?: SlotLayout): number {
  const localY = y - LIFELINE_HEAD_H - TIMELINE_TOP_PAD;
  if (!layout) {
    const raw = localY / MESSAGE_BAND_H;
    return Math.max(0, Math.min(totalMessages, Math.round(raw)));
  }
  // Nearest message boundary over [0, totalMessages].
  let best = 0;
  let bestDist = Infinity;
  for (let s = 0; s <= totalMessages; s++) {
    const d = Math.abs(localY - boundaryOffset(s, layout));
    if (d < bestDist) { bestDist = d; best = s; }
  }
  return best;
}

/**
 * Compute hierarchical display numbers for messages.
 *
 * Root messages (not inside any fragment) get 1, 2, 3 …
 * Messages inside a fragment get <rootContext>.<positionInOperand> …
 * Sub-fragment messages get <rootContext>.<parentPos>.<positionInOperand> …
 *
 * Sub-fragments that appear between sibling messages "consume" a slot so
 * messages following them are not assigned the same number (no collisions).
 *
 * Returns a Map<messageId, displayString>.
 */
export function computeHierarchicalNumbers(
  messages: IRMessage[],
  fragments: IRInteractionFragment[],
): Map<string, string> {
  const result = new Map<string, string>();
  if (messages.length === 0) return result;

  const sorted = [...messages].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const fragById = new Map(fragments.map((f) => [f.id, f]));
  const msgById = new Map(sorted.map((m) => [m.id, m]));

  // messageId → id of the fragment whose operand directly contains it
  const msgDirectFrag = new Map<string, string>();
  for (const frag of fragments) {
    for (const op of frag.operands) {
      for (const msgId of op.messageIds) {
        msgDirectFrag.set(msgId, frag.id);
      }
    }
  }

  // Root messages: not in any fragment operand
  const rootMsgs = sorted.filter((m) => !msgDirectFrag.has(m.id));
  rootMsgs.forEach((m, i) => result.set(m.id, `${i + 1}`));

  // Min sequenceNumber of the direct messages in each fragment
  const fragMinSeq = new Map<string, number>();
  for (const frag of fragments) {
    const seqs = frag.operands
      .flatMap((op) => op.messageIds)
      .map((id) => msgById.get(id)?.sequenceNumber ?? Infinity);
    fragMinSeq.set(frag.id, seqs.length > 0 ? Math.min(...seqs) : Infinity);
  }

  // Direct child fragments per parent (null = root level)
  const childFrags = new Map<string | null, string[]>();
  for (const frag of fragments) {
    const parent = frag.parentFragmentId ?? null;
    if (!childFrags.has(parent)) childFrags.set(parent, []);
    childFrags.get(parent)!.push(frag.id);
  }

  // Compute prefix for a fragment, counting sibling sub-fragments as slot occupants
  const prefixCache = new Map<string, string>();

  function getFragPrefix(fragId: string, visited = new Set<string>()): string {
    if (prefixCache.has(fragId)) return prefixCache.get(fragId)!;
    if (visited.has(fragId)) return '';
    visited.add(fragId);

    const frag = fragById.get(fragId);
    if (!frag) return '';
    const myMinSeq = fragMinSeq.get(fragId) ?? Infinity;

    let prefix: string;
    if (!frag.parentFragmentId) {
      // Root fragment: anchor = count of root messages that precede it
      const prevRootCount = rootMsgs.filter((m) => m.sequenceNumber < myMinSeq).length;
      prefix = prevRootCount > 0 ? `${prevRootCount}` : '';
    } else {
      const parentPrefix = getFragPrefix(frag.parentFragmentId, visited);
      const parentFrag = fragById.get(frag.parentFragmentId);
      if (!parentFrag) {
        prefix = parentPrefix;
      } else {
        // Position = (parent direct messages before us) + (sibling frags before us) + 1
        const parentDirectIds = new Set(parentFrag.operands.flatMap((op) => op.messageIds));
        const prevDirectMsgs = sorted.filter(
          (m) => parentDirectIds.has(m.id) && m.sequenceNumber < myMinSeq,
        ).length;
        const siblingFragIds = childFrags.get(frag.parentFragmentId) ?? [];
        const prevSiblingFrags = siblingFragIds.filter(
          (sid) => sid !== fragId && (fragMinSeq.get(sid) ?? Infinity) < myMinSeq,
        ).length;
        const pos = prevDirectMsgs + prevSiblingFrags + 1;
        prefix = parentPrefix ? `${parentPrefix}.${pos}` : `${pos}`;
      }
    }

    prefixCache.set(fragId, prefix);
    return prefix;
  }

  // Assign numbers to fragment-nested messages.
  // Position = (preceding direct msgs in same operand) + (child sub-frags before this msg) + 1
  for (const frag of fragments) {
    const childFragIds = childFrags.get(frag.id) ?? [];
    const fragPrefix = getFragPrefix(frag.id);

    for (const op of frag.operands) {
      const opMsgsSorted = op.messageIds
        .map((id) => msgById.get(id))
        .filter((m): m is IRMessage => !!m)
        .sort((a, b) => a.sequenceNumber - b.sequenceNumber);

      for (const msg of opMsgsSorted) {
        const msgSeq = msg.sequenceNumber;
        const prevDirectMsgs = opMsgsSorted.filter((m) => m.sequenceNumber < msgSeq).length;
        const prevSubFrags = childFragIds.filter(
          (cid) => (fragMinSeq.get(cid) ?? Infinity) < msgSeq,
        ).length;
        const posInContext = prevDirectMsgs + prevSubFrags + 1;
        result.set(msg.id, fragPrefix ? `${fragPrefix}.${posInContext}` : `${posInContext}`);
      }
    }
  }

  return result;
}
