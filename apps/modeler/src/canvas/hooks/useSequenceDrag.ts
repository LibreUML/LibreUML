/**
 * Dragging on a sequence diagram: what is dropped keeps its place in time, so a
 * new height means a new position in the message order.
 */
import { useCallback } from 'react';
import type { KonvaEventObject } from 'konva/lib/Node';
import {
  isMessageViewModel,
  isStateInvariantViewModel,
  isInteractionUseViewModel,
  isGateViewModel,
  isContinuationViewModel,
  isFragmentViewModel,
  type MessageViewModel,
} from '../../adapters/view-models/node.view-model';
import {
  computeSlotLayout,
  yToInvariantSlot,
  yToMessageSlot,
} from '../../features/diagram/hooks/controllers/sequenceLayout';
import { useModelStore } from '../../store/model.store';
import { standaloneModelOps } from '../../store/standaloneModelOps';
import type { CanvasElements, CanvasHostActions } from './canvasHookInputs';

export function useSequenceDrag({
  shapes, vfsController, activeTabId,
}: Pick<CanvasElements, 'shapes'> & Pick<CanvasHostActions, 'vfsController'> & { activeTabId: string | null }) {
  const operations = useCallback(
    () => (vfsController.isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState()),
    [vfsController.isStandalone, activeTabId],
  );

  const handleMessageDragEnd = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      const node = e.target;
      const newY = node.y();
      const draggedId = node.id();

      // Collect all message shapes and cast to MessageViewModel.
      const msgShapes = shapes
        .filter((s) => isMessageViewModel(s.data))
        .map((s) => ({ shape: s, vm: s.data as MessageViewModel }));

      const totalMessages = msgShapes.length;
      if (totalMessages === 0) return;

      const draggedEntry = msgShapes.find((e) => e.shape.id === draggedId);
      if (!draggedEntry) return;

      // Hybrid layout (B2): Alt-drag pins the message at a manual Y (override)
      // instead of reordering. Plain drag keeps the reorder gesture below and
      // clears any prior override so the message snaps back onto the auto grid.
      const ops = operations();
      if (e.evt.altKey) {
        ops.updateMessage(draggedEntry.vm.domainId, { manualY: Math.round(newY) });
        node.position({ x: draggedEntry.shape.x, y: newY });
        return;
      }

      // P4 — map the drop Y to a slot through the same variable layout the
      // builder used, so reordering lands correctly when fragment headers widen
      // bands. (Falls back to the uniform grid when the model is unavailable.)
      const dragModel = vfsController.isStandalone ? vfsController.localModel : useModelStore.getState().model;
      const slotLayout = dragModel ? computeSlotLayout(dragModel) : undefined;
      const targetSlot = yToMessageSlot(newY, totalMessages, slotLayout);
      const currentSlot = draggedEntry.vm.sequenceNumber;

      if (currentSlot === targetSlot && !draggedEntry.vm.isManualY) {
        node.position({ x: draggedEntry.shape.x, y: draggedEntry.shape.y });
        return;
      }

      // A plain reorder drag also releases any manual-Y override on the dragged
      // message, returning it to the computed slot grid.
      if (draggedEntry.vm.isManualY) {
        ops.updateMessage(draggedEntry.vm.domainId, { manualY: undefined });
      }

      // Sort by current sequenceNumber, then move dragged item to targetSlot.
      const sorted = [...msgShapes].sort((a, b) => a.vm.sequenceNumber - b.vm.sequenceNumber);
      const withoutDragged = sorted.filter((e) => e.shape.id !== draggedId);
      withoutDragged.splice(targetSlot - 1, 0, draggedEntry);

      const updates = withoutDragged.map((e, i) => ({
        id: e.vm.domainId,
        sequenceNumber: i + 1,
      }));

      ops.reorderMessages(updates);

      node.position({ x: draggedEntry.shape.x, y: newY });
    },
    [shapes, operations, vfsController.isStandalone, vfsController.localModel],
  );

  // Drag handler for state invariants, interaction uses, and gates.
  // Their X is fixed by the builder (lifeline center / fragment edge); only Y
  // maps to `afterSequenceNumber` via `yToInvariantSlot`.
  const handleDerivedDragEnd = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      const node = e.target;
      const newY = node.y();
      const shapeEntry = shapes.find((s) => s.id === node.id());
      if (!shapeEntry) return;

      const vm = shapeEntry.data;
      if (!isStateInvariantViewModel(vm) && !isInteractionUseViewModel(vm) && !isGateViewModel(vm) && !isContinuationViewModel(vm)) return;

      // P4 — invert against the builder's variable slot layout.
      const derivedModel = vfsController.isStandalone ? vfsController.localModel : useModelStore.getState().model;
      const derivedLayout = derivedModel ? computeSlotLayout(derivedModel) : undefined;
      const newSlot = yToInvariantSlot(newY, vm.totalMessages, derivedLayout);
      if (newSlot === vm.afterSequenceNumber) {
        node.position({ x: shapeEntry.x, y: shapeEntry.y });
        return;
      }

      const ops = operations();
      if (isStateInvariantViewModel(vm)) {
        ops.updateStateInvariant(vm.domainId, { afterSequenceNumber: newSlot });
      } else if (isInteractionUseViewModel(vm)) {
        ops.updateInteractionUse(vm.domainId, { afterSequenceNumber: newSlot });
      } else if (isGateViewModel(vm)) {
        ops.updateGate(vm.domainId, { afterSequenceNumber: newSlot });
      } else if (isContinuationViewModel(vm)) {
        ops.updateContinuation(vm.domainId, { afterSequenceNumber: newSlot });
      }

      // Reset visual position — the store update will re-derive the canonical Y.
      node.position({ x: shapeEntry.x, y: shapeEntry.y });
    },
    [shapes, operations, vfsController.isStandalone, vfsController.localModel],
  );

  // ── Combined fragments: movable + resizable container (G-a/G-b) ──────────
  // Dragging the box vertically pins manualTop and shifts every contained
  // message (manualY) by the same delta so the contents follow the container.
  // Resizing pins manualWidth/manualHeight. Reset lives in the inline panel.
  const handleFragmentDragEnd = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      const node = e.target;
      const shapeEntry = shapes.find((s) => s.id === node.id());
      if (!shapeEntry || !isFragmentViewModel(shapeEntry.data)) return;
      const vm = shapeEntry.data;
      const delta = Math.round(node.y() - shapeEntry.y);

      const ops = operations();
      // Pin the whole box so it stays put even with no/empty contents.
      ops.updateFragment(vm.domainId, {
        manualLeft: Math.round(shapeEntry.x),
        manualTop: Math.round(node.y()),
        manualWidth: Math.round(vm.width),
        manualHeight: Math.round(vm.height),
      });

      // Shift the contained messages so they obey the container's movement.
      if (delta !== 0) {
        const fragModel = vfsController.isStandalone ? vfsController.localModel : useModelStore.getState().model;
        const frag = fragModel?.interactionFragments?.[vm.domainId];
        const msgIds = frag ? frag.operands.flatMap((op) => op.messageIds) : [];
        for (const mid of msgIds) {
          const msgShape = shapes.find((s) => isMessageViewModel(s.data) && s.data.domainId === mid);
          if (msgShape) ops.updateMessage(mid, { manualY: Math.round(msgShape.y + delta) });
        }
      }

      node.position({ x: shapeEntry.x, y: shapeEntry.y });
    },
    [shapes, operations, vfsController.isStandalone, vfsController.localModel],
  );

  return { handleMessageDragEnd, handleDerivedDragEnd, handleFragmentDragEnd };
}
