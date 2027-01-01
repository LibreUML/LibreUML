import { useCallback } from 'react';
import { useVFSStore } from '../../store/project-vfs.store';
import { useModelStore } from '../../store/model.store';
import { getLocalModel } from '../../store/standaloneModelOps';
import { undoTransaction, withUndo } from '../../core/undo/undoBridge';
import type { StoreMutation } from '../../core/undo/types';
import type {
  DiagramView,
  VFSFile,
  RelationKind,
  EdgeRoutingMode,
  NodeBorderStyle,
} from '../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import { useToastStore } from '../../store/toast.store';
import { retargetArchLine } from '../../features/diagram/hooks/controllers/architectureDiagram';
import i18n from 'i18next';
import { checkErIsaLink } from '../../store/erModelOps';
import { transitionRefusal } from '../../store/stateMachineModelOps';
import { deploymentLineRefusal } from '../../store/deploymentModelOps';
import { componentLineRefusal } from '../../store/componentModelOps';

import { deleteArchLine } from '../../features/diagram/hooks/controllers/architectureScenarios';
import { draftFile } from '../../store/draftFile';
import { reverseRelation } from './reverseRelation';
import { boundaryLineAllowed } from './boundaryLines';
import type { IRRelation } from '../../core/domain/vfs/vfs.types';
import type { EdgeAnchor, ViewEdge } from '../../core/domain/vfs/vfs.types';

/**
 * Partial visual-style patch for an edge. Only keys present are touched;
 * a `null` value clears that property (falls back to the kind/base default).
 */
export interface EdgeStylePatch {
  color?: string | null;
  lineWidth?: number | null;
  lineStyle?: NodeBorderStyle | null;
  fontFamily?: string | null;
  fontSize?: number | null;
}

export interface UseEdgeActionsParams {
  activeTabId: string | null;
  isStandalone: boolean;
}

export interface UseEdgeActionsResult {
  deleteEdgeById: (viewEdgeId: string) => void;
  reverseEdgeById: (viewEdgeId: string) => void;
  changeEdgeKind: (viewEdgeId: string, kind: RelationKind) => void;
  /**
   * Sets the UML navigability of one association end (IRAssociationEnd.isNavigable).
   * true → navigable · false → not navigable · undefined → unspecified (removes it).
   * Mutates the semantic relation end so it is shared across every diagram.
   */
  setEdgeEndNavigable: (
    viewEdgeId: string,
    end: 'source' | 'target',
    value: boolean | undefined,
  ) => void;
  updateVFSEdgeProps: (
    viewEdgeId: string,
    props: {
      sourceMultiplicity?: string;
      targetMultiplicity?: string;
      sourceRole?: string;
      targetRole?: string;
      anchorLocked?: boolean;
      sourceHandle?: string;
      targetHandle?: string;
      sourceAnchor?: EdgeAnchor;
      targetAnchor?: EdgeAnchor;
    },
  ) => void;
  /**
   * Re-links one end of an edge to a different node (P3 endpoint drag). Mutates
   * the underlying relation's sourceId/targetId and clears the edge's locked
   * anchoring so it floats to the new node. Blocks self-loops for kinds that
   * forbid them. Returns true if the re-link was applied.
   */
  relinkEdgeEndpoint: (
    viewEdgeId: string,
    end: 'source' | 'target',
    newNodeViewId: string,
  ) => boolean;
  /** Replaces an edge's manual waypoints. One undo transaction per call. */
  updateEdgeWaypoints: (
    viewEdgeId: string,
    waypoints: { x: number; y: number }[],
  ) => void;
  /** Sets an edge's line routing style (straight/orthogonal/curved). */
  updateEdgeRoutingMode: (
    viewEdgeId: string,
    routingMode: EdgeRoutingMode,
  ) => void;
  /** Applies a visual style patch (color / line width / line style) to an edge. */
  updateEdgeStyle: (viewEdgeId: string, style: EdgeStylePatch) => void;
}

