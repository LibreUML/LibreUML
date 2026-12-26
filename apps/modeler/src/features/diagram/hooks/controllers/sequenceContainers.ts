/** The boxes of a sequence diagram: fragments, interaction uses and continuations. */
import type { IRInteractionFragment, IRInteractionUse, IRContinuation } from '../../../../core/domain/vfs/vfs.types';
import type { FragmentViewModel, FragmentOperandVM, InteractionUseViewModel, ContinuationViewModel } from '../../../../adapters/view-models/node.view-model';
import {
  LIFELINE_HEAD_H,
  MESSAGE_BAND_H,
  TIMELINE_TOP_PAD,
  FRAGMENT_TOP_PAD,
  FRAGMENT_BOTTOM_PAD,
  FRAGMENT_MIN_H,
  INTERACTION_USE_H,
  messageYForIndex,
  stateInvariantSlotY,
  fragmentHorizontalBounds,
  type SlotLayout,
} from './sequenceLayout';

// ─── Fragment geometry ────────────────────────────────────────────────────────

export function buildFragmentNodes(
  fragments: IRInteractionFragment[],
  lifelineCenterX: Map<string, number>,
  messageIndex: Map<string, number>,
  slotLayout?: SlotLayout,
) {
  const fragById = new Map(fragments.map((f) => [f.id, f]));

  // Compute nesting depth = number of ancestors.
  const depthFor = (frag: IRInteractionFragment): number => {
    let d = 0;
    let current = frag.parentFragmentId;
    const guard = new Set<string>([frag.id]);
    while (current && !guard.has(current)) {
      guard.add(current);
      const parent = fragById.get(current);
      if (!parent) break;
      d++;
      current = parent.parentFragmentId;
    }
    return d;
  };

  return fragments
    .map((frag) => {
      // Horizontal bounds shared with gate placement (keeps edges aligned).
      const bounds = fragmentHorizontalBounds(frag.coveredLifelineIds, lifelineCenterX);
      if (!bounds) return null;
      let left = bounds.left;
      const { right } = bounds;
      let width = right - left;

      // Y bounds: derived from the messages contained in any operand.
      const allMsgIds = frag.operands.flatMap((op) => op.messageIds);
      const messageYs = allMsgIds
        .map((mid) => messageIndex.get(mid))
        .filter((idx): idx is number => idx !== undefined)
        .map((idx) => messageYForIndex(idx, slotLayout));

      let top: number;
      let bottom: number;
      if (messageYs.length > 0) {
        top = Math.min(...messageYs) - FRAGMENT_TOP_PAD;
        bottom = Math.max(...messageYs) + MESSAGE_BAND_H / 2 + FRAGMENT_BOTTOM_PAD;
      } else {
        // Empty fragment: anchor below the lifeline head.
        top = LIFELINE_HEAD_H + TIMELINE_TOP_PAD;
        bottom = top + FRAGMENT_MIN_H;
      }
      let height = Math.max(FRAGMENT_MIN_H, bottom - top);

      // Hybrid overrides (G-a/G-b): a moved/resized fragment pins its own box.
      if (frag.manualLeft !== undefined) left = frag.manualLeft;
      if (frag.manualWidth !== undefined) width = frag.manualWidth;
      if (frag.manualTop !== undefined) top = frag.manualTop;
      if (frag.manualHeight !== undefined) height = frag.manualHeight;
      const isManual =
        frag.manualLeft !== undefined ||
        frag.manualTop !== undefined ||
        frag.manualWidth !== undefined ||
        frag.manualHeight !== undefined;

      // Operand yOffsets: first = 0; rest distributed by message count.
      const operandVMs: FragmentOperandVM[] = (() => {
        const result: FragmentOperandVM[] = [];
        const totalOps = frag.operands.length || 1;
        const operandBandH = height / totalOps;
        frag.operands.forEach((op, idx) => {
          result.push({
            id: op.id,
            guard: op.guard,
            yOffset: idx * operandBandH,
          });
        });
        return result;
      })();

      const viewModel: FragmentViewModel = {
        __brand: 'fragment',
        id: frag.id,
        domainId: frag.id,
        fragmentKind: frag.fragmentKind,
        width,
        height,
        operands: operandVMs,
        nestingDepth: depthFor(frag),
        isManual,
        messageSet: frag.messageSet,
      };

      return {
        id: `frag-${frag.id}`,
        type: 'umlFragment',
        position: { x: left, y: top },
        data: viewModel,
        domainId: frag.id,
      };
    })
    .filter(<T>(n: T | null): n is T => n !== null);
}

// ─── Interaction Use (`ref`) geometry ──────────────────────────────────────────

export function buildInteractionUseNodes(
  uses: IRInteractionUse[],
  lifelineCenterX: Map<string, number>,
  totalMessages: number,
  slotLayout?: SlotLayout,
) {
  return uses
    .map((use) => {
      const bounds = fragmentHorizontalBounds(use.coveredLifelineIds, lifelineCenterX);
      if (!bounds) return null;

      const { left } = bounds;
      const derivedWidth = bounds.right - left;
      // G-d: manual width/height override the derived box.
      const isManual = use.manualWidth !== undefined || use.manualHeight !== undefined;
      const width = use.manualWidth ?? derivedWidth;
      const height = use.manualHeight ?? INTERACTION_USE_H;

      const slot = Math.max(0, Math.min(totalMessages, use.afterSequenceNumber));
      const top = stateInvariantSlotY(slot, slotLayout);

      const viewModel: InteractionUseViewModel = {
        __brand: 'interactionUse',
        id: use.id,
        domainId: use.id,
        label: use.referencedName || use.name || 'ref',
        width,
        height,
        afterSequenceNumber: slot,
        totalMessages,
        isManual,
      };

      return {
        id: `iu-${use.id}`,
        type: 'umlInteractionUse',
        position: { x: left, y: top },
        data: viewModel,
        domainId: use.id,
      };
    })
    .filter(<T>(n: T | null): n is T => n !== null);
}

// ─── Continuation geometry ──────────────────────────────────────────────────────

const CONTINUATION_H = 28;

export function buildContinuationNodes(
  continuations: IRContinuation[],
  lifelineCenterX: Map<string, number>,
  totalMessages: number,
  slotLayout?: SlotLayout,
) {
  return continuations
    .map((cont) => {
      const bounds = fragmentHorizontalBounds(cont.coveredLifelineIds, lifelineCenterX);
      if (!bounds) return null;

      const { left } = bounds;
      const width = bounds.right - left;

      const slot = Math.max(0, Math.min(totalMessages, cont.afterSequenceNumber));
      const cy = stateInvariantSlotY(slot, slotLayout);

      const viewModel: ContinuationViewModel = {
        __brand: 'continuation',
        id: cont.id,
        domainId: cont.id,
        label: cont.name || 'continuation',
        width,
        height: CONTINUATION_H,
        afterSequenceNumber: slot,
        totalMessages,
      };

      return {
        id: `cont-${cont.id}`,
        type: 'umlContinuation',
        position: { x: left, y: cy - CONTINUATION_H / 2 },
        data: viewModel,
        domainId: cont.id,
      };
    })
    .filter(<T>(n: T | null): n is T => n !== null);
}
