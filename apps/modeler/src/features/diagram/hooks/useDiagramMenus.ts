import { useCallback } from "react";
import type { stereotype } from '../types/diagram.types';
import type { RelationKind } from '../../../core/domain/vfs/vfs.types';
import { useTranslation } from "react-i18next";
import { useUiStore } from "../../../store/uiStore";
import { useWorkspaceStore } from "../../../store/workspace.store";
import { useVFSStore } from "../../../store/project-vfs.store";
import { useModelStore } from "../../../store/model.store";
import type { SemanticModel } from "../../../core/domain/vfs/vfs.types";
import { standaloneModelOps, getLocalModel, ensureLocalModel } from "../../../store/standaloneModelOps";
import { canDuplicateElement } from "../../../store/duplicateSimpleElement";
import { isDiagramView } from "./useVFSCanvasController";
import { addErSpecialization, centerErRelationship, addErAttribute } from "./controllers/erCommands";
import { architectureMenuOptions } from "./architectureMenus";
import { createModelElement, type CreatableKind } from '../services/createElement';
import { addOwnedActivityNode } from '../services/addOwnedActivityNode';
import { undoTransaction } from "../../../core/undo/undoBridge";
import { getOrCreateActivityId } from "../../../store/activityModelOps";
import { SB_DEFAULT_W, SB_DEFAULT_H } from "../../../canvas/shapes/SystemBoundaryShape";
import { SN_DEFAULT_W } from "../../../canvas/shapes/StructuredNodeShape";
import { UCM_DEFAULT_W, UCM_DEFAULT_H } from "../../../canvas/shapes/UCModuleShape";
import type { DiagramView, ViewNode, VFSFile, FragmentKind } from "../../../core/domain/vfs/vfs.types";
import {
  insertFragmentIntoActiveDiagram,
  insertInteractionUseIntoActiveDiagram,
  insertEndpointMessageIntoActiveDiagram,
  insertSelfMessageIntoActiveDiagram,
  insertSelfMessageInActivation,
  reverseMessageInActiveDiagram,
  deleteMessageInActiveDiagram,
  awaitsReplyInActiveDiagram,
  insertReplyInActiveDiagram,
} from "../services/sequenceInserts";
import { draftFile } from '../../../store/draftFile';

export type ContextMenuType = "pane" | "node" | "edge";

export interface ContextMenuState {
  id?: string;
  type: ContextMenuType;
  x: number;
  y: number;
}

interface UseDiagramMenusProps {
  onEditNode: (nodeId: string) => void;
  onEditNote: (nodeId: string) => void;
  onClearCanvas: () => void;
  onEditEdgeMultiplicity: (edgeId: string) => void;
  onGenerateMethods?: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteNodeFromModel: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onReverseEdge: (edgeId: string) => void;
  onChangeEdgeKind: (edgeId: string, kind: string) => void;
  onAddToProject: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  /** Returns the semantic kind ('CLASS', 'INTERFACE', etc.) of a node by its ViewNode.id. */
  getVFSNodeKind: (nodeId: string) => string | undefined;
  /** Returns true if the node's IR element has isExternal: true. */
  getIsNodeExternal: (nodeId: string) => boolean;
  /** Resolves a ViewNode.id to its semantic elementId. */
  getElementId: (nodeId: string) => string | undefined;
  /** True when the active diagram is a standalone .luml file (no project). */
  isStandalone?: boolean;
  /** Active diagram type — drives which pane-menu options are shown. */
  diagramType?: string;
  /** Converts screen-space {x,y} to canvas/world-space coordinates. */
  screenToCanvas: (screen: { x: number; y: number }) => { x: number; y: number };
  /** Creates what a palette tool creates, centred on a canvas point. */
  onAddFromPalette: (stereotype: stereotype, point: { x: number; y: number }) => void;
  /** What an edge of the diagram stands for. */
  getEdge: (viewEdgeId: string) => { kind: RelationKind; relationId: string } | undefined;
}

