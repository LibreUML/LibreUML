import { useCallback } from 'react';
import type { KonvaNodeChange, KonvaEdgeChange, KonvaConnection } from '../../canvas/types/canvas.types';
import { useVFSStore } from '../../store/project-vfs.store';
import { useModelStore } from '../../store/model.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { useToastStore } from '../../store/toast.store';
import { useUiStore } from '../../store/uiStore';
import { boundaryLineAllowed } from './boundaryLines';
import i18n from 'i18next';
import { transitionRefusal } from '../../store/stateMachineModelOps';
import { deploymentElement, deploymentRelationKind } from '../../store/deploymentModelOps';
import { interfaceLine } from '../../store/componentModelOps';
import { packageLineKind, TOOL_TO_RELATION_KIND } from '../../canvas/interactions/relationKinds';
import { packageLineRefusal } from '../../core/validation/package-diagram.validator';
import { getDiagramRegistry } from '../../core/registry/diagram-registry';
import { getLocalModel } from '../../store/standaloneModelOps';
import { undoTransaction, withUndo } from '../../core/undo/undoBridge';
import type {
  DiagramView,
  VFSFile,
  ViewEdge,
  RelationKind,
  MessageKind,
  IRMessage,
} from '../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import { getAbsolutePosition } from '../../features/diagram/hooks/controllers/sharedNodeBuilders';
import { yToMessageSlot, computeSlotLayout } from '../../features/diagram/hooks/controllers/sequenceDiagramNodes';
import { standaloneModelOps } from '../../store/standaloneModelOps';
import { applyCreateErParticipation } from '../../store/erModelOps';
import { planErConnection } from './erConnect';
import { createErIsaLink, createBinaryErRelationship } from '../../features/diagram/hooks/controllers/erCommands';
import {
  TOOL_TO_MESSAGE_KIND,
  defaultMessageName,
  findMatchingSyncForReply,
  nextMessageSequenceNumber,
  autoAssignFragmentForNewMessage,
} from './sequenceMessageHelpers';
import { deleteArchLine, drawStep } from '../../features/diagram/hooks/controllers/architectureScenarios';
import { canRelateArch, moveNestedNodes } from '../../features/diagram/hooks/controllers/architectureDiagram';
import { moveNested } from '../../features/diagram/actions/moveNested';
import { boxNestingFor } from '../../features/diagram/hooks/controllers/boxNesting';
import { withDescendants } from '../../features/diagram/hooks/controllers/nesting';


export interface UseCanvasEventHandlersParams {
  activeTabId: string | null;
  isStandalone: boolean;
}

export interface UseCanvasEventHandlersResult {
  onNodesChange: (changes: KonvaNodeChange[]) => void;
  onEdgesChange: (changes: KonvaEdgeChange[]) => void;
  onConnect: (connection: KonvaConnection) => void;
}

