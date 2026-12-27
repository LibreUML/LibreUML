/** The floating toolbar over the selected node or line. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useUiStore } from '../../store/uiStore';
import { useFormatPainterStore } from '../../store/formatPainter.store';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';
import {
  isActorViewModel,
  isArchElementViewModel,
  isDomainEntityViewModel,
  isErAttributeViewModel,
  isNodeViewModel,
  isNoteViewModel,
  isPackageViewModel,
  isUseCaseViewModel,
} from '../../adapters/view-models/node.view-model';
import {
  archFocusOf,
  archLevelsOpenedBy,
  canShowPart,
  openArchitectureLevel,
  openPartOfView,
} from '../../features/diagram/hooks/controllers/architectureDiagram';
import { canShowCode, openComponentCode } from '../../features/diagram/hooks/controllers/architectureCode';
import { listLinkTargets } from '../../features/decisions/linkTargets';
import { resolveRoutingMode, type NodeBounds } from '../edges/geometry';
import type { ToolbarAction } from '../overlays/SelectionToolbar';
import { INLINE_PANEL_KINDS } from '../inlinePanelKinds';
import type { CanvasElements, CanvasHostActions } from './canvasHookInputs';
import type { Viewport } from '../engine/useViewport';

/** Preset swatches offered by the format-painter color setter. */
const NODE_COLOR_SWATCHES = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#64748b'];

const NODE_BORDER_WIDTHS = [1, 2, 3];

const NODE_FONT_FAMILIES = [
  { label: 'Sans', value: 'Inter, ui-sans-serif, system-ui, sans-serif' },
  { label: 'Serif', value: 'Georgia, ui-serif, serif' },
  { label: 'Mono', value: '"Fira Code", monospace' },
];

const NODE_FONT_SIZES = [12, 14, 16, 18];

interface SelectionToolbarInput extends CanvasElements, CanvasHostActions {
  viewport: Viewport;
  boundsMap: Map<string, NodeBounds>;
  positionOverrides: Map<string, { x: number; y: number }>;
  activeModel: SemanticModel | null | undefined;
  openErEdgeProps: (edgeId: string) => boolean;
}

