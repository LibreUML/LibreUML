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
  isSystemBoundaryViewModel,
  isUCModuleViewModel,
  isUseCaseViewModel,
  type ActivityPartitionViewModel,
  type AnyNodeViewModel,
  type NodeViewModel,
} from '../../adapters/view-models/node.view-model';
import { getShapeSize } from '../ShapeRouter';
import { worldToScreen } from '../engine/projection';
import type { NodeBounds } from '../edges/geometry';
import type { KonvaCanvasControllerResult } from './useKonvaCanvasController';

// Layout constants mirrored from shape files for inline editor positioning
const ACTOR_NAME_Y_FROM_TOP = 84; // BODY_BOT(58) + LEG_DY(18) + NAME_GAP(8)
const ACTOR_NAME_H = 18;
const UC_NAME_Y_RATIO = 0.5;     // vertically centred at BASE_H/2
const UC_NAME_FONT = 13;
const UC_H_PAD = 16;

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

    if (isNoteViewModel(shape.data)) {
      const NOTE_H_PAD = 8;
      const NOTE_V_PAD = 8;
      const titleY = NOTE_V_PAD / 2 + 2;
      updateEditorPosition(worldToScreen(stage, { x: pos.x + NOTE_H_PAD, y: pos.y + titleY }));
    } else {
      const H_PAD = 10;
      const layout = getShapeSize(shape.data);
      const nameY = layout.height * 0.15;
      updateEditorPosition(worldToScreen(stage, { x: pos.x + H_PAD, y: pos.y + nameY }));
    }
  }, [viewport, isEditing, activeNodeId, shapes, positionOverrides, stageRef, updateEditorPosition]);

  const handleClassDblClick = useCallback(
    (shapeId: string, e: KonvaEventObject<MouseEvent>) => {
      const shape = shapes.find((s) => s.id === shapeId);
      if (!shape || isNoteViewModel(shape.data)) return;

      const vm = shape.data as NodeViewModel;
      const stage = stageRef.current;
      if (!stage) return;

      const groupNode = e.target.findAncestor('Group');
      if (!groupNode) return;

      const H_PAD = 10;
      const NAME_H = 22;
      
      const groupPos = groupNode.getAbsolutePosition();
      const layout = getShapeSize(vm);
      const nameY = layout.height * 0.15;
      
      const transform = stage.getAbsoluteTransform().copy();
      const screenPos = transform.point({ x: groupPos.x + H_PAD, y: groupPos.y + nameY });
      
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
    [shapes, stageRef, startInlineEditing],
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

      // Use canvas-space position and apply stage transform once (same as useEffect above).
      const pos = positionOverrides.get(shapeId) ?? { x: shape.x, y: shape.y };
      const transform = stage.getAbsoluteTransform().copy();
      const titleY = NOTE_V_PAD / 2 + 2;
      const screenPos = transform.point({ x: pos.x + NOTE_H_PAD, y: pos.y + titleY });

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
      const transform = stage.getAbsoluteTransform().copy();
      const screenPos = transform.point({ x: pos.x, y: pos.y });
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
      const transform = stage.getAbsoluteTransform().copy();

      if (isActorViewModel(vm)) {
        const { width } = getShapeSize(vm);
        const screenPos = transform.point({ x: pos.x, y: pos.y + ACTOR_NAME_Y_FROM_TOP });
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width, height: ACTOR_NAME_H },
            (text) => vm.onRename!(text));
        }
      } else if (isUseCaseViewModel(vm)) {
        const { width, height } = getShapeSize(vm);
        const nameY = height * UC_NAME_Y_RATIO - UC_NAME_FONT / 2;
        const screenPos = transform.point({ x: pos.x + UC_H_PAD, y: pos.y + nameY });
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: width - UC_H_PAD * 2, height: UC_NAME_FONT + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isSystemBoundaryViewModel(vm)) {
        const { width } = getShapeSize(vm);
        const screenPos = transform.point({ x: pos.x + 10, y: pos.y + 4 });
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: Math.min(width - 20, 280), height: 22 },
            (text) => vm.onRename!(text));
        }
      } else if (isUCModuleViewModel(vm)) {
        // Tab is 100px wide; title sits in the upper half of the tab (above body)
        const stageScale = stageRef.current?.scaleX() ?? 1;
        const TAB_H_SCREEN = 24 * stageScale;
        const screenPos = transform.point({ x: pos.x + 4, y: pos.y - 24 + 12 });
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.name, 'name',
            { x: screenPos.x, y: screenPos.y - TAB_H_SCREEN / 2 },
            { width: 90, height: 14 },
            (text) => vm.onRename!(text));
        }
      } else if (isLifelineViewModel(vm)) {
        // Lifeline name sits centered in the head box.
        const LIFELINE_NAME_FONT = 13;
        const nameY = (vm.headHeight - LIFELINE_NAME_FONT) / 2;
        const screenPos = transform.point({ x: pos.x + 4, y: pos.y + nameY });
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
          const screenPos = transform.point({ x: pos.x + 44, y: pos.y + 6 });
          if (vm.onRename) {
            startInlineEditing(shapeId, vm.name, 'name',
              { x: screenPos.x, y: screenPos.y },
              { width: 140, height: MSG_LABEL_H + 4 },
              (text) => vm.onRename!(text));
          }
        } else {
          const labelW = Math.max(40, Math.abs(vm.length));
          // Label box left edge (group-local): 0 rightward, -length leftward.
          const labelLeft = vm.length < 0 ? vm.length : 0;
          const screenPos = transform.point({ x: pos.x + labelLeft, y: pos.y - MSG_LABEL_H - 2 });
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
        const { width, height } = getShapeSize(vm);
        const fontSize = vm.fontSizeOverride ?? 13;
        const screenPos = transform.point({
          x: pos.x + 8,
          y: pos.y + (height - fontSize) / 2,
        });
        if (vm.onRename) {
          startInlineEditing(shapeId, vm.label, 'name',
            { x: screenPos.x, y: screenPos.y },
            { width: width - 16, height: fontSize + 6 },
            (text) => vm.onRename!(text));
        }
      } else if (isActivityStructuredViewModel(vm)) {
        // Header label, same padding as StructuredNodeShape's title Text.
        const fontSize = vm.fontSizeOverride ?? 13;
        const screenPos = transform.point({ x: pos.x + 10, y: pos.y + 4 });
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
        const { width, height } = getShapeSize(vm);
        const fontSize = vm.fontSizeOverride ?? 11;
        const screenPos = transform.point({ x: pos.x, y: pos.y + height - fontSize });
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