export function useCanvasEventHandlers({
  activeTabId,
  isStandalone,
}: UseCanvasEventHandlersParams): UseCanvasEventHandlersResult {
  const onNodesChange = useCallback(
    (changes: KonvaNodeChange[]) => {
      if (!activeTabId) return;

      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      // Where boxes sit inside one another, a drag may also change what holds what.
      const positions = new Map(changes.flatMap((c) => (c.type === 'position' ? [[c.id, c.position] as const] : [])));
      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        if (positions.size > 0 && moveNestedNodes(activeTabId, positions)) return;
      }
      if (positions.size > 0 && moveNested(activeTabId, positions)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      let updatedViewNodes = currentView.nodes;
      let updatedViewEdges = currentView.edges;
      let hasRemove = false;
      let hasPosition = false;

      // IDs moved in THIS batch. When a package is dragged, its children are
      // dragged with it (same delta), so they appear here too.
      const movedIds = new Set(
        changes.filter((c) => c.type === 'position').map((c) => c.id),
      );

      for (const change of changes) {
        if (change.type === 'position') {
          updatedViewNodes = updatedViewNodes.map((vn) => {
            if (vn.id !== change.id) return vn;
            if (vn.parentPackageId) {
              // Rigid group move: if the parent moved in this same drag, the
              // child's RELATIVE position is unchanged — only the parent's
              // absolute position changes. Recomputing from the snapped absolute
              // would double-count the delta and drift by grid snapping, leaving
              // children visually offset from their package.
              if (movedIds.has(vn.parentPackageId)) return vn;
              // Child dragged on its own: convert the absolute drop point to a
              // position relative to the parent's *absolute* position (handles
              // nested packages, not just top-level parents).
              const parentNode = currentView.nodes.find((n) => n.id === vn.parentPackageId);
              if (parentNode) {
                const parentAbs = getAbsolutePosition(parentNode, currentView.nodes);
                return {
                  ...vn,
                  x: change.position.x - parentAbs.x,
                  y: change.position.y - parentAbs.y,
                };
              }
            }
            return { ...vn, x: change.position.x, y: change.position.y };
          });
          hasPosition = true;
        } else if (change.type === 'remove') {
          // What is drawn inside a box that holds others leaves the diagram with it.
          const gone = boxNestingFor((fileNode as VFSFile).diagramType)
            ? withDescendants(currentView.nodes, [change.id])
            : new Set([change.id]);
          const removed = currentView.nodes.filter((vn) => gone.has(vn.id));
          if (removed.length > 0) {
            updatedViewNodes = updatedViewNodes
              .filter((vn) => !gone.has(vn.id))
              .map((vn) => vn.parentPackageId === change.id ? { ...vn, parentPackageId: null } : vn);
            const elementIds = new Set(removed.map((vn) => vn.elementId).filter(Boolean));
            if (elementIds.size > 0) {
              const activeModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
              if (activeModel) {
                updatedViewEdges = updatedViewEdges.filter((ve) => {
                  const rel = activeModel.relations[ve.relationId];
                  if (!rel) return false;
                  return !elementIds.has(rel.sourceId) && !elementIds.has(rel.targetId);
                });
              }
            }
            hasRemove = true;
          }
        }
      }

      if (!hasRemove && !hasPosition) return;

      if (hasRemove) {
        withUndo('vfs', 'Remove from Diagram', activeTabId, (draft) => {
          const node = draft.project?.nodes[activeTabId];
          if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
          node.content.nodes = updatedViewNodes;
          node.content.edges = updatedViewEdges;
        });
      } else {
        withUndo('vfs', 'Move Node', activeTabId, (draft) => {
          const node = draft.project?.nodes[activeTabId];
          if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
          node.content.nodes = updatedViewNodes;
        });
      }
    },
    [activeTabId, isStandalone],
  );

  const onEdgesChange = useCallback(
    (changes: KonvaEdgeChange[]) => {
      if (!activeTabId) return;

      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const removeChanges = changes.filter((c) => c.type === 'remove');
      if (removeChanges.length === 0) return;

      const relationIds = removeChanges
        .map((c) => currentView.edges.find((ve) => ve.id === c.id)?.relationId)
        .filter(Boolean) as string[];

      // Architecture lines are projections: the Delete key removes what they stand for.
      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        for (const key of relationIds) deleteArchLine(activeTabId, key);
        return;
      }

      if (isStandalone) {
        undoTransaction({
          label: 'Delete Relation',
          scope: activeTabId,
          mutations: [{
            store: 'vfs',
            mutate: (draft) => {
              const node = draft.project?.nodes[activeTabId];
              if (!node || node.type !== 'FILE') return;
              if (node.localModel) {
                for (const rid of relationIds) {
                  delete node.localModel.relations[rid];
                }
                node.localModel.updatedAt = Date.now();
              }
              if (isDiagramView(node.content)) {
                const removeIds = new Set(removeChanges.map((c) => c.id));
                node.content.edges = node.content.edges.filter((ve) => !removeIds.has(ve.id));
              }
            },
          }],
        });
      } else {
        undoTransaction({
          label: 'Delete Relation',
          scope: 'global',
          mutations: [
            {
              store: 'model',
              mutate: (draft) => {
                if (!draft.model) return;
                for (const rid of relationIds) {
                  if (draft.model.relations[rid]) {
                    delete draft.model.relations[rid];
                  }
                }
                draft.model.updatedAt = Date.now();
              },
            },
            {
              store: 'vfs',
              mutate: (draft) => {
                const node = draft.project?.nodes[activeTabId];
                if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
                const removeIds = new Set(removeChanges.map((c) => c.id));
                node.content.edges = node.content.edges.filter((ve) => !removeIds.has(ve.id));
              },
            },
          ],
        });
      }
    },
    [activeTabId, isStandalone],
  );

  const onConnect = useCallback(
    (connection: KonvaConnection) => {
      if (!activeTabId || !connection.source || !connection.target) return;

      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const sourceVN = currentView.nodes.find((vn) => vn.id === connection.source);
      const targetVN = currentView.nodes.find((vn) => vn.id === connection.target);
      if (!sourceVN || !targetVN) return;

      // ── Sequence diagram branch: create an IRMessage instead of an IRRelation ──
      if ((fileNode as VFSFile).diagramType === 'SEQUENCE_DIAGRAM') {
        const activeModel = isStandalone
          ? getLocalModel(activeTabId)
          : useModelStore.getState().model;
        if (!activeModel) return;

        const srcLifelineId = sourceVN.elementId;
        const tgtLifelineId = targetVN.elementId;

        // Both endpoints must resolve to actual lifelines in the active model.
        if (!srcLifelineId || !tgtLifelineId) return;
        if (!activeModel.lifelines?.[srcLifelineId] || !activeModel.lifelines?.[tgtLifelineId]) {
          useToastStore.getState().show(i18n.t('toast.messageNeedsLifelines'));
          return;
        }
        const wsState = useWorkspaceStore.getState();
        const rawMode = wsState.connectionModes?.[activeTabId ?? ''] as string | undefined;
        const messageKind: MessageKind =
          TOOL_TO_MESSAGE_KIND[rawMode ?? ''] ?? 'SYNC';

        // A lifeline can call itself; it cannot create, destroy or answer itself.
        if (srcLifelineId === tgtLifelineId && messageKind !== 'SYNC' && messageKind !== 'ASYNC') {
          useToastStore.getState().show(i18n.t('toast.useSelfMessage'));
          return;
        }

        const existingMessages = activeModel.messages ?? {};
        const messageCount = Object.keys(existingMessages).length;
        // P1 — insert at the slot under the drop point. yToMessageSlot clamps to
        // [1, messageCount + 1]; the +1 lets a drop below the last message append.
        // No drop point (programmatic/fallback) → append at the end as before.
        // P4 — invert through the same variable slot layout the builder renders.
        const sequenceNumber =
          connection.dropY != null
            ? yToMessageSlot(connection.dropY, messageCount + 1, computeSlotLayout(activeModel))
            : nextMessageSequenceNumber(existingMessages);

        const inReplyTo =
          messageKind === 'REPLY'
            ? findMatchingSyncForReply(existingMessages, srcLifelineId, tgtLifelineId)
            : undefined;

        // Auto-assign to a containing fragment when the previous message lives
        // in one (sequential heuristic — see helper docs).
        const autoAssignment = autoAssignFragmentForNewMessage(
          activeModel.interactionFragments ?? {},
          existingMessages,
          srcLifelineId,
          tgtLifelineId,
          sequenceNumber,
        );

        const payload: Omit<IRMessage, 'id' | 'kind'> = {
          name: defaultMessageName(messageKind),
          messageKind,
          sourceLifelineId: srcLifelineId,
          targetLifelineId: tgtLifelineId,
          sequenceNumber,
          ...(inReplyTo ? { inReplyTo } : {}),
          ...(autoAssignment ? { fragmentId: autoAssignment.fragmentId } : {}),
        };

        // insertMessageAt shifts existing messages at/after the slot down by one;
        // when the slot is messageCount + 1 it degenerates to a plain append.
        let newMessageId: string;
        if (isStandalone) {
          newMessageId = standaloneModelOps(activeTabId).insertMessageAt(payload);
        } else {
          newMessageId = useModelStore.getState().insertMessageAt(payload);
        }

        // Push the new message into the matched operand's messageIds.
        if (autoAssignment) {
          const ops = isStandalone
            ? standaloneModelOps(activeTabId)
            : useModelStore.getState();
          const refreshedModel = isStandalone
            ? getLocalModel(activeTabId)
            : useModelStore.getState().model;
          const frag = refreshedModel?.interactionFragments?.[autoAssignment.fragmentId];
          if (frag) {
            const updatedOperands = frag.operands.map((op) =>
              op.id === autoAssignment.operandId
                ? { ...op, messageIds: [...op.messageIds, newMessageId] }
                : op,
            );
            ops.updateFragment(autoAssignment.fragmentId, { operands: updatedOperands });
          }
        }
        // Named where it was drawn: the placeholder is selected, so typing
        // replaces it, and Escape keeps it.
        useUiStore.getState().requestInlineRename(newMessageId);
        return;
      }

      // ── Architecture branch: a line is a relationship in the repository ──
      // Nothing is written to the diagram here: the relation enters the repository
      // and the diagram's own reconcile draws the edge, so the line a user draws and
      // the one the model implies can never disagree.
      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        if (!sourceVN.elementId || !targetVN.elementId) return;
        if (currentView.archScenarioId) {
          drawStep(activeTabId, sourceVN.elementId, targetVN.elementId);
          return;
        }
        if (!canRelateArch(activeTabId, sourceVN.elementId, targetVN.elementId)) {
          useToastStore.getState().show(i18n.t('architecture.toast.notRelatable'));
          return;
        }
        const ops = isStandalone ? standaloneModelOps(activeTabId) : useModelStore.getState();
        const result = ops.addArchRelation({
          viewpoint: currentView.archViewpoint ?? 'C4',
          type: 'USES',
          sourceId: sourceVN.elementId,
          targetId: targetVN.elementId,
          label: '',
        });
        if (!result.ok) {
          useToastStore.getState().show(`⚠️ ${result.error.message}`);
          return;
        }
        // A relation without a verb is unfinished: open its label so naming it is the next keystroke.
        useUiStore.getState().openArchRelationProps(result.id);
        return;
      }

      // ── ER diagram branch: a line is a participation (relationship ↔ entity) ──
      if (
        (fileNode as VFSFile).diagramType === 'ER_DIAGRAM' &&
        sourceVN.elementId && targetVN.elementId
      ) {
        const erModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        if (!erModel) return;
        // A line touching a specialization circle is inheritance, whatever the ER tool.
        if (erModel.erSpecializations?.[sourceVN.elementId] || erModel.erSpecializations?.[targetVN.elementId]) {
          const rejection = createErIsaLink(activeTabId, sourceVN.id, targetVN.id);
          if (rejection) useToastStore.getState().show(`⚠️ ${i18n.t(`er.toast.isa.${rejection}`)}`);
          return;
        }
        // «Relacionar» tool: entity → entity makes the relationship AND both lines.
        const erMode = useWorkspaceStore.getState().connectionModes?.[activeTabId] as string | undefined;
        if (
          erMode === 'ER_RELATE' &&
          erModel.erEntities?.[sourceVN.elementId] && erModel.erEntities?.[targetVN.elementId]
        ) {
          createBinaryErRelationship(activeTabId, sourceVN.id, targetVN.id);
          return;
        }
        const plan = planErConnection(erModel, sourceVN.elementId, targetVN.elementId);
        if (!plan.ok) {
          useToastStore.getState().show(`⚠️ ${i18n.t('er.toast.invalidConnection')}`);
          return;
        }
        const participationId = crypto.randomUUID();
        const erFileExternal = !!(fileNode as VFSFile).isExternal;
        const erEdge: ViewEdge = {
          id: crypto.randomUUID(),
          relationId: participationId,
          waypoints: [],
          // The persisted relation always runs relationship → entity; if the
          // user drew it the other way round, the anchors swap with it.
          ...(plan.swapped
            ? {
                ...(connection.targetAnchor ? { sourceAnchor: connection.targetAnchor } : {}),
                ...(connection.sourceAnchor ? { targetAnchor: connection.sourceAnchor } : {}),
              }
            : {
                ...(connection.sourceAnchor ? { sourceAnchor: connection.sourceAnchor } : {}),
                ...(connection.targetAnchor ? { targetAnchor: connection.targetAnchor } : {}),
              }),
          routingMode: 'straight',
        };
        if (isStandalone) {
          undoTransaction({
            label: 'Create Participation',
            scope: activeTabId,
            mutations: [{
              store: 'vfs',
              mutate: (draft) => {
                const node = draft.project?.nodes[activeTabId];
                if (!node || node.type !== 'FILE' || !node.localModel) return;
                applyCreateErParticipation(
                  node.localModel, participationId, plan.relationshipId, plan.entityId, plan.cardinality,
                );
                // Only draw the line if the participation really was created.
                if (node.localModel.relations[participationId] && isDiagramView(node.content)) {
                  node.content.edges.push(erEdge);
                }
              },
            }],
          });
        } else {
          undoTransaction({
            label: 'Create Participation',
            scope: 'global',
            mutations: [
              {
                store: 'model',
                mutate: (draft) => {
                  if (!draft.model) return;
                  applyCreateErParticipation(
                    draft.model, participationId, plan.relationshipId, plan.entityId, plan.cardinality,
                  );
                  if (erFileExternal && draft.model.relations[participationId]) {
                    draft.model.relations[participationId].isExternal = true;
                  }
                },
              },
              {
                store: 'vfs',
                mutate: (draft) => {
                  const node = draft.project?.nodes[activeTabId];
                  if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
                  // Same guard as the standalone path: no relation, no line.
                  if (!useModelStore.getState().model?.relations?.[participationId]) return;
                  node.content.edges.push(erEdge);
                },
              },
            ],
          });
        }
        return;
      }

      // Notes have no semantic elementId — use the viewNode.id as the relation endpoint.
      const sourceIsNote = !sourceVN.elementId;
      const targetIsNote = !targetVN.elementId;
      const sourceElementId = sourceVN.elementId || sourceVN.id;
      const targetElementId = targetVN.elementId || targetVN.id;

      const wsState = useWorkspaceStore.getState();
      const rawMode = wsState.connectionModes?.[activeTabId ?? ''] as string | undefined;
      const activeModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
      if (!boundaryLineAllowed(activeModel, sourceElementId, targetElementId, sourceIsNote)) return;
      const sourceIsPkg = !sourceIsNote && !!(activeModel?.packages[sourceElementId]);
      const targetIsPkg = !targetIsNote && !!(activeModel?.packages[targetElementId]);
      // With no mode picked, fall back to what this diagram type says its
      // default edge is — an activity flow must not default to ASSOCIATION.
      const registryDefault =
        TOOL_TO_RELATION_KIND[
          getDiagramRegistry((fileNode as VFSFile).diagramType).defaultEdgeType
        ] ?? 'ASSOCIATION';
      // On a state machine the only line between two vertices is a transition.
      const sourceVertex = sourceIsNote ? undefined : activeModel?.stateVertices?.[sourceElementId];
      const targetVertex = targetIsNote ? undefined : activeModel?.stateVertices?.[targetElementId];
      const isTransition = !!sourceVertex && !!targetVertex;
      if (isTransition) {
        const refusal = transitionRefusal(activeModel!, sourceElementId, targetElementId);
        if (refusal) {
          useToastStore.getState().show(i18n.t(`stateMachine.validation.${refusal}`));
          return;
        }
      }
      // Between nodes and artifacts, what the line is depends on what it joins.
      const isDeployment = !sourceIsNote && !targetIsNote && !!activeModel &&
        !!deploymentElement(activeModel, sourceElementId) && !!deploymentElement(activeModel, targetElementId);
      let deploymentKind: RelationKind | undefined;
      if (isDeployment) {
        const picked = TOOL_TO_RELATION_KIND[rawMode ?? ''] ?? 'ASSOCIATION';
        const reading = deploymentRelationKind(activeModel!, sourceElementId, targetElementId, picked);
        if ('refusal' in reading) {
          useToastStore.getState().show(i18n.t(`deployment.validation.${reading.refusal}`));
          return;
        }
        deploymentKind = reading.kind;
      }
      // Between a component and an interface the line leaves the component.
      const contract = !sourceIsNote && !targetIsNote && activeModel
        ? interfaceLine(activeModel, sourceElementId, targetElementId, TOOL_TO_RELATION_KIND[rawMode ?? ''])
        : undefined;
      // Objects are joined by links, whatever tool the class diagram left picked.
      const isLink = !!activeModel?.objectInstances?.[sourceElementId] && !!activeModel.objectInstances[targetElementId];
      const kind: RelationKind =
        isLink
          ? 'ASSOCIATION'
          : contract
          ? contract.kind
          : deploymentKind
          ? deploymentKind
          : isTransition
          ? 'TRANSITION'
          : sourceIsNote || targetIsNote
          ? 'DEPENDENCY'
          : packageLineKind(TOOL_TO_RELATION_KIND[rawMode ?? ''], sourceIsPkg && targetIsPkg)
            ?? TOOL_TO_RELATION_KIND[rawMode ?? ''] ?? registryDefault;

      if (sourceIsPkg && targetIsPkg) {
        const refusal = packageLineRefusal(activeModel!, sourceElementId, targetElementId, kind);
        if (refusal) {
          useToastStore.getState().show(i18n.t(`package.validation.${refusal}`));
          return;
        }
      }

      const SELF_LOOP_FORBIDDEN = new Set<RelationKind>(['GENERALIZATION', 'REALIZATION']);
      if (sourceElementId === targetElementId && SELF_LOOP_FORBIDDEN.has(kind)) {
        useToastStore.getState().show(i18n.t('toast.noSelfInheritance'));
        return;
      }

      const BIDIR_FORBIDDEN = new Set<RelationKind>(['AGGREGATION', 'COMPOSITION']);
      if (BIDIR_FORBIDDEN.has(kind)) {
        const activeModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        if (activeModel) {
          const hasBidir = Object.values(activeModel.relations).some(
            (rel) =>
              rel.sourceId === targetElementId &&
              rel.targetId === sourceElementId &&
              BIDIR_FORBIDDEN.has(rel.kind),
          );
          if (hasBidir) {
            useToastStore.getState().show(i18n.t('toast.invalidRelation'));
            return;
          }
        }
      }

      const reversed = !!contract && contract.sourceId !== sourceElementId;
      const fromId = contract?.sourceId ?? sourceElementId;
      const toId = contract?.targetId ?? targetElementId;
      const sourceAnchor = reversed ? connection.targetAnchor : connection.sourceAnchor;
      const targetAnchor = reversed ? connection.sourceAnchor : connection.targetAnchor;

      const newRelationId = crypto.randomUUID();
      const newViewEdge: ViewEdge = {
        id: crypto.randomUUID(),
        relationId: newRelationId,
        waypoints: [],
        // P4 — drawn edges anchor to the continuous border point where each end
        // was placed (free border default).
        ...(sourceAnchor ? { sourceAnchor } : {}),
        ...(targetAnchor ? { targetAnchor } : {}),
        // Freshly drawn edges default to free-form straight; legacy edges (no
        // routingMode) keep orthogonal so existing diagrams look unchanged.
        routingMode: 'straight',
      };
      const isExternalFile = !!(fileNode as VFSFile).isExternal;

      if (isStandalone) {
        undoTransaction({
          label: 'Create Relation',
          scope: activeTabId,
          mutations: [{
            store: 'vfs',
            mutate: (draft) => {
              const node = draft.project?.nodes[activeTabId];
              if (!node || node.type !== 'FILE' || !node.localModel) return;
              node.localModel.relations[newRelationId] = {
                id: newRelationId, kind, sourceId: fromId, targetId: toId,
              };
              node.localModel.updatedAt = Date.now();
              if (isDiagramView(node.content)) {
                node.content.edges.push(newViewEdge);
              }
            },
          }],
        });
      } else {
        undoTransaction({
          label: 'Create Relation',
          scope: 'global',
          mutations: [
            {
              store: 'model',
              mutate: (draft) => {
                if (!draft.model) return;
                draft.model.relations[newRelationId] = {
                  id: newRelationId, kind,
                  sourceId: fromId, targetId: toId,
                  ...(isExternalFile ? { isExternal: true } : {}),
                };
                draft.model.updatedAt = Date.now();
              },
            },
            {
              store: 'vfs',
              mutate: (draft) => {
                const node = draft.project?.nodes[activeTabId];
                if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
                node.content.edges.push(newViewEdge);
              },
            },
          ],
        });
      }
    },
    [activeTabId, isStandalone],
  );

  return { onNodesChange, onEdgesChange, onConnect };
}