export const useDiagramMenus = ({
  onEditNode,
  onEditNote,
  onClearCanvas,
  onEditEdgeMultiplicity,
  onGenerateMethods,
  onDeleteNode,
  onDeleteNodeFromModel,
  onDeleteEdge,
  onReverseEdge,
  onChangeEdgeKind,
  onAddToProject,
  onDuplicateNode,
  getVFSNodeKind,
  getIsNodeExternal,
  getElementId,
  isStandalone = false,
  diagramType,
  screenToCanvas,
  onAddFromPalette,
  getEdge,
}: UseDiagramMenusProps) => {
  const isUseCaseDiagram = diagramType === 'USE_CASE_DIAGRAM';
  const isDomainModelDiagram = diagramType === 'DOMAIN_MODEL_DIAGRAM';
  const isSequenceDiagram = diagramType === 'SEQUENCE_DIAGRAM';
  const isActivityDiagram = diagramType === 'ACTIVITY_DIAGRAM';
  const isErDiagram = diagramType === 'ER_DIAGRAM';
  const { t } = useTranslation();

  const openSingleGenerator = useUiStore((s) => s.openSingleGenerator);

  // ── VFS node creation for pane context menu ─────────────────────────────────

  const addVFSNode = useCallback(
    (kind: CreatableKind | 'NOTE', position: { x: number; y: number }) => {
      const tabId = useWorkspaceStore.getState().activeTabId;
      if (!tabId) return;

      const freshProject = useVFSStore.getState().project;
      if (!freshProject) return;
      const fileNode = freshProject.nodes[tabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      const freshContent = (fileNode as VFSFile).content;
      if (!isDiagramView(freshContent)) return;
      const freshView = freshContent as DiagramView;

      const isStandaloneFile = (fileNode as VFSFile).standalone === true;
      let semanticId = '';

      // Notes have no semantic backing
      if (kind !== 'NOTE') {
        if (isStandaloneFile) {
          ensureLocalModel(tabId);
        } else if (!useModelStore.getState().model) {
          useModelStore.getState().initModel(freshProject.domainModelId ?? crypto.randomUUID());
        }
        const model = isStandaloneFile ? getLocalModel(tabId) : useModelStore.getState().model;
        if (!model) return;
        const ops = isStandaloneFile ? standaloneModelOps(tabId) : useModelStore.getState();
        semanticId = createModelElement(kind, ops, model, !isStandaloneFile && !!(fileNode as VFSFile).isExternal);
      }

      const viewNode: ViewNode = {
        id: crypto.randomUUID(),
        elementId: semanticId,
        x: position.x,
        y: position.y,
        ...(kind === 'NOTE' ? { noteTitle: 'Note', content: 'Write here more details' } : {}),
        ...(kind === 'SYSTEM_BOUNDARY' ? { width: SB_DEFAULT_W, height: SB_DEFAULT_H } : {}),
        ...(kind === 'UC_MODULE' ? { width: UCM_DEFAULT_W, height: UCM_DEFAULT_H } : {}),
      };

      useVFSStore.getState().updateFileContent(tabId, {
        ...freshView,
        nodes: [...freshView.nodes, viewNode],
      });
    },
    [],
  );

  // ── Fragment insertion (sequence diagrams) ────────────────────────────────

  const addFragmentToDiagram = useCallback(
    (fragmentKind: FragmentKind) => insertFragmentIntoActiveDiagram(fragmentKind),
    [],
  );

  // ── Interaction use (`ref`) insertion (sequence diagrams) ─────────────────

  const addInteractionUse = useCallback(() => insertInteractionUseIntoActiveDiagram(), []);

  // ── State invariant insertion (sequence diagrams) ─────────────────────────

  const addStateInvariant = useCallback(
    (lifelineNodeId: string) => {
      const tabId = useWorkspaceStore.getState().activeTabId;
      if (!tabId) return;

      const lifelineId = getElementId(lifelineNodeId);
      if (!lifelineId) return;

      const project = useVFSStore.getState().project;
      if (!project) return;
      const fileNode = project.nodes[tabId];
      if (!fileNode || fileNode.type !== 'FILE') return;

      const isStandaloneFile = (fileNode as VFSFile).standalone === true;
      const activeModel = isStandaloneFile
        ? getLocalModel(tabId)
        : useModelStore.getState().model;
      if (!activeModel?.lifelines?.[lifelineId]) return;

      // Anchor the invariant below the last message so it lands on the timeline.
      const afterSequenceNumber = Object.keys(activeModel.messages ?? {}).length;

      const payload = {
        name: '',
        lifelineId,
        constraint: '',
        afterSequenceNumber,
      };

      const newId = isStandaloneFile
        ? standaloneModelOps(tabId).createStateInvariant(payload)
        : useModelStore.getState().createStateInvariant(payload);

      // Open the editor immediately so the user types the constraint.
      useUiStore.getState().openStateInvariantProps(newId);
    },
    [getElementId],
  );

  // ── Input/output pin insertion (activity diagrams, A6.2) ──────────────────
  //
  // Unlike every other activity node, a pin is never dragged from the
  // palette (VFS_DROP_CONFIG has no entry for it) — it has no meaning without
  // an owner, so it is created from the owner action's own context menu
  // instead, one undo step covering both the IR node and its ViewNode, same
  // bridging pattern as `reorderActivityPartition`.

  const addActivityPin = useCallback(
    (actionNodeId: string, pinKind: 'INPUT_PIN' | 'OUTPUT_PIN') => {
      const tabId = useWorkspaceStore.getState().activeTabId;
      if (!tabId) return;

      const ownerActionId = getElementId(actionNodeId);
      if (!ownerActionId) return;

      const project = useVFSStore.getState().project;
      if (!project) return;
      const fileNode = project.nodes[tabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      const currentView = (fileNode as VFSFile).content;
      if (!isDiagramView(currentView)) return;

      const ownerViewNode = currentView.nodes.find((vn) => vn.id === actionNodeId);
      if (!ownerViewNode) return;

      const isStandaloneFile = (fileNode as VFSFile).standalone === true;
      const activeModel = isStandaloneFile ? getLocalModel(tabId) : useModelStore.getState().model;
      if (!activeModel) return;

      const siblingCount = currentView.nodes.filter(
        (vn) => activeModel.activityNodes?.[vn.elementId]?.ownerActionId === ownerActionId
          && activeModel.activityNodes?.[vn.elementId]?.activityType === pinKind,
      ).length;
      const position = {
        x: ownerViewNode.x + (pinKind === 'INPUT_PIN' ? -36 : 140),
        y: ownerViewNode.y + siblingCount * 26,
      };

      const pinId = addOwnedActivityNode({
        fileId: tabId,
        isStandalone: isStandaloneFile,
        label: pinKind === 'INPUT_PIN' ? 'Add Input Pin' : 'Add Output Pin',
        activityType: pinKind,
        owner: { ownerActionId },
        position,
        viewNodes: currentView.nodes,
      });

      // Open the parameter picker immediately, same as state invariant opens
      // its editor right after creation.
      useUiStore.getState().openActivityPinProps(pinId);
    },
    [getElementId],
  );

  // ── Expansion node insertion (activity diagrams, v1.1) ─────────────────────
  //
  // Same reasoning as the pin above, one level up: an expansion node has no
  // meaning without its region, so it is created from the region's own
  // context menu instead of dragged from the palette (VFS_DROP_CONFIG has no
  // entry for it) — `ownerRegionId` instead of `ownerActionId`, and it opens
  // the classifier picker (reusing the object node's modal/field) instead of
  // a parameter picker, since a region has no operation to pick parameters
  // from.

  const addActivityExpansionNode = useCallback(
    (regionNodeId: string, expansionKind: 'INPUT_EXPANSION_NODE' | 'OUTPUT_EXPANSION_NODE') => {
      const tabId = useWorkspaceStore.getState().activeTabId;
      if (!tabId) return;

      const ownerRegionId = getElementId(regionNodeId);
      if (!ownerRegionId) return;

      const project = useVFSStore.getState().project;
      if (!project) return;
      const fileNode = project.nodes[tabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      const currentView = (fileNode as VFSFile).content;
      if (!isDiagramView(currentView)) return;

      const ownerViewNode = currentView.nodes.find((vn) => vn.id === regionNodeId);
      if (!ownerViewNode) return;

      const isStandaloneFile = (fileNode as VFSFile).standalone === true;
      const activeModel = isStandaloneFile ? getLocalModel(tabId) : useModelStore.getState().model;
      if (!activeModel) return;

      const siblingCount = currentView.nodes.filter(
        (vn) => activeModel.activityNodes?.[vn.elementId]?.ownerRegionId === ownerRegionId
          && activeModel.activityNodes?.[vn.elementId]?.activityType === expansionKind,
      ).length;
      const regionWidth = ownerViewNode.width ?? SN_DEFAULT_W;
      const position = {
        x: ownerViewNode.x + (expansionKind === 'INPUT_EXPANSION_NODE' ? -36 : regionWidth + 20),
        y: ownerViewNode.y + siblingCount * 26,
      };

      const nodeId = addOwnedActivityNode({
        fileId: tabId,
        isStandalone: isStandaloneFile,
        label: expansionKind === 'INPUT_EXPANSION_NODE' ? 'Add Input Expansion Node' : 'Add Output Expansion Node',
        activityType: expansionKind,
        owner: { ownerRegionId },
        position,
        viewNodes: currentView.nodes,
      });

      // Open the classifier picker immediately, same as the pin above opens
      // its own parameter picker right after creation.
      useUiStore.getState().openActivityObjectNodeProps(nodeId);
    },
    [getElementId],
  );

  // ── Found / Lost message insertion (sequence diagrams) ────────────────────

  const addEndpointMessage = useCallback(
    (lifelineNodeId: string, variant: 'found' | 'lost') =>
      insertEndpointMessageIntoActiveDiagram(variant, getElementId(lifelineNodeId)),
    [getElementId],
  );

  const addSelfMessage = useCallback(
    (lifelineNodeId: string, dropY?: number) =>
      insertSelfMessageIntoActiveDiagram(getElementId(lifelineNodeId), dropY),
    [getElementId],
  );

  // ── Activity (diagram-level) properties (ADR-0010) ─────────────────────────

  /**
   * Opens the modal for the Activity behind the active diagram file. Reads
   * first, without touching the undo stack — an empty canvas has no Activity
   * yet, and only then does this fall back to creating one (getOrCreateActivityId,
   * same helper the palette-drop path uses), wrapped in its own transaction.
   */
  /** The properties of the machine this diagram draws; an empty diagram gets one. */
  const openStateMachineProps = useCallback(() => {
    const tabId = useWorkspaceStore.getState().activeTabId;
    if (!tabId) return;
    const fileNode = useVFSStore.getState().project?.nodes[tabId];
    if (!fileNode || fileNode.type !== 'FILE' || !isDiagramView((fileNode as VFSFile).content)) return;
    const view = (fileNode as VFSFile).content as DiagramView;
    const isStandaloneFile = (fileNode as VFSFile).standalone === true;
    if (isStandaloneFile) ensureLocalModel(tabId);
    const model = isStandaloneFile ? getLocalModel(tabId) : useModelStore.getState().model;
    if (!model) return;
    const ops = isStandaloneFile ? standaloneModelOps(tabId) : useModelStore.getState();
    const machineId =
      view.nodes.map((vn) => model.stateVertices?.[vn.elementId]?.stateMachineId).find(Boolean) ??
      ops.createStateMachine({ name: 'State Machine' });
    useUiStore.getState().openStateMachineProps(machineId);
  }, []);

  const openActivityDiagramProps = useCallback(() => {
    const tabId = useWorkspaceStore.getState().activeTabId;
    if (!tabId) return;
    const project = useVFSStore.getState().project;
    const fileNode = project?.nodes[tabId];
    if (!fileNode || fileNode.type !== 'FILE' || !isDiagramView((fileNode as VFSFile).content)) return;
    const view = (fileNode as VFSFile).content as DiagramView;
    const isStandaloneFile = (fileNode as VFSFile).standalone === true;
    const model = isStandaloneFile ? getLocalModel(tabId) : useModelStore.getState().model;
    if (!model) return;

    const existingId = view.nodes
      .map((vn) => model.activityNodes?.[vn.elementId]?.activityId ?? model.activityPartitions?.[vn.elementId]?.activityId)
      .find((id): id is string => !!id);
    if (existingId) {
      useUiStore.getState().openActivityProps(existingId);
      return;
    }

    let createdId = '';
    const create = (m: SemanticModel | null | undefined) => {
      if (m) createdId = getOrCreateActivityId(m, view.nodes, 'Activity');
    };
    undoTransaction({
      label: 'Create Activity',
      scope: isStandaloneFile ? tabId : 'global',
      mutations: [isStandaloneFile
        ? { store: 'vfs', mutate: (draft) => create(draftFile(draft, tabId)?.localModel) }
        : { store: 'model', mutate: (draft) => create(draft.model) }],
    });
    if (createdId) useUiStore.getState().openActivityProps(createdId);
  }, []);

  // ── getMenuOptions ────────────────────────────────────────────────────────

  const getMenuOptions = useCallback(
    (menu: ContextMenuState | null): { label: string; onClick: () => void; danger?: boolean }[] => {
      if (!menu) return [];

      if (diagramType === "ARCHITECTURE_DIAGRAM") {
        const tabId = useWorkspaceStore.getState().activeTabId;
        return tabId
          ? architectureMenuOptions(menu, {
              t,
              fileId: tabId,
              position: screenToCanvas({ x: menu.x, y: menu.y }),
              onRemoveNode: onDeleteNode,
              onDeleteNodeFromModel,
              onDeleteEdge,
              onReverseEdge,
            })
          : [];
      }

      if (menu.type === "pane") {
        const pos = () => screenToCanvas({ x: menu.x, y: menu.y });
        if (isUseCaseDiagram) {
          return [
            { label: t("contextMenu.pane.addActor"),          onClick: () => addVFSNode("ACTOR", pos()) },
            { label: t("contextMenu.pane.addUseCase"),        onClick: () => addVFSNode("USE_CASE", pos()) },
            { label: t("contextMenu.pane.addSystemBoundary"), onClick: () => addVFSNode("SYSTEM_BOUNDARY", pos()) },
            { label: t("contextMenu.pane.addModule"),         onClick: () => addVFSNode("UC_MODULE", pos()) },
            { label: t("contextMenu.pane.addNote"),           onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),       onClick: onClearCanvas, danger: true },
          ];
        }
        if (isDomainModelDiagram) {
          return [
            { label: t("contextMenu.pane.addDomainEntity"), onClick: () => addVFSNode("DOMAIN_ENTITY", pos()) },
            { label: t("contextMenu.pane.addNote"),         onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),     onClick: onClearCanvas, danger: true },
          ];
        }
        if (isErDiagram) {
          return [
            { label: t("contextMenu.pane.addErEntity"),       onClick: () => addVFSNode("ER_ENTITY", pos()) },
            { label: t("contextMenu.pane.addErRelationship"), onClick: () => addVFSNode("ER_RELATIONSHIP", pos()) },
            { label: t("contextMenu.pane.addNote"),           onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),       onClick: onClearCanvas, danger: true },
          ];
        }
        if (diagramType === "STATE_MACHINE_DIAGRAM") {
          const add = (stereotype: stereotype) => () => onAddFromPalette(stereotype, pos());
          return [
            { label: t("contextMenu.pane.addState"),        onClick: add("sm_state") },
            { label: t("contextMenu.pane.addInitialState"), onClick: add("sm_initial") },
            { label: t("contextMenu.pane.addFinalState"),   onClick: add("sm_final") },
            { label: t("contextMenu.pane.addChoice"),       onClick: add("sm_choice") },
            { label: t("contextMenu.pane.addNote"),         onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.machineProperties"), onClick: openStateMachineProps },
            { label: t("contextMenu.pane.cleanCanvas"),     onClick: onClearCanvas, danger: true },
          ];
        }
        if (diagramType === "OBJECT_DIAGRAM") {
          return [
            { label: t("contextMenu.pane.addObject"),   onClick: () => onAddFromPalette("ob_object", pos()) },
            { label: t("contextMenu.pane.addNote"),     onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"), onClick: onClearCanvas, danger: true },
          ];
        }
        if (diagramType === "PACKAGE_DIAGRAM") {
          return [
            { label: t("contextMenu.pane.addPackage"),  onClick: () => onAddFromPalette("package", pos()) },
            { label: t("contextMenu.pane.addNote"),     onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"), onClick: onClearCanvas, danger: true },
          ];
        }
        if (diagramType === "COMPONENT_DIAGRAM") {
          const add = (stereotype: stereotype) => () => onAddFromPalette(stereotype, pos());
          return [
            { label: t("contextMenu.pane.addComponent"), onClick: add("cm_component") },
            { label: t("contextMenu.pane.addInterface"), onClick: add("cm_interface") },
            { label: t("contextMenu.pane.addNote"),      onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),  onClick: onClearCanvas, danger: true },
          ];
        }
        if (diagramType === "DEPLOYMENT_DIAGRAM") {
          const add = (stereotype: stereotype) => () => onAddFromPalette(stereotype, pos());
          return [
            { label: t("contextMenu.pane.addDeploymentNode"), onClick: add("dp_node") },
            { label: t("contextMenu.pane.addDevice"),         onClick: add("dp_device") },
            { label: t("contextMenu.pane.addEnvironment"),    onClick: add("dp_environment") },
            { label: t("contextMenu.pane.addArtifact"),       onClick: add("dp_artifact") },
            { label: t("contextMenu.pane.addComponent"),      onClick: add("dp_component") },
            { label: t("contextMenu.pane.addNote"),           onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),       onClick: onClearCanvas, danger: true },
          ];
        }
        if (isActivityDiagram) {
          return [
            { label: t("contextMenu.pane.activityProperties"), onClick: openActivityDiagramProps },
            { label: t("contextMenu.pane.addNote"),             onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),         onClick: onClearCanvas, danger: true },
          ];
        }
        if (isSequenceDiagram) {
          return [
            { label: t("contextMenu.pane.insertAltFragment"),      onClick: () => addFragmentToDiagram("ALT") },
            { label: t("contextMenu.pane.insertOptFragment"),      onClick: () => addFragmentToDiagram("OPT") },
            { label: t("contextMenu.pane.insertLoopFragment"),     onClick: () => addFragmentToDiagram("LOOP") },
            { label: t("contextMenu.pane.insertParFragment"),      onClick: () => addFragmentToDiagram("PAR") },
            { label: t("contextMenu.pane.insertSeqFragment"),      onClick: () => addFragmentToDiagram("SEQ") },
            { label: t("contextMenu.pane.insertBreakFragment"),    onClick: () => addFragmentToDiagram("BREAK") },
            { label: t("contextMenu.pane.insertCriticalFragment"), onClick: () => addFragmentToDiagram("CRITICAL") },
            { label: t("contextMenu.pane.insertInteractionUse"),   onClick: () => addInteractionUse() },
            { label: t("contextMenu.pane.addNote"),            onClick: () => addVFSNode("NOTE", pos()) },
            { label: t("contextMenu.pane.cleanCanvas"),        onClick: onClearCanvas, danger: true },
          ];
        }
        return [
          {
            label: t("contextMenu.pane.addClass"),
            onClick: () => addVFSNode("CLASS", pos()),
          },
          {
            label: t("contextMenu.pane.addInterface"),
            onClick: () => addVFSNode("INTERFACE", pos()),
          },
          {
            label: t("contextMenu.pane.addAbstract"),
            onClick: () => addVFSNode("ABSTRACT_CLASS", pos()),
          },
          {
            label: t("contextMenu.pane.addNote"),
            onClick: () => addVFSNode("NOTE", pos()),
          },
          {
            label: t("contextMenu.pane.cleanCanvas"),
            onClick: onClearCanvas,
            danger: true,
          },
        ];
      }

      if (menu.type === "node" && menu.id) {
        const nodeId = menu.id;
        const effectiveType = getVFSNodeKind(nodeId);

        // Sequence messages are edge-like: give them the same edit / reverse /
        // delete interactivity as class-diagram relations. (Messages are derived
        // shapes, so they never reach the ViewNode-based generic items below.)
        if (effectiveType === "MESSAGE") {
          return [
            {
              label: t("contextMenu.node.edit"),
              onClick: () => useUiStore.getState().openMessageProps(nodeId),
            },
            ...(awaitsReplyInActiveDiagram(nodeId)
              ? [{
                  label: t("contextMenu.node.addReply"),
                  onClick: () => insertReplyInActiveDiagram(nodeId),
                }]
              : []),
            {
              label: t("contextMenu.edge.reverse"),
              onClick: () => reverseMessageInActiveDiagram(nodeId),
            },
            {
              label: t("contextMenu.edge.delete"),
              onClick: () => deleteMessageInActiveDiagram(nodeId),
              danger: true,
            },
          ];
        }

        // Activation bars are derived shapes too. The primary action is nesting a
        // self-message INSIDE the execution (a call made during it), which opens
        // the message properties modal to fill in the call name.
        if (effectiveType === "ACTIVATION") {
          return [
            {
              label: t("contextMenu.node.createSelfMessage"),
              onClick: () => insertSelfMessageInActivation(nodeId),
            },
          ];
        }

        const isClassType =
          effectiveType === "CLASS" ||
          effectiveType === "INTERFACE" ||
          effectiveType === "ABSTRACT_CLASS";
        const isPackageType = effectiveType === "PACKAGE";
        const isNoteType = effectiveType === "NOTE";
        const isUseCaseNodeType =
          effectiveType === "ACTOR" ||
          effectiveType === "USECASE" ||
          effectiveType === "SYSTEM_BOUNDARY" ||
          effectiveType === "UC_MODULE";
        const isDomainEntityType = effectiveType === "DOMAIN_ENTITY";
        const isErOwnerType = effectiveType === "ER_ENTITY" || effectiveType === "ER_RELATIONSHIP";
        const isErAttributeType = effectiveType === "ER_ATTRIBUTE";
        const isErType = isErOwnerType || isErAttributeType || effectiveType === "ER_SPECIALIZATION";
        const isLifelineType = effectiveType === "LIFELINE";
        // Activity diagrams (A4): the lane renames through its own header
        // double-click (usePartitionDrop/PartitionShape), not through this menu.
        const isActivityPartitionType = effectiveType === "ACTIVITY_PARTITION";
        const isActivityActionType = effectiveType === "ACTION" || effectiveType === "CALL_OPERATION";
        // An activity parameter node (v1.1) is an object node with a direction:
        // same rename gate and same modal (classifier + direction), only the
        // menu item's label differs.
        const isActivityParameterNodeType = effectiveType === "ACTIVITY_PARAMETER_NODE";
        const isActivityObjectNodeType = effectiveType === "OBJECT_NODE" || isActivityParameterNodeType;
        const isTrueActivityPinType = effectiveType === "INPUT_PIN" || effectiveType === "OUTPUT_PIN";
        // Expansion nodes (v1.1) share the pin's shape/interaction (small
        // square, owned, rename-only) but trace to a classifier, not a
        // parameter — `isActivityPinType` below stays the broad "renders as
        // a pin square" gate used by generic checks; the two are told apart
        // below only where the context-menu item itself actually differs.
        const isActivityExpansionNodeType =
          effectiveType === "INPUT_EXPANSION_NODE" || effectiveType === "OUTPUT_EXPANSION_NODE";
        const isActivityPinType = isTrueActivityPinType || isActivityExpansionNodeType;
        const isActivityExpansionRegionType = effectiveType === "EXPANSION_REGION";
        const isActivityStructuredType =
          effectiveType === "LOOP_NODE" || effectiveType === "CONDITIONAL_NODE" || effectiveType === "SEQUENCE_NODE" ||
          effectiveType === "INTERRUPTIBLE_REGION" || isActivityExpansionRegionType;
        // SEQUENCE_NODE/INTERRUPTIBLE_REGION/EXPANSION_REGION have nothing to
        // test — only these two get the modal (EXPANSION_REGION gets its own
        // "Edit Mode" item below instead).
        const isTestableStructuredType = effectiveType === "LOOP_NODE" || effectiveType === "CONDITIONAL_NODE";
        // Control/decision/fork-join glyphs carry no label (nodeKindDescriptors:
        // "a filled circle has nothing to edit") — nothing for this item to open.
        const isLabellessActivityType = [
          "INITIAL", "ACTIVITY_FINAL", "FLOW_FINAL", "DECISION", "MERGE", "FORK", "JOIN",
        ].includes(effectiveType ?? "")
          // State machine pseudostates are just as wordless.
          || (!!effectiveType?.startsWith("SM_") && effectiveType !== "SM_STATE");
        const isStateType = effectiveType === "SM_STATE";
        const isDeploymentType = ["DEPLOYMENT_NODE", "ARTIFACT", "COMPONENT"].includes(effectiveType ?? "");
        const isObjectType = effectiveType === "OBJECT_INSTANCE";
        const isNodeExternal = getIsNodeExternal(nodeId);

        const baseOptions: { label: string; onClick: () => void; danger?: boolean; icon?: string }[] = [];

        if (!isNoteType && !isLifelineType && !isActivityPartitionType && !isLabellessActivityType && !isErType) {
          baseOptions.push({
            label: (isPackageType || isStateType || isDeploymentType || isObjectType || isUseCaseNodeType || isDomainEntityType || isActivityActionType || isActivityObjectNodeType || isActivityPinType || isActivityStructuredType) ? t("contextMenu.node.rename") : t("contextMenu.node.edit"),
            onClick: () => onEditNode(nodeId),
          });
        }

        if (isStateType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.stateProperties"),
              onClick: () => useUiStore.getState().openStateProps(elementId),
            });
          }
        }

        if (isObjectType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.objectProperties"),
              onClick: () => useUiStore.getState().openObjectProps(elementId),
            });
          }
        }

        if (isDeploymentType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.deploymentProperties"),
              onClick: () => useUiStore.getState().openDeploymentProps(elementId),
            });
          }
        }

        if (isDomainEntityType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.edit"),
              onClick: () => useUiStore.getState().openDomainEntityProps(elementId),
            });
          }
        }

        // ER diagrams: entities/relationships edit everything in one modal;
        // attributes only toggle their flags here (the ovals are drawn, not typed into).
        if (isErOwnerType) {
          const elementId = getElementId(nodeId);
          const tabId = useWorkspaceStore.getState().activeTabId;
          if (elementId) {
            baseOptions.push({
              label: t("er.menu.properties"),
              onClick: () => effectiveType === "ER_ENTITY"
                ? useUiStore.getState().openErEntityProps(elementId)
                : useUiStore.getState().openErRelationshipProps(elementId),
            });
            baseOptions.push({
              label: t("er.menu.addAttribute"),
              onClick: () => { if (tabId) addErAttribute(tabId, nodeId); },
            });
            if (effectiveType === "ER_ENTITY") {
              baseOptions.push({
                label: t("er.menu.addSpecialization"),
                onClick: () => { if (tabId) addErSpecialization(tabId, nodeId); },
              });
            }
            if (effectiveType === "ER_RELATIONSHIP") {
              baseOptions.push({
                label: t("er.menu.centerRelationship"),
                onClick: () => { if (tabId) centerErRelationship(tabId, nodeId); },
              });
            }
          }
        }
        if (effectiveType === "ER_SPECIALIZATION") {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("er.menu.properties"),
              onClick: () => useUiStore.getState().openErSpecializationProps(elementId),
            });
          }
        }
        if (isErAttributeType) {
          const elementId = getElementId(nodeId);
          const tabId = useWorkspaceStore.getState().activeTabId;
          if (elementId && tabId) {
            const ops = () => (isStandalone ? standaloneModelOps(tabId) : useModelStore.getState());
            const attr = () => (isStandalone ? getLocalModel(tabId) : useModelStore.getState().model)?.erAttributes?.[elementId];
            // Relationship attributes can't be keys (same rule as the modal).
            const erModel = isStandalone ? getLocalModel(tabId) : useModelStore.getState().model;
            const ofRelationship = Object.values(erModel?.erRelationships ?? {}).some((r) => r.attributeIds.includes(elementId));
            if (!ofRelationship) {
              baseOptions.push({
                label: t("er.menu.toggleKey"),
                onClick: () => ops().updateErAttribute(elementId, { isKey: !attr()?.isKey || undefined, isPartialKey: undefined }),
              });
            }
            baseOptions.push({
              label: t("er.menu.addSubAttribute"),
              onClick: () => { addErAttribute(tabId, nodeId); },
            });
            baseOptions.push({
              label: t("er.menu.toggleMultivalued"),
              onClick: () => ops().updateErAttribute(elementId, { isMultivalued: !attr()?.isMultivalued || undefined }),
            });
            baseOptions.push({
              label: t("er.menu.toggleDerived"),
              onClick: () => ops().updateErAttribute(elementId, { isDerived: !attr()?.isDerived || undefined }),
            });
          }
        }

        if (effectiveType === "USECASE") {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.editSpecification"),
              onClick: () => useUiStore.getState().openUseCaseSpec(elementId),
            });
          }
        }

        if (effectiveType === "ACTOR") {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.editActorProperties"),
              onClick: () => useUiStore.getState().openActorProps(elementId),
            });
          }
        }

        // ADR-0010 traceability: action→operation and lane→responsible are
        // set through their own selector modal, not the inline rename above.
        if (isActivityActionType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.linkOperation"),
              onClick: () => useUiStore.getState().openActivityActionProps(elementId),
            });
          }
          // A6.2: pins have no palette tool — an owner is what gives one
          // meaning, so it is created from here instead of dragged in.
          baseOptions.push({
            label: t("contextMenu.node.addInputPin"),
            onClick: () => addActivityPin(nodeId, 'INPUT_PIN'),
          });
          baseOptions.push({
            label: t("contextMenu.node.addOutputPin"),
            onClick: () => addActivityPin(nodeId, 'OUTPUT_PIN'),
          });
        }

        if (isTrueActivityPinType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.linkParameter"),
              onClick: () => useUiStore.getState().openActivityPinProps(elementId),
            });
          }
        }

        // Expansion nodes (v1.1) trace to a classifier, not a parameter —
        // same field/modal as an object node's "Link Classifier…" below.
        if (isActivityExpansionNodeType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.linkClassifier"),
              onClick: () => useUiStore.getState().openActivityObjectNodeProps(elementId),
            });
          }
        }

        // Structured nodes (v1.1): the test/guard is free text, set through
        // its own modal — same reasoning as the pin's parameter trace above.
        // SEQUENCE_NODE has nothing to test, so it never gets this item.
        if (isTestableStructuredType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.editTestCondition"),
              onClick: () => useUiStore.getState().openActivityStructuredProps(elementId),
            });
          }
        }

        // EXPANSION_REGION (v1.1): mode (parallel/iterative/stream) instead
        // of a test condition, same modal as above, plus the two menu items
        // that give its boundary expansion nodes a reason to exist — same
        // "an owner is what gives one meaning" reasoning as the action's pin
        // items above.
        if (isActivityExpansionRegionType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.editExpansionMode"),
              onClick: () => useUiStore.getState().openActivityStructuredProps(elementId),
            });
          }
          baseOptions.push({
            label: t("contextMenu.node.addInputExpansionNode"),
            onClick: () => addActivityExpansionNode(nodeId, 'INPUT_EXPANSION_NODE'),
          });
          baseOptions.push({
            label: t("contextMenu.node.addOutputExpansionNode"),
            onClick: () => addActivityExpansionNode(nodeId, 'OUTPUT_EXPANSION_NODE'),
          });
        }

        if (isActivityPartitionType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: t("contextMenu.node.editActivityPartitionProperties"),
              onClick: () => useUiStore.getState().openActivityPartitionProps(elementId),
            });
          }
        }

        if (isActivityObjectNodeType) {
          const elementId = getElementId(nodeId);
          if (elementId) {
            baseOptions.push({
              label: isActivityParameterNodeType
                ? t("contextMenu.node.editParameterNode")
                : t("contextMenu.node.linkClassifier"),
              onClick: () => useUiStore.getState().openActivityObjectNodeProps(elementId),
            });
          }
        }

        if (effectiveType === "LIFELINE") {
          baseOptions.push({
            label: t("contextMenu.node.rename"),
            onClick: () => onEditNode(nodeId),
          });
          baseOptions.push({
            label: t("contextMenu.node.createSelfMessage"),
            // Drop the self-message at the slot under the right-click on the
            // lifeline body, so it nests into the execution open at that point.
            onClick: () => addSelfMessage(nodeId, screenToCanvas({ x: menu.x, y: menu.y }).y),
          });
          baseOptions.push({
            label: t("contextMenu.node.addStateInvariant"),
            onClick: () => addStateInvariant(nodeId),
          });
          baseOptions.push({
            label: t("contextMenu.node.addFoundMessage"),
            onClick: () => addEndpointMessage(nodeId, 'found'),
          });
          baseOptions.push({
            label: t("contextMenu.node.addLostMessage"),
            onClick: () => addEndpointMessage(nodeId, 'lost'),
          });
          const lifelineId = getElementId(nodeId);
          if (lifelineId) {
            baseOptions.push({
              label: t("contextMenu.node.lifelineProperties"),
              onClick: () => useUiStore.getState().openLifelineProps(lifelineId),
            });
          }
        }

        if (isNoteType) {
          baseOptions.push({
            label: t("contextMenu.node.editNote"),
            icon: "edit",
            onClick: () => onEditNote(nodeId),
          });
        }

        if (isClassType) {
          const resolvedId = getElementId(nodeId) ?? nodeId;
          baseOptions.push({
            label: t("contextMenu.node.generateCode"),
            icon: "code",
            onClick: () => openSingleGenerator(resolvedId),
          });

          if (onGenerateMethods) {
            baseOptions.push({
              label: t("contextMenu.node.generateMethods"),
              icon: "wand",
              onClick: () => onGenerateMethods(resolvedId),
            });
          }
        }

        if (isNodeExternal) {
          baseOptions.push({
            label: t("contextMenu.node.addToProject") || "Add to Project",
            icon: "plus",
            onClick: () => onAddToProject(nodeId),
          });
        }

        // An attribute only removed from the view would come back on the next
        // sync, so its menu deletes it from the model instead.
        if (isErAttributeType) {
          baseOptions.push({
            label: t("er.menu.deleteAttribute"),
            onClick: () => onDeleteNodeFromModel(nodeId),
            danger: true,
          });
          return baseOptions;
        }

        baseOptions.push({
          label: t("contextMenu.node.removeFromDiagram"),
          onClick: () => onDeleteNode(nodeId),
        });

        const tab = useWorkspaceStore.getState().activeTabId;
        const drawn = getElementId(nodeId);
        const drawnModel = isStandalone && tab ? getLocalModel(tab) : useModelStore.getState().model;
        // A note has no element; anything else is offered only if its element can be copied.
        const copiable = !drawn || (!!drawnModel && canDuplicateElement(drawnModel, drawn));
        if (!isPackageType && !isErType && copiable) {
          baseOptions.push({
            label: t("contextMenu.node.duplicate") || "Duplicate",
            onClick: () => onDuplicateNode(nodeId),
          });
        }

        if (!isStandalone) {
          baseOptions.push({
            label: isNodeExternal
              ? t("contextMenu.node.removeFromCanvas")
              : t("contextMenu.node.deleteFromModel"),
            onClick: () => onDeleteNodeFromModel(nodeId),
            danger: true,
          });
        }

        return baseOptions;
      }

      if (menu.type === "edge" && menu.id) {
        const edgeId = menu.id;

        // A transition is what it is: it has no other kind to turn into.
        const edge = getEdge(edgeId);
        if (edge?.kind === "TRANSITION") {
          return [
            { label: t("contextMenu.edge.transitionProperties"), onClick: () => useUiStore.getState().openTransitionProps(edge.relationId) },
            { label: t("contextMenu.edge.reverse"), onClick: () => onReverseEdge(edgeId) },
            { label: t("contextMenu.edge.delete"), onClick: () => onDeleteEdge(edgeId), danger: true },
          ];
        }

        const typeOptions = [
          {
            label: t("contextMenu.edge.toAssociation"),
            onClick: () => onChangeEdgeKind(edgeId, "ASSOCIATION"),
          },
          {
            label: t("contextMenu.edge.toInheritance"),
            onClick: () => onChangeEdgeKind(edgeId, "INHERITANCE"),
          },
          {
            label: t("contextMenu.edge.toImplementation"),
            onClick: () => onChangeEdgeKind(edgeId, "IMPLEMENTATION"),
          },
          {
            label: t("contextMenu.edge.toDependency"),
            onClick: () => onChangeEdgeKind(edgeId, "DEPENDENCY"),
          },
          {
            label: t("contextMenu.edge.toAggregation"),
            onClick: () => onChangeEdgeKind(edgeId, "AGGREGATION"),
          },
          {
            label: t("contextMenu.edge.toComposition"),
            onClick: () => onChangeEdgeKind(edgeId, "COMPOSITION"),
          },
        ];

        return [
          {
            label: t("contextMenu.edge.defineMultiplicity"),
            onClick: () => onEditEdgeMultiplicity(edgeId),
          },
          {
            label: t("contextMenu.edge.reverse"),
            onClick: () => onReverseEdge(edgeId),
          },
          ...typeOptions,
          {
            label: t("contextMenu.edge.delete"),
            onClick: () => onDeleteEdge(edgeId),
            danger: true,
          },
        ];
      }

      return [];
    },
    [
      addVFSNode,
      onDeleteNode,
      onDeleteNodeFromModel,
      onDeleteEdge,
      onReverseEdge,
      onChangeEdgeKind,
      onClearCanvas,
      onEditNode,
      onEditNote,
      onEditEdgeMultiplicity,
      onDuplicateNode,
      screenToCanvas,
      openSingleGenerator,
      onGenerateMethods,
      onAddToProject,
      getVFSNodeKind,
      getIsNodeExternal,
      getElementId,
      addStateInvariant,
      addActivityPin,
      addActivityExpansionNode,
      addInteractionUse,
      addEndpointMessage,
      addSelfMessage,
      isStandalone,
      isActivityDiagram,
      openActivityDiagramProps,
      openStateMachineProps,
      onAddFromPalette,
      getEdge,
      diagramType,
      t,
      addFragmentToDiagram,
      isDomainModelDiagram,
      isErDiagram,
      isSequenceDiagram,
      isUseCaseDiagram,
    ]
  );

  return { getMenuOptions };
};