export function useSelectionToolbar({
  selectedEdgeId, selectedIds, viewport, shapes, edges, boundsMap, positionOverrides,
  activeModel, vfsController, openSSoTClassEditor, openVfsEdgeAction, openErEdgeProps, buildAnchorSnapshot,
}: SelectionToolbarInput) {
  const { t } = useTranslation();
  const openInlineEdgePanel = useUiStore((s) => s.openInlineEdgePanel);
  const openInlineClassPanel = useUiStore((s) => s.openInlineClassPanel);
  const openInlineUseCasePanel = useUiStore((s) => s.openInlineUseCasePanel);
  const openInlineDomainPanel = useUiStore((s) => s.openInlineDomainPanel);
  const openInlineActorPanel = useUiStore((s) => s.openInlineActorPanel);

  // Format-painter clipboard — subscribe so paste action appears live.
  const copiedStyle = useFormatPainterStore((s) => s.copied);

  // ── Floating contextual selection toolbar ──────────────────────────────────
  const toolbarTarget = useMemo<{ type: 'node' | 'edge'; id: string } | { type: 'nodes'; ids: string[] } | null>(() => {
    if (selectedEdgeId) return { type: 'edge', id: selectedEdgeId };
    if (selectedIds.size === 1) return { type: 'node', id: [...selectedIds][0] };
    // Several boxes of an architecture diagram can be shown apart.
    const fileId = vfsController.vfsFile?.id;
    if (selectedIds.size > 1 && fileId && canShowPart(fileId)) return { type: 'nodes', ids: [...selectedIds] };
    return null;
  }, [selectedEdgeId, selectedIds, vfsController.vfsFile]);

  // The stage has no parent: a world point lands at the viewport's pan and zoom.
  const toolbarPos = useMemo(() => {
    if (!toolbarTarget) return null;
    const onScreen = (x: number, y: number) =>
      ({ x: x * viewport.scale + viewport.x, y: y * viewport.scale + viewport.y });
    const nodeWorld = (id: string) => {
      const b = boundsMap.get(id);
      if (!b) return null;
      const pos = positionOverrides.get(id) ?? { x: b.x, y: b.y };
      return { cx: pos.x + b.width / 2, cy: pos.y + b.height / 2, top: pos.y };
    };

    if (toolbarTarget.type === 'nodes') {
      const all = toolbarTarget.ids.flatMap((id) => nodeWorld(id) ?? []);
      if (all.length === 0) return null;
      const xs = all.map((n) => n.cx);
      return onScreen((Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...all.map((n) => n.top)));
    }
    if (toolbarTarget.type === 'node') {
      const n = nodeWorld(toolbarTarget.id);
      return n ? onScreen(n.cx, n.top) : null;
    }
    const edge = edges.find((e) => e.id === toolbarTarget.id);
    const s = edge && nodeWorld(edge.sourceId);
    const tg = edge && nodeWorld(edge.targetId);
    return s && tg ? onScreen((s.cx + tg.cx) / 2, (s.cy + tg.cy) / 2) : null;
  }, [toolbarTarget, viewport, edges, boundsMap, positionOverrides]);

  const toolbarActions = useMemo<ToolbarAction[]>(() => {
    if (!toolbarTarget) return [];
    if (toolbarTarget.type === 'nodes') {
      const chosen = (vfsController.diagramView?.nodes ?? []).filter((n) => toolbarTarget.ids.includes(n.id)).flatMap((n) => n.elementId || []);
      return [{
        icon: 'part',
        label: t('architecture.menu.partOf', { count: chosen.length }),
        onClick: () => openPartOfView(vfsController.vfsFile!.id, chosen),
      }];
    }
    if (toolbarTarget.type === 'node') {
      const shape = shapes.find((s) => s.id === toolbarTarget.id);
      if (!shape) return [];
      const actions: ToolbarAction[] = [];
      if (isNodeViewModel(shape.data)) {
        const elementId = vfsController.diagramView?.nodes.find((vn) => vn.id === toolbarTarget.id)?.elementId;
        if (elementId) {
          // Classifiers (class / interface / enum) open the inline panel.
          const isClassifier = !!(activeModel?.classes[elementId] || activeModel?.interfaces[elementId] || activeModel?.enums[elementId]);
          actions.push({
            icon: 'edit',
            label: t('selectionToolbar.edit'),
            onClick: () => isClassifier ? openInlineClassPanel(elementId) : openSSoTClassEditor(elementId),
          });
        }
        actions.push({ icon: 'duplicate', label: t('selectionToolbar.duplicate'), onClick: () => vfsController.duplicateNode(toolbarTarget.id) });
      } else if (isUseCaseViewModel(shape.data)) {
        // Contextual edit opens the inline panel (name + brief + extension
        // points); the full spec (flows, pre/post) stays in the modal via Advanced.
        const ucId = shape.data.domainId;
        actions.push({
          icon: 'edit',
          label: t('selectionToolbar.editSpec'),
          onClick: () => openInlineUseCasePanel(ucId),
        });
      } else if (isDomainEntityViewModel(shape.data)) {
        // Contextual edit opens the inline panel (name + attributes).
        const entId = shape.data.domainId;
        actions.push({
          icon: 'edit',
          label: t('selectionToolbar.editProps'),
          onClick: () => openInlineDomainPanel(entId),
        });
      } else if (isActorViewModel(shape.data)) {
        const actorId = shape.data.domainId;
        actions.push({
          icon: 'edit',
          label: t('selectionToolbar.editProps'),
          onClick: () => openInlineActorPanel(actorId),
        });
      }
      // ── Color / format painter — for nodes that render a color override ───────
      const styleable =
        isNodeViewModel(shape.data) ||
        isPackageViewModel(shape.data) ||
        isActorViewModel(shape.data) ||
        isUseCaseViewModel(shape.data) ||
        isDomainEntityViewModel(shape.data) ||
        isNoteViewModel(shape.data);
      if (styleable) {
        actions.push({
          icon: 'color',
          label: t('selectionToolbar.color'),
          onClick: () => {},
          swatches: NODE_COLOR_SWATCHES,
          onPickColor: (color) => vfsController.applyNodeStyle([toolbarTarget.id], { color }),
        });
        const vnBorder = vfsController.diagramView?.nodes.find((n) => n.id === toolbarTarget.id);
        actions.push({
          icon: 'border',
          label: t('selectionToolbar.border'),
          onClick: () => {},
          border: { width: vnBorder?.borderWidth ?? 2, style: vnBorder?.borderStyle ?? 'solid' },
          borderWidths: NODE_BORDER_WIDTHS,
          onPickBorderWidth: (width) => vfsController.applyNodeStyle([toolbarTarget.id], { borderWidth: width }),
          onPickBorderStyle: (style) => vfsController.applyNodeStyle([toolbarTarget.id], { borderStyle: style }),
          onClearBorder: () => vfsController.applyNodeStyle([toolbarTarget.id], { borderWidth: null, borderStyle: null }),
          borderStyleLabels: {
            solid: t('selectionToolbar.borderSolid'),
            dashed: t('selectionToolbar.borderDashed'),
            dotted: t('selectionToolbar.borderDotted'),
          },
        });
        const vnFont = vfsController.diagramView?.nodes.find((n) => n.id === toolbarTarget.id);
        actions.push({
          icon: 'font',
          label: t('selectionToolbar.font'),
          onClick: () => {},
          font: { family: vnFont?.fontFamily ?? NODE_FONT_FAMILIES[0].value, size: vnFont?.fontSize ?? 0 },
          fontFamilies: NODE_FONT_FAMILIES,
          fontSizes: NODE_FONT_SIZES,
          onPickFontFamily: (family) => vfsController.applyNodeStyle([toolbarTarget.id], { fontFamily: family }),
          onPickFontSize: (size) => vfsController.applyNodeStyle([toolbarTarget.id], { fontSize: size }),
          onClearFont: () => vfsController.applyNodeStyle([toolbarTarget.id], { fontFamily: null, fontSize: null }),
        });
        actions.push({
          icon: 'copyStyle',
          label: t('selectionToolbar.copyStyle'),
          onClick: () => {
            const vn = vfsController.diagramView?.nodes.find((n) => n.id === toolbarTarget.id);
            useFormatPainterStore.getState().copyStyle({
              color: vn?.color ?? null,
              borderWidth: vn?.borderWidth ?? null,
              borderStyle: vn?.borderStyle ?? null,
              fontFamily: vn?.fontFamily ?? null,
              fontSize: vn?.fontSize ?? null,
            });
          },
        });
        if (copiedStyle) {
          actions.push({
            icon: 'pasteStyle',
            label: t('selectionToolbar.pasteStyle'),
            onClick: () => vfsController.applyNodeStyle([toolbarTarget.id], copiedStyle),
          });
        }
      }
      const targetData = shapes.find((s) => s.id === toolbarTarget.id)?.data;
      // An architecture element that opens a deeper level (system → containers, container → components).
      if (targetData && isArchElementViewModel(targetData)) {
        const view = vfsController.diagramView;
        const openedId = activeModel?.archElements?.[targetData.domainId]?.instanceOf ?? targetData.domainId;
        const levels = archLevelsOpenedBy({ type: targetData.elementType, external: targetData.external })
          .filter((level) => !(view?.archScopeId === openedId && view.archLevel === level && !view.archOnly));
        actions.unshift(...levels.map((level) => ({
          icon: level === 'SYSTEM_CONTEXT' ? ('context' as const) : ('open' as const),
          label: t(`architecture.open.${level}`),
          onClick: () => openArchitectureLevel(openedId, level),
        })));
        const opened = activeModel?.archElements?.[openedId];
        if (opened && canShowCode(opened)) {
          actions.unshift({ icon: 'open', label: t('architecture.menu.viewCode'), onClick: () => openComponentCode(openedId) });
        }
      }
      // Why it is the way it is: the decisions about this element (ADR-0023).
      const aboutId =
        vfsController.diagramView?.nodes.find((vn) => vn.id === toolbarTarget.id)?.elementId ||
        (targetData as { domainId?: string } | undefined)?.domainId;
      if (aboutId && !vfsController.isStandalone && listLinkTargets(activeModel, undefined).some((x) => x.id === aboutId)) {
        actions.push({
          icon: 'decisions',
          label: t('selectionToolbar.decisions'),
          onClick: () => useUiStore.getState().openDecisionsAbout(aboutId),
        });
      }
      const isOval = !!targetData && isErAttributeViewModel(targetData);
      // On an architecture diagram this only takes the element off it.
      const deleteLabel = targetData && isArchElementViewModel(targetData)
        ? t('contextMenu.node.removeFromDiagram')
        : t('selectionToolbar.delete');
      // The subject of a context diagram cannot be taken off it.
      const isFocus = !!targetData && isArchElementViewModel(targetData) && archFocusOf(vfsController.diagramView) === targetData.domainId;
      if (!isFocus) actions.push({ icon: 'delete', label: deleteLabel, danger: true, onClick: () => isOval ? vfsController.deleteElementFromModel(toolbarTarget.id) : vfsController.removeNodeFromDiagram(toolbarTarget.id) });
      return actions;
    }
    const selEdge = edges.find((e) => e.id === toolbarTarget.id);
    // Same fallback the renderer uses, so the popover highlights what's drawn.
    const currentRouting = resolveRoutingMode(selEdge?.routingMode);
    // Association-family edges open the inline panel for the common multiplicity/role
    // edits; every other kind keeps the full modal (kind change, anchor picker, etc.).
    const inlineEligible = !!selEdge && INLINE_PANEL_KINDS.has(selEdge.kind);
    const isErLine = selEdge?.kind === 'ER_PARTICIPATION' || selEdge?.kind === 'ER_ISA_SUPER' || selEdge?.kind === 'ER_ISA_SUB';
    const archKey = selEdge?.kind === 'ARCH_RELATION'
      ? vfsController.edges.find((ve) => ve.id === selEdge.id)?.data.domainId
      : undefined;
    // A line that stands for several relations, or for steps, has no direction of its own to reverse.
    const isArchSummary = !!archKey && !archKey.startsWith('rel:');
    return [
      ...(isErLine || isArchSummary
        ? []
        : [{ icon: 'reverse' as const, label: t('selectionToolbar.reverse'), onClick: () => vfsController.reverseEdgeById(toolbarTarget.id) }]),
      {
        icon: 'routing',
        label: t('selectionToolbar.routing'),
        onClick: () => {},
        routing: currentRouting,
        onPickRouting: (mode) => vfsController.updateEdgeRoutingMode(toolbarTarget.id, mode),
        routingLabels: {
          straight: t('selectionToolbar.routingStraight'),
          orthogonal: t('selectionToolbar.routingOrthogonal'),
          curved: t('selectionToolbar.routingCurved'),
        },
      },
      {
        icon: 'color',
        label: t('selectionToolbar.color'),
        onClick: () => {},
        swatches: NODE_COLOR_SWATCHES,
        onPickColor: (color) => vfsController.updateEdgeStyle(toolbarTarget.id, { color }),
      },
      {
        icon: 'border',
        label: t('selectionToolbar.stroke'),
        onClick: () => {},
        border: { width: selEdge?.lineWidth ?? 2, style: selEdge?.lineStyle ?? 'solid' },
        borderWidths: NODE_BORDER_WIDTHS,
        onPickBorderWidth: (width) => vfsController.updateEdgeStyle(toolbarTarget.id, { lineWidth: width }),
        onPickBorderStyle: (style) => vfsController.updateEdgeStyle(toolbarTarget.id, { lineStyle: style }),
        onClearBorder: () => vfsController.updateEdgeStyle(toolbarTarget.id, { color: null, lineWidth: null, lineStyle: null }),
        borderStyleLabels: {
          solid: t('selectionToolbar.borderSolid'),
          dashed: t('selectionToolbar.borderDashed'),
          dotted: t('selectionToolbar.borderDotted'),
        },
      },
      {
        icon: 'font',
        label: t('selectionToolbar.font'),
        onClick: () => {},
        font: { family: selEdge?.fontFamily ?? NODE_FONT_FAMILIES[0].value, size: selEdge?.fontSize ?? 0 },
        fontFamilies: NODE_FONT_FAMILIES,
        fontSizes: NODE_FONT_SIZES,
        onPickFontFamily: (family) => vfsController.updateEdgeStyle(toolbarTarget.id, { fontFamily: family }),
        onPickFontSize: (size) => vfsController.updateEdgeStyle(toolbarTarget.id, { fontSize: size }),
        onClearFont: () => vfsController.updateEdgeStyle(toolbarTarget.id, { fontFamily: null, fontSize: null }),
      },
      {
        icon: 'copyStyle',
        label: t('selectionToolbar.copyStyle'),
        onClick: () => useFormatPainterStore.getState().copyStyle({
          color: selEdge?.color ?? null,
          borderWidth: selEdge?.lineWidth ?? null,
          borderStyle: selEdge?.lineStyle ?? null,
          fontFamily: selEdge?.fontFamily ?? null,
          fontSize: selEdge?.fontSize ?? null,
        }),
      },
      ...(copiedStyle
        ? [{
            icon: 'pasteStyle' as const,
            label: t('selectionToolbar.pasteStyle'),
            onClick: () => vfsController.updateEdgeStyle(toolbarTarget.id, {
              color: copiedStyle.color,
              lineWidth: copiedStyle.borderWidth,
              lineStyle: copiedStyle.borderStyle,
              fontFamily: copiedStyle.fontFamily,
              fontSize: copiedStyle.fontSize,
            }),
          }]
        : []),
      {
        icon: 'properties',
        label: t('selectionToolbar.properties'),
        onClick: () => {
          if (isErLine) {
            openErEdgeProps(toolbarTarget.id);
            return;
          }
          if (archKey) useUiStore.getState().openArchRelationProps(archKey);
          else if (inlineEligible) openInlineEdgePanel(toolbarTarget.id);
          else openVfsEdgeAction(toolbarTarget.id, buildAnchorSnapshot(toolbarTarget.id));
        },
      },
      {
        icon: 'delete',
        // On an architecture diagram the line is the relationship itself: say so.
        label: archKey?.startsWith('step:') ? t('architecture.menu.deleteSteps')
          : vfsController.vfsFile?.diagramType === 'ARCHITECTURE_DIAGRAM' ? t('architecture.modal.delete')
          : t('selectionToolbar.delete'),
        danger: true,
        onClick: () => vfsController.deleteEdgeById(toolbarTarget.id),
      },
    ];
  }, [toolbarTarget, shapes, edges, activeModel, vfsController, openSSoTClassEditor, openVfsEdgeAction, openErEdgeProps, openInlineEdgePanel, openInlineClassPanel, openInlineUseCasePanel, openInlineDomainPanel, openInlineActorPanel, buildAnchorSnapshot, copiedStyle, t]);

  const selectionToolbar = toolbarPos && toolbarActions.length > 0
    ? { x: toolbarPos.x, y: toolbarPos.y, actions: toolbarActions, placement: toolbarTarget?.type === 'edge' ? 'corner' as const : 'above' as const }
    : null;

  return selectionToolbar;
}
