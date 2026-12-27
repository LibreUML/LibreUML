/** The boxes of a sequence diagram: fragments, interaction uses and continuations. */
import type { IRInteractionFragment, IRInteractionUse, IRContinuation } from '../../../../core/domain/vfs/vfs.types';
import type { FragmentViewModel, FragmentOperandVM, InteractionUseViewModel, ContinuationViewModel } from '../../../../adapters/view-models/node.view-model';
import {
  FRAGMENT_MIN_H,
  INTERACTION_USE_H,
  stateInvariantSlotY,
  fragmentHorizontalBounds,
  type SlotLayout,
} from './sequenceLayout';
import type { FragmentBox } from './fragmentLayout';

// ─── Fragment geometry ────────────────────────────────────────────────────────

export function buildFragmentNodes(fragments: IRInteractionFragment[], boxes: Map<string, FragmentBox>) {
  return fragments
    .map((frag) => {
      const box = boxes.get(frag.id);
      if (!box) return null;
      // Hybrid overrides (G-a/G-b): a moved/resized fragment pins its own box.
      const isManual =
        frag.manualLeft !== undefined ||
        frag.manualTop !== undefined ||
        frag.manualWidth !== undefined ||
        frag.manualHeight !== undefined;
      const left = frag.manualLeft ?? box.left;
      const top = frag.manualTop ?? box.top;
      const height = frag.manualHeight ?? Math.max(FRAGMENT_MIN_H, box.bottom - box.top);

      const operands: FragmentOperandVM[] = frag.operands.map((op, i) => ({
        id: op.id,
        guard: op.guard,
        // A box made shorter by hand keeps its separators inside.
        yOffset: Math.min(box.operandTops[i], height),
      }));

      const viewModel: FragmentViewModel = {
        __brand: 'fragment',
        id: frag.id,
        domainId: frag.id,
        fragmentKind: frag.fragmentKind,
        width: frag.manualWidth ?? box.right - box.left,
        height,
        operands,
        guardX: box.guardX,
        nestingDepth: box.depth,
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
