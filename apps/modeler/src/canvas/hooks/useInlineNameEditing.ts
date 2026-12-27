/**
 * Typing a name straight on the canvas: where the editor goes for each kind of
 * shape, and keeping it there while the view moves.
 */
import { useCallback, useEffect, type RefObject } from 'react';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { useUiStore } from '../../store/uiStore';
import { useInlineEditorStore } from '../store/inlineEditorStore';
import {
  isActivityActionViewModel,
  isActivityObjectNodeViewModel,
  isActivityPartitionViewModel,
  isActivityPinViewModel,
  isActivityStructuredViewModel,
  isActorViewModel,
  isLifelineViewModel,
  isMessageViewModel,
  isNoteViewModel,
  isStateViewModel,
  isDeploymentViewModel,
  isInterfaceBallViewModel,
  isObjectInstanceViewModel,
  isPackageViewModel,
  isSystemBoundaryViewModel,
  isUCModuleViewModel,
  isUseCaseViewModel,
  type ActivityPartitionViewModel,
  type AnyNodeViewModel,
  type NodeViewModel,
} from '../../adapters/view-models/node.view-model';
import { getShapeSize } from '../ShapeRouter';
import { worldToScreen } from '../engine/projection';
import { nameEditorPlacement } from '../engine/nameEditorPlacement';
import type { NodeBounds } from '../edges/geometry';
import type { KonvaCanvasControllerResult } from './useKonvaCanvasController';

// Layout constants mirrored from shape files for inline editor positioning
const ACTOR_NAME_H = 18;
const UC_NAME_FONT = 13;
const UC_H_PAD = 16;

/** Where the name editor sits on screen for a shape at `position`. */
function editorScreenPosition(
  stage: Konva.Stage,
  vm: AnyNodeViewModel,
  position: { x: number; y: number },
): { x: number; y: number } {
  // A package has no size of its own, and its name is on its tab.
  const at = nameEditorPlacement(vm, position, isPackageViewModel(vm) ? 0 : getShapeSize(vm).height);
  const screen = worldToScreen(stage, at);
  return { x: screen.x, y: screen.y + (at.screenDy ?? 0) * stage.scaleY() };
}

interface InlineNameEditingInput {
  shapes: KonvaCanvasControllerResult['shapes'];
  stageRef: RefObject<Konva.Stage | null>;
  viewport: unknown;
  positionOverrides: Map<string, { x: number; y: number }>;
  boundsMap: Map<string, NodeBounds>;
}

