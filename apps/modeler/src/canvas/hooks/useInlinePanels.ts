/**
 * The property panels that open next to an element. Each closes by itself when
 * its element stops being the selection.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useUiStore } from '../../store/uiStore';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import {
  isFragmentViewModel,
  isGateViewModel,
  isInteractionUseViewModel,
  isMessageViewModel,
  isStateInvariantViewModel,
} from '../../adapters/view-models/node.view-model';
import { INLINE_PANEL_KINDS } from '../inlinePanelKinds';
import type { InlineEdgePanelProps } from '../overlays/InlineEdgePanel';
import type { InlineClassPanelProps } from '../overlays/InlineClassPanel';
import type { InlineUseCasePanelProps } from '../overlays/InlineUseCasePanel';
import type { InlineDomainPanelProps } from '../overlays/InlineDomainPanel';
import type { InlineActorPanelProps } from '../overlays/InlineActorPanel';
import type { InlineMessagePanelProps } from '../overlays/InlineMessagePanel';
import type { InlineFragmentPanelProps } from '../overlays/InlineFragmentPanel';
import type { InlineStateInvariantPanelProps } from '../overlays/InlineStateInvariantPanel';
import type { InlineInteractionUsePanelProps } from '../overlays/InlineInteractionUsePanel';
import type { InlineGatePanelProps } from '../overlays/InlineGatePanel';
import type { CanvasElements, CanvasHostActions } from './canvasHookInputs';

type InlinePanelsInput = CanvasElements & CanvasHostActions & {
  activeModel: SemanticModel | null | undefined;
};

export function useInlinePanels({
  selectedEdgeId, selectedIds, shapes, edges, activeModel, vfsController,
  openSSoTClassEditor, openVfsEdgeAction, buildAnchorSnapshot,
}: InlinePanelsInput) {
  const inlineEdgePanelId = useUiStore((s) => s.inlineEdgePanelId);
  const closeInlineEdgePanel = useUiStore((s) => s.closeInlineEdgePanel);
  const inlineClassPanelId = useUiStore((s) => s.inlineClassPanelId);
  const closeInlineClassPanel = useUiStore((s) => s.closeInlineClassPanel);
  const inlineUseCasePanelId = useUiStore((s) => s.inlineUseCasePanelId);
  const closeInlineUseCasePanel = useUiStore((s) => s.closeInlineUseCasePanel);
  const inlineDomainPanelId = useUiStore((s) => s.inlineDomainPanelId);
  const closeInlineDomainPanel = useUiStore((s) => s.closeInlineDomainPanel);
  const inlineActorPanelId = useUiStore((s) => s.inlineActorPanelId);
  const closeInlineActorPanel = useUiStore((s) => s.closeInlineActorPanel);
  const inlineMessagePanelId = useUiStore((s) => s.inlineMessagePanelId);
  const closeInlineMessagePanel = useUiStore((s) => s.closeInlineMessagePanel);
  const inlineFragmentPanelId = useUiStore((s) => s.inlineFragmentPanelId);
  const closeInlineFragmentPanel = useUiStore((s) => s.closeInlineFragmentPanel);
  const inlineStateInvariantPanelId = useUiStore((s) => s.inlineStateInvariantPanelId);
  const closeInlineStateInvariantPanel = useUiStore((s) => s.closeInlineStateInvariantPanel);
  const inlineInteractionUsePanelId = useUiStore((s) => s.inlineInteractionUsePanelId);
  const closeInlineInteractionUsePanel = useUiStore((s) => s.closeInlineInteractionUsePanel);
  const inlineGatePanelId = useUiStore((s) => s.inlineGatePanelId);
  const closeInlineGatePanel = useUiStore((s) => s.closeInlineGatePanel);

  // ── Inline edge properties panel ───────────────────────────────────────────
  // Auto-close when the panel's edge is no longer the selected one.
  useEffect(() => {
    if (inlineEdgePanelId && inlineEdgePanelId !== selectedEdgeId) closeInlineEdgePanel();
  }, [inlineEdgePanelId, selectedEdgeId, closeInlineEdgePanel]);

  const nodeName = useCallback((nodeId: string): string => {
    const data = shapes.find((s) => s.id === nodeId)?.data as { label?: string; name?: string } | undefined;
    return data?.label ?? data?.name ?? '';
  }, [shapes]);

  const inlineEdgePanel = useMemo<InlineEdgePanelProps | null>(() => {
    if (!inlineEdgePanelId) return null;
    const edge = edges.find((e) => e.id === inlineEdgePanelId);
    if (!edge || !INLINE_PANEL_KINDS.has(edge.kind)) return null;
    return {
      edgeId: edge.id,
      values: {
        sourceRole: edge.sourceRole ?? '',
        targetRole: edge.targetRole ?? '',
        sourceMultiplicity: edge.sourceMultiplicity ?? '',
        targetMultiplicity: edge.targetMultiplicity ?? '',
      },
      sourceName: nodeName(edge.sourceId),
      targetName: nodeName(edge.targetId),
      sourceNavigable: edge.sourceNavigable,
      targetNavigable: edge.targetNavigable,
      onCommit: (props) => vfsController.updateVFSEdgeProps(edge.id, props),
      onNavigableChange: (end, value) => vfsController.setEdgeEndNavigable(edge.id, end, value),
      onReverse: () => vfsController.reverseEdgeById(edge.id),
      onAdvanced: () => { closeInlineEdgePanel(); openVfsEdgeAction(edge.id, buildAnchorSnapshot(edge.id)); },
      onClose: closeInlineEdgePanel,
    };
  }, [inlineEdgePanelId, edges, nodeName, vfsController, closeInlineEdgePanel, openVfsEdgeAction, buildAnchorSnapshot]);

  // ── Inline class properties panel ──────────────────────────────────────────
  // Auto-close when the panel's class node is no longer selected.
  useEffect(() => {
    if (!inlineClassPanelId) return;
    const vn = vfsController.diagramView?.nodes.find((n) => n.elementId === inlineClassPanelId);
    if (!vn || !selectedIds.has(vn.id)) closeInlineClassPanel();
  }, [inlineClassPanelId, selectedIds, vfsController.diagramView, closeInlineClassPanel]);

  const inlineClassPanel = useMemo<InlineClassPanelProps | null>(() => {
    const exists = !!(activeModel?.classes[inlineClassPanelId ?? ''] || activeModel?.interfaces[inlineClassPanelId ?? ''] || activeModel?.enums[inlineClassPanelId ?? '']);
    if (!inlineClassPanelId || !exists) return null;
    return {
      elementId: inlineClassPanelId,
      onAdvanced: () => { closeInlineClassPanel(); openSSoTClassEditor(inlineClassPanelId); },
      onClose: closeInlineClassPanel,
    };
  }, [inlineClassPanelId, activeModel, closeInlineClassPanel, openSSoTClassEditor]);

  // ── Inline use-case properties panel ──────────────────────────────────────
  useEffect(() => {
    if (!inlineUseCasePanelId) return;
    const vn = vfsController.diagramView?.nodes.find((n) => n.elementId === inlineUseCasePanelId);
    if (!vn || !selectedIds.has(vn.id)) closeInlineUseCasePanel();
  }, [inlineUseCasePanelId, selectedIds, vfsController.diagramView, closeInlineUseCasePanel]);

  const inlineUseCasePanel = useMemo<InlineUseCasePanelProps | null>(() => {
    if (!inlineUseCasePanelId || !activeModel?.useCases[inlineUseCasePanelId]) return null;
    return {
      elementId: inlineUseCasePanelId,
      onAdvanced: () => { closeInlineUseCasePanel(); useUiStore.getState().openUseCaseSpec(inlineUseCasePanelId); },
      onClose: closeInlineUseCasePanel,
    };
  }, [inlineUseCasePanelId, activeModel, closeInlineUseCasePanel]);

  // ── Inline domain-entity properties panel ─────────────────────────────────
  useEffect(() => {
    if (!inlineDomainPanelId) return;
    const vn = vfsController.diagramView?.nodes.find((n) => n.elementId === inlineDomainPanelId);
    if (!vn || !selectedIds.has(vn.id)) closeInlineDomainPanel();
  }, [inlineDomainPanelId, selectedIds, vfsController.diagramView, closeInlineDomainPanel]);

  const inlineDomainPanel = useMemo<InlineDomainPanelProps | null>(() => {
    if (!inlineDomainPanelId || !activeModel?.domainEntities?.[inlineDomainPanelId]) return null;
    return {
      elementId: inlineDomainPanelId,
      onAdvanced: () => { closeInlineDomainPanel(); useUiStore.getState().openDomainEntityProps(inlineDomainPanelId); },
      onClose: closeInlineDomainPanel,
    };
  }, [inlineDomainPanelId, activeModel, closeInlineDomainPanel]);

  useEffect(() => {
    if (!inlineActorPanelId) return;
    const vn = vfsController.diagramView?.nodes.find((n) => n.elementId === inlineActorPanelId);
    if (!vn || !selectedIds.has(vn.id)) closeInlineActorPanel();
  }, [inlineActorPanelId, selectedIds, vfsController.diagramView, closeInlineActorPanel]);

  const inlineActorPanel = useMemo<InlineActorPanelProps | null>(() => {
    if (!inlineActorPanelId || !activeModel?.actors[inlineActorPanelId]) return null;
    return {
      elementId: inlineActorPanelId,
      onAdvanced: () => { closeInlineActorPanel(); useUiStore.getState().openActorProps(inlineActorPanelId); },
      onClose: closeInlineActorPanel,
    };
  }, [inlineActorPanelId, activeModel, closeInlineActorPanel]);

  // ── Inline sequence panels (message/fragment/state-invariant/interaction-use/gate) ──
  // These elements are *derived* shapes (not ViewNodes), so the auto-close effect
  // locates them in `shapes` by domainId rather than in diagramView.nodes.
  useEffect(() => {
    if (!inlineMessagePanelId) return;
    const sh = shapes.find((s) => isMessageViewModel(s.data) && s.data.domainId === inlineMessagePanelId);
    if (!sh || !selectedIds.has(sh.id)) closeInlineMessagePanel();
  }, [inlineMessagePanelId, selectedIds, shapes, closeInlineMessagePanel]);

  const inlineMessagePanel = useMemo<InlineMessagePanelProps | null>(() => {
    if (!inlineMessagePanelId || !activeModel?.messages?.[inlineMessagePanelId]) return null;
    return {
      elementId: inlineMessagePanelId,
      onAdvanced: () => { closeInlineMessagePanel(); useUiStore.getState().openMessageProps(inlineMessagePanelId); },
      onClose: closeInlineMessagePanel,
    };
  }, [inlineMessagePanelId, activeModel, closeInlineMessagePanel]);

  useEffect(() => {
    if (!inlineFragmentPanelId) return;
    const sh = shapes.find((s) => isFragmentViewModel(s.data) && s.data.domainId === inlineFragmentPanelId);
    if (!sh || !selectedIds.has(sh.id)) closeInlineFragmentPanel();
  }, [inlineFragmentPanelId, selectedIds, shapes, closeInlineFragmentPanel]);

  const inlineFragmentPanel = useMemo<InlineFragmentPanelProps | null>(() => {
    if (!inlineFragmentPanelId || !activeModel?.interactionFragments?.[inlineFragmentPanelId]) return null;
    return {
      elementId: inlineFragmentPanelId,
      onAdvanced: () => { closeInlineFragmentPanel(); useUiStore.getState().openFragmentProps(inlineFragmentPanelId); },
      onClose: closeInlineFragmentPanel,
    };
  }, [inlineFragmentPanelId, activeModel, closeInlineFragmentPanel]);

  useEffect(() => {
    if (!inlineStateInvariantPanelId) return;
    const sh = shapes.find((s) => isStateInvariantViewModel(s.data) && s.data.domainId === inlineStateInvariantPanelId);
    if (!sh || !selectedIds.has(sh.id)) closeInlineStateInvariantPanel();
  }, [inlineStateInvariantPanelId, selectedIds, shapes, closeInlineStateInvariantPanel]);

  const inlineStateInvariantPanel = useMemo<InlineStateInvariantPanelProps | null>(() => {
    if (!inlineStateInvariantPanelId || !activeModel?.stateInvariants?.[inlineStateInvariantPanelId]) return null;
    return {
      elementId: inlineStateInvariantPanelId,
      onAdvanced: () => { closeInlineStateInvariantPanel(); useUiStore.getState().openStateInvariantProps(inlineStateInvariantPanelId); },
      onClose: closeInlineStateInvariantPanel,
    };
  }, [inlineStateInvariantPanelId, activeModel, closeInlineStateInvariantPanel]);

  useEffect(() => {
    if (!inlineInteractionUsePanelId) return;
    const sh = shapes.find((s) => isInteractionUseViewModel(s.data) && s.data.domainId === inlineInteractionUsePanelId);
    if (!sh || !selectedIds.has(sh.id)) closeInlineInteractionUsePanel();
  }, [inlineInteractionUsePanelId, selectedIds, shapes, closeInlineInteractionUsePanel]);

  const inlineInteractionUsePanel = useMemo<InlineInteractionUsePanelProps | null>(() => {
    if (!inlineInteractionUsePanelId || !activeModel?.interactionUses?.[inlineInteractionUsePanelId]) return null;
    return {
      elementId: inlineInteractionUsePanelId,
      onAdvanced: () => { closeInlineInteractionUsePanel(); useUiStore.getState().openInteractionUseProps(inlineInteractionUsePanelId); },
      onClose: closeInlineInteractionUsePanel,
    };
  }, [inlineInteractionUsePanelId, activeModel, closeInlineInteractionUsePanel]);

  useEffect(() => {
    if (!inlineGatePanelId) return;
    const sh = shapes.find((s) => isGateViewModel(s.data) && s.data.domainId === inlineGatePanelId);
    if (!sh || !selectedIds.has(sh.id)) closeInlineGatePanel();
  }, [inlineGatePanelId, selectedIds, shapes, closeInlineGatePanel]);

  const inlineGatePanel = useMemo<InlineGatePanelProps | null>(() => {
    if (!inlineGatePanelId || !activeModel?.gates?.[inlineGatePanelId]) return null;
    return {
      elementId: inlineGatePanelId,
      onAdvanced: () => { closeInlineGatePanel(); useUiStore.getState().openGateProps(inlineGatePanelId); },
      onClose: closeInlineGatePanel,
    };
  }, [inlineGatePanelId, activeModel, closeInlineGatePanel]);

  return {
    inlineEdgePanel,
    inlineClassPanel,
    inlineUseCasePanel,
    inlineDomainPanel,
    inlineActorPanel,
    inlineMessagePanel,
    inlineFragmentPanel,
    inlineStateInvariantPanel,
    inlineInteractionUsePanel,
    inlineGatePanel,
  };
}