export function useEdgeActions({
  activeTabId,
  isStandalone,
}: UseEdgeActionsParams): UseEdgeActionsResult {
  const deleteEdgeById = useCallback(
    (viewEdgeId: string) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const viewEdge = currentView.edges.find((ve) => ve.id === viewEdgeId);
      if (!viewEdge) return;

      const { relationId } = viewEdge;

      // Architecture: the edge is the projection of one or more repository
      // relations, so deleting it deletes them (one undo step). A line that
      // summarises relations between inner elements cannot be deleted from here.
      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        deleteArchLine(activeTabId, relationId);
        return;
      }

      if (isStandalone) {
        undoTransaction({
          label: 'Delete Relation',
          scope: activeTabId,
          mutations: [{
            store: 'vfs',
            mutate: (draft) => {
              const node = draftFile(draft, activeTabId);
              if (!node) return;
              if (node.localModel?.relations[relationId]) {
                delete node.localModel.relations[relationId];
                node.localModel.updatedAt = Date.now();
              }
              if (isDiagramView(node.content)) {
                node.content.edges = node.content.edges.filter((ve) => ve.id !== viewEdgeId);
              }
            },
          }],
        });
      } else {
        const modelHasRelation = !!(useModelStore.getState().model?.relations[relationId]);
        undoTransaction({
          label: 'Delete Relation',
          scope: 'global',
          mutations: [
            ...(modelHasRelation ? [{
              store: 'model',
              mutate: (draft) => {
                if (!draft.model?.relations[relationId]) return;
                delete draft.model.relations[relationId];
                draft.model.updatedAt = Date.now();
              },
            }] satisfies StoreMutation[] : []),
            {
              store: 'vfs',
              mutate: (draft) => {
                const node = draftFile(draft, activeTabId);
                if (!node || !isDiagramView(node.content)) return;
                node.content.edges = node.content.edges.filter((ve) => ve.id !== viewEdgeId);
              },
            },
          ],
        });
      }
    },
    [activeTabId, isStandalone],
  );

  const reverseEdgeById = useCallback(
    (viewEdgeId: string) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const viewEdge = currentView.edges.find((ve) => ve.id === viewEdgeId);
      if (!viewEdge) return;

      const { relationId } = viewEdge;

      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        retargetArchLine(activeTabId, viewEdgeId, 'reverse');
        return;
      }

      // An ER participation is always relationship → entity: reversing it would
      // break the invariant the notation relies on.
      const erKind = (isStandalone
        ? getLocalModel(activeTabId)?.relations[relationId]
        : useModelStore.getState().model?.relations[relationId])?.kind;
      if (erKind === 'ER_PARTICIPATION' || erKind === 'ER_ISA_SUPER' || erKind === 'ER_ISA_SUB') return;

      // A transition only turns round where the other direction means something.
      if (erKind === 'TRANSITION') {
        const model = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const relation = model?.relations[relationId];
        const refusal = relation && transitionRefusal(model!, relation.targetId, relation.sourceId);
        if (refusal) {
          useToastStore.getState().show(i18n.t(`stateMachine.validation.${refusal}`));
          return;
        }
      }

      // Nothing leaves a system boundary, so a note's link to one does not turn.
      {
        const model = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const relation = model?.relations[relationId];
        const fromNote = currentView.nodes.some((vn) => !vn.elementId && vn.id === relation?.targetId);
        if (relation && !boundaryLineAllowed(model, relation.targetId, relation.sourceId, fromNote)) {
          useToastStore.getState().show(i18n.t('toast.boundaryNoteOnly'));
          return;
        }
      }

      // Likewise «deploy»: only from an artifact to a node.
      {
        const model = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const relation = model?.relations[relationId];
        const refusal = relation && deploymentLineRefusal(model!, relation.targetId, relation.sourceId, relation.kind);
        if (refusal) {
          useToastStore.getState().show(i18n.t(`deployment.validation.${refusal}`));
          return;
        }
        if (relation && componentLineRefusal(model!, relation.targetId, relation.sourceId)) {
          useToastStore.getState().show(i18n.t('component.validation.fromComponent'));
          return;
        }
      }

      reverseRelation(activeTabId, relationId, isStandalone);
    },
    [activeTabId, isStandalone],
  );

  const setEdgeEndNavigable = useCallback(
    (viewEdgeId: string, end: 'source' | 'target', value: boolean | undefined) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const viewEdge = currentView.edges.find((ve) => ve.id === viewEdgeId);
      if (!viewEdge) return;
      const { relationId } = viewEdge;

      // Ensures the target end object exists (with its elementId) before writing
      // isNavigable; undefined clears the flag back to "unspecified".
      const applyToRelation = (rel: IRRelation | undefined) => {
        if (!rel) return;
        const endKey = end === 'source' ? 'sourceEnd' : 'targetEnd';
        const elementId = end === 'source' ? rel.sourceId : rel.targetId;
        if (!rel[endKey]) rel[endKey] = { elementId };
        if (value === undefined) delete rel[endKey].isNavigable;
        else rel[endKey].isNavigable = value;
      };

      if (isStandalone) {
        if (!getLocalModel(activeTabId)?.relations[relationId]) return;
        withUndo('vfs', 'Set Navigability', activeTabId, (draft) => {
          const own = draftFile(draft, activeTabId)?.localModel;
          const rel = own?.relations[relationId];
          if (!own || !rel) return;
          applyToRelation(rel);
          own.updatedAt = Date.now();
        });
      } else {
        if (!useModelStore.getState().model?.relations[relationId]) return;
        withUndo('model', 'Set Navigability', 'global', (draft) => {
          const model = draft.model;
          const rel = model?.relations[relationId];
          if (!model || !rel) return;
          applyToRelation(rel);
          model.updatedAt = Date.now();
        });
      }
    },
    [activeTabId, isStandalone],
  );

  const relinkEdgeEndpoint = useCallback(
    (viewEdgeId: string, end: 'source' | 'target', newNodeViewId: string): boolean => {
      if (!activeTabId) return false;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return false;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return false;
      if (!isDiagramView((fileNode as VFSFile).content)) return false;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const viewEdge = currentView.edges.find((ve) => ve.id === viewEdgeId);
      if (!viewEdge) return false;
      const { relationId } = viewEdge;

      // Resolve the dropped node's model element id from its view node.
      const newVN = currentView.nodes.find((vn) => vn.id === newNodeViewId);
      if (!newVN) return false;
      const newElementId = newVN.elementId ?? newVN.id;

      if ((fileNode as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM') {
        return retargetArchLine(activeTabId, viewEdgeId, { end, viewNodeId: newNodeViewId });
      }

      // ER participations keep their shape: source = relationship, target = entity.
      {
        const m = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        if (m?.relations[relationId]?.kind === 'ER_PARTICIPATION') {
          const ok = end === 'source' ? !!m.erRelationships?.[newElementId] : !!m.erEntities?.[newElementId];
          if (!ok) {
            useToastStore.getState().show(`⚠️ ${i18n.t(end === 'source' ? 'er.toast.sourceMustBeRelationship' : 'er.toast.targetMustBeEntity')}`);
            return false;
          }
        }
      }

      // A transition joins two vertices, in a direction that means something.
      {
        const m = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const moved = m?.relations[relationId];
        if (m && moved?.kind === 'TRANSITION') {
          const refusal = end === 'source'
            ? transitionRefusal(m, newElementId, moved.targetId)
            : transitionRefusal(m, moved.sourceId, newElementId);
          if (refusal) {
            useToastStore.getState().show(i18n.t(`stateMachine.validation.${refusal}`));
            return false;
          }
        }
      }

      // A deployment line keeps meaning what it meant, or does not move.
      {
        const m = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const moved = m?.relations[relationId];
        if (m && moved) {
          const refusal = end === 'source'
            ? deploymentLineRefusal(m, newElementId, moved.targetId, moved.kind)
            : deploymentLineRefusal(m, moved.sourceId, newElementId, moved.kind);
          if (refusal) {
            useToastStore.getState().show(i18n.t(`deployment.validation.${refusal}`));
            return false;
          }
          const ends = end === 'source' ? [newElementId, moved.targetId] : [moved.sourceId, newElementId];
          if (componentLineRefusal(m, ends[0], ends[1])) {
            useToastStore.getState().show(i18n.t('component.validation.fromComponent'));
            return false;
          }
        }
      }

      // A system boundary takes only a line from a note.
      {
        const m = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const moved = m?.relations[relationId];
        if (moved) {
          const ends = end === 'source' ? [newElementId, moved.targetId] : [moved.sourceId, newElementId];
          const fromNote = currentView.nodes.some((vn) => !vn.elementId && vn.id === ends[0]);
          if (!boundaryLineAllowed(m, ends[0], ends[1], fromNote)) {
            useToastStore.getState().show(i18n.t('toast.boundaryNoteOnly'));
            return false;
          }
        }
      }

      // Inheritance lines: specialization → entity, and the ISA rules still hold.
      {
        const m = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
        const link = m?.relations[relationId];
        if (m && (link?.kind === 'ER_ISA_SUPER' || link?.kind === 'ER_ISA_SUB')) {
          // Check against the model without the link being moved.
          const relations = { ...m.relations };
          delete relations[relationId];
          const rejection = end === 'source'
            ? 'MISSING'
            : checkErIsaLink({ ...m, relations }, link.sourceId, newElementId, link.kind === 'ER_ISA_SUPER' ? 'SUPER' : 'SUB');
          if (rejection) {
            useToastStore.getState().show(`⚠️ ${i18n.t(`er.toast.isa.${rejection}`)}`);
            return false;
          }
        }
      }

      const SELF_LOOP_FORBIDDEN = new Set<RelationKind>(['GENERALIZATION', 'REALIZATION']);
      // No-op + warn if the re-link would create a forbidden self-loop.
      const guardSelfLoop = (rel: { kind: RelationKind; sourceId: string; targetId: string }) => {
        const otherId = end === 'source' ? rel.targetId : rel.sourceId;
        if (newElementId === otherId && SELF_LOOP_FORBIDDEN.has(rel.kind)) {
          useToastStore.getState().show(i18n.t('toast.noSelfGeneralization'));
          return false;
        }
        return true;
      };

      // Clears any anchoring (locked handles + free P4 anchors) so the re-linked
      // edge floats to the new node.
      const clearAnchoring = (ve: ViewEdge) => {
        delete ve.anchorLocked;
        delete ve.sourceHandle;
        delete ve.targetHandle;
        delete ve.sourceAnchor;
        delete ve.targetAnchor;
      };

      if (isStandalone) {
        const rel = getLocalModel(activeTabId)?.relations[relationId];
        if (!rel || !guardSelfLoop(rel)) return false;
        withUndo('vfs', 'Reconnect Relation', activeTabId, (draft) => {
          const node = draftFile(draft, activeTabId);
          const own = node?.localModel;
          const r = own?.relations[relationId];
          if (!node || !own || !r) return;
          if (end === 'source') r.sourceId = newElementId;
          else r.targetId = newElementId;
          own.updatedAt = Date.now();
          if (isDiagramView(node.content)) {
            const ve = node.content.edges.find((e) => e.id === viewEdgeId);
            if (ve) clearAnchoring(ve);
          }
        });
        return true;
      }

      const rel = useModelStore.getState().model?.relations[relationId];
      if (!rel || !guardSelfLoop(rel)) return false;
      undoTransaction({
        label: 'Reconnect Relation',
        scope: 'global',
        mutations: [
          {
            store: 'model',
            mutate: (draft) => {
              const model = draft.model;
              const r = model?.relations[relationId];
              if (!model || !r) return;
              if (end === 'source') r.sourceId = newElementId;
              else r.targetId = newElementId;
              model.updatedAt = Date.now();
            },
          },
          {
            store: 'vfs',
            mutate: (draft) => {
              const node = draftFile(draft, activeTabId);
              if (!node || !isDiagramView(node.content)) return;
              const ve = node.content.edges.find((e) => e.id === viewEdgeId);
              if (ve) clearAnchoring(ve);
            },
          },
        ],
      });
      return true;
    },
    [activeTabId, isStandalone],
  );

  const updateVFSEdgeProps = useCallback(
    (
      viewEdgeId: string,
      props: {
        sourceMultiplicity?: string;
        targetMultiplicity?: string;
        sourceRole?: string;
        targetRole?: string;
        anchorLocked?: boolean;
        sourceHandle?: string;
        targetHandle?: string;
        sourceAnchor?: EdgeAnchor;
        targetAnchor?: EdgeAnchor;
      },
    ) => {
      if (!activeTabId) return;
      withUndo('vfs', 'Update Edge Properties', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        const idx = node.content.edges.findIndex((ve) => ve.id === viewEdgeId);
        if (idx === -1) return;
        node.content.edges[idx] = { ...node.content.edges[idx], ...props };
      });
    },
    [activeTabId],
  );

  const updateEdgeWaypoints = useCallback(
    (viewEdgeId: string, waypoints: { x: number; y: number }[]) => {
      if (!activeTabId) return;
      withUndo('vfs', 'Edit Edge Waypoints', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        const idx = node.content.edges.findIndex((ve) => ve.id === viewEdgeId);
        if (idx === -1) return;
        node.content.edges[idx] = { ...node.content.edges[idx], waypoints };
      });
    },
    [activeTabId],
  );

  const updateEdgeRoutingMode = useCallback(
    (viewEdgeId: string, routingMode: EdgeRoutingMode) => {
      if (!activeTabId) return;
      withUndo('vfs', 'Change Edge Routing', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        const idx = node.content.edges.findIndex((ve) => ve.id === viewEdgeId);
        if (idx === -1) return;
        node.content.edges[idx] = { ...node.content.edges[idx], routingMode };
      });
    },
    [activeTabId],
  );

  const changeEdgeKind = useCallback(
    (viewEdgeId: string, kind: RelationKind) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const viewEdge = currentView.edges.find((ve) => ve.id === viewEdgeId);
      if (!viewEdge) return;

      const { relationId } = viewEdge;

      if (isStandalone) {
        withUndo('vfs', 'Change Relation Kind', activeTabId, (draft) => {
          const node = draftFile(draft, activeTabId);
          if (!node?.localModel?.relations[relationId]) return;
          node.localModel.relations[relationId].kind = kind;
          node.localModel.updatedAt = Date.now();
        });
      } else {
        withUndo('model', 'Change Relation Kind', 'global', (draft) => {
          if (!draft.model?.relations[relationId]) return;
          draft.model.relations[relationId].kind = kind;
          draft.model.updatedAt = Date.now();
        });
      }
    },
    [activeTabId, isStandalone],
  );

  const updateEdgeStyle = useCallback(
    (viewEdgeId: string, style: EdgeStylePatch) => {
      if (!activeTabId) return;
      // View-only change (style lives on the ViewEdge) → single vfs transaction.
      // Only keys present in the patch are touched; null clears the property.
      withUndo('vfs', 'Edit Edge Style', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        const ve = node.content.edges.find((e) => e.id === viewEdgeId);
        if (!ve) return;
        if ('color' in style) {
          if (style.color == null) delete ve.color;
          else ve.color = style.color;
        }
        if ('lineWidth' in style) {
          if (style.lineWidth == null) delete ve.lineWidth;
          else ve.lineWidth = style.lineWidth;
        }
        if ('lineStyle' in style) {
          if (style.lineStyle == null) delete ve.lineStyle;
          else ve.lineStyle = style.lineStyle;
        }
        if ('fontFamily' in style) {
          if (style.fontFamily == null) delete ve.fontFamily;
          else ve.fontFamily = style.fontFamily;
        }
        if ('fontSize' in style) {
          if (style.fontSize == null) delete ve.fontSize;
          else ve.fontSize = style.fontSize;
        }
      });
    },
    [activeTabId],
  );

  return { deleteEdgeById, reverseEdgeById, changeEdgeKind, setEdgeEndNavigable, updateVFSEdgeProps, updateEdgeWaypoints, updateEdgeRoutingMode, updateEdgeStyle, relinkEdgeEndpoint };
}