export function useInlineNameEditing({ shapes, stageRef, viewport, positionOverrides, boundsMap }: InlineNameEditingInput) {
  const startInlineEditing = useInlineEditorStore((s) => s.startEditing);
  const updateEditorPosition = useInlineEditorStore((s) => s.updatePosition);
  const isEditing = useInlineEditorStore((s) => s.isEditing);
  const activeNodeId = useInlineEditorStore((s) => s.activeNodeId);

  useEffect(() => {
    if (!isEditing || !activeNodeId) return;

    const shape = shapes.find((s) => s.id === activeNodeId);
    if (!shape) return;

    const stage = stageRef.current;
    if (!stage) return;

    const pos = positionOverrides.get(shape.id) ?? { x: shape.x, y: shape.y };

    updateEditorPosition(editorScreenPosition(stage, shape.data, pos));
  }, [viewport, isEditing, activeNodeId, shapes, positionOverrides, stageRef, updateEditorPosition]);

  const handleClassDblClick = useCallback(
    (shapeId: string) => {
      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape || isNoteViewModel(shape.data)) return;

      const vm = shape.data as NodeViewModel;
      const stage = stageRef.current;
      if (!stage) return;

      const H_PAD = 10;
      const NAME_H = 22;
      const layout = getShapeSize(vm);
      const screenPos = editorScreenPosition(stage, vm, positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y });

      const nameText = vm.sublabel ? `${vm.label}${vm.sublabel}` : vm.label;
      const textWidth = Math.min(layout.width - 2 * H_PAD, 400);
      const textHeight = NAME_H;

      const onRename = vm.metadata?.onRename as ((name: string, generics?: string) => void) | undefined;
      
      if (onRename) {
        startInlineEditing(
          shapeId,
          nameText,
          'name',
          { x: screenPos.x, y: screenPos.y },
          { width: textWidth, height: textHeight },
          onRename,
        );
      }
    },
    [shapes, stageRef, startInlineEditing, positionOverrides],
  );

  const handleNoteDblClick = useCallback(
    (shapeId: string, _e: KonvaEventObject<MouseEvent>) => {
      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape || !isNoteViewModel(shape.data)) return;

      const vm = shape.data;
      const stage = stageRef.current;
      if (!stage) return;

      const NOTE_H_PAD = 8;
      const NOTE_V_PAD = 8;
      const NOTE_TITLE_H = 32;
      const NOTE_W = 224;

      const pos = positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y };
      const screenPos = editorScreenPosition(stage, vm, pos);

      const textWidth = NOTE_W - 2 * NOTE_H_PAD - 12;
      const textHeight = NOTE_TITLE_H - NOTE_V_PAD;

      if (vm.onSave) {
        startInlineEditing(
          shapeId,
          vm.title ?? '',
          'title',
          { x: screenPos.x, y: screenPos.y },
          { width: textWidth, height: textHeight },
          (newTitle) => vm.onSave!({ title: newTitle }),
        );
      }
    },
    [shapes, stageRef, startInlineEditing, positionOverrides],
  );

  const handlePartitionDblClick = useCallback(
    (shapeId: string) => {
      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape || !isActivityPartitionViewModel(shape.data)) return;
      const vm = shape.data as ActivityPartitionViewModel;
      const stage = stageRef.current;
      if (!stage) return;
      const pos = positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y };
      const bounds = boundsMap.get(shapeId);
      const screenPos = editorScreenPosition(stage, vm, pos);
      const scale = stage.scaleX();
      const width = (bounds?.width ?? vm.width) * scale;
      if (vm.onRename) {
        startInlineEditing(
          shapeId,
          vm.name,
          'name',
          { x: screenPos.x, y: screenPos.y },
          { width, height: 28 * scale },
          (text) => vm.onRename!(text),
        );
      }
    },
    [shapes, stageRef, positionOverrides, boundsMap, startInlineEditing],
  );

  const startElementRename = useCallback(
    (shapeId: string) => {
      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape) return;
      const vm = shape.data;
      const stage = stageRef.current;
      if (!stage) return;
      const pos = positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y };
      const screenPos = editorScreenPosition(stage, vm, pos);

      if (isActorViewModel(vm)) {
        const { width } = getShapeSize(vm);
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width, height: ACTOR_NAME_H },
            (text) => vm.onRename!(text));
        }
      } else if (isUseCaseViewModel(vm)) {
        const { width } = getShapeSize(vm);
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: width - UC_H_PAD * 2, height: UC_NAME_FONT + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isSystemBoundaryViewModel(vm)) {
        const { width } = getShapeSize(vm);
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: Math.min(width - 20, 280), height: 22 },
            (text) => vm.onRename!(text));
        }
      } else if (isPackageViewModel(vm)) {
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: Math.max(110, vm.name.length * 8 + 24), height: 20 },
            (text) => vm.onRename!(text));
        }
      } else if (isUCModuleViewModel(vm)) {
        // Tab is 100px wide; title sits in the upper half of the tab (above body)
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: 90, height: 14 },
            (text) => vm.onRename!(text));
        }
      } else if (isLifelineViewModel(vm)) {
        // Lifeline name sits centered in the head box.
        const LIFELINE_NAME_FONT = 13;
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: vm.headWidth - 8, height: LIFELINE_NAME_FONT + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isMessageViewModel(vm)) {
        // Inline-rename only the name; the "N:" prefix + guard stay in the glyph.
        const MSG_LABEL_H = 16;
        if (vm.isSelfMessage) {
          // Label sits to the right of the self-loop band.
          if (vm.onRename) {
            startInlineEditing(shapeId, vm.name, 'name',
              { x: screenPos.x, y: screenPos.y },
              { width: 140, height: MSG_LABEL_H + 4 },
              (text) => vm.onRename!(text));
          }
        } else {
          const labelW = Math.max(40, Math.abs(vm.length));
          if (vm.onRename) {
            startInlineEditing(shapeId, vm.name, 'name',
              { x: screenPos.x, y: screenPos.y },
              { width: labelW, height: MSG_LABEL_H + 4 },
              (text) => vm.onRename!(text));
          }
        }
      } else if (isActivityActionViewModel(vm) || isActivityObjectNodeViewModel(vm)) {
        // The label is centred in the box; edit it in place. Same box layout
        // as the action, so the same positioning applies to the object node.
        const { width } = getShapeSize(vm);
        const fontSize = vm.fontSizeOverride ?? 13;
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.label, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: width - 16, height: fontSize + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isStateViewModel(vm)) {
        const { width } = getShapeSize(vm);
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.label, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: width - 16, height: (vm.fontSizeOverride ?? 13) + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isInterfaceBallViewModel(vm)) {
        // The name hangs under the ball, wider than it.
        startInlineEditing(shapeId, vm.label, 'name',
          { x: screenPos.x, y: screenPos.y },
          { width: 104, height: (vm.fontSizeOverride ?? 13) + 6 },
          (text) => vm.onRename(text));
      } else if (isDeploymentViewModel(vm) || isObjectInstanceViewModel(vm)) {
        const { width } = getShapeSize(vm);
        startInlineEditing(shapeId, vm.label, 'name',
          { x: screenPos.x, y: screenPos.y },
          { width: width - 16, height: (vm.fontSizeOverride ?? 13) + 6 },
          (text) => vm.onRename(text));
      } else if (isActivityStructuredViewModel(vm)) {
        // Header label, same padding as StructuredNodeShape's title Text.
        const fontSize = vm.fontSizeOverride ?? 13;
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: vm.width - 20, height: fontSize + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isActivityPinViewModel(vm)) {
        // The caption sits below the pin square, not centred inside a box
        // (PinShape) — position the editor there instead of reusing the
        // action/object-node box layout.
        const { width } = getShapeSize(vm);
        const fontSize = vm.fontSizeOverride ?? 11;
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.label, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width, height: fontSize + 6 },
            (text) => vm.onRename!(text));
        }
      } else {
        (vm as AnyNodeViewModel & { onOpenProps?: () => void }).onOpenProps?.();
      }
    },
    [shapes, stageRef, positionOverrides, startInlineEditing],
  );

  // A message just drawn opens its name for typing as soon as it is on screen.
  const pendingRenameId = useUiStore((s) => s.pendingRenameId);
  useEffect(() => {
    if (!pendingRenameId) return;
    const drawn = shapes.find((s) => isMessageViewModel(s.data) && s.data.domainId === pendingRenameId);
    if (!drawn) return;
    useUiStore.getState().clearInlineRename();
    startElementRename(drawn.id);
  }, [pendingRenameId, shapes, startElementRename]);

  return { handleClassDblClick, handleNoteDblClick, handlePartitionDblClick, startElementRename };
}
