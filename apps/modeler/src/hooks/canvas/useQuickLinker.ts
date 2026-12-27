/**
 * useQuickLinker — "create node from a connection drag" (Quick Linker).
 *
 * When the user drags a connection out of a node's anchor and releases on empty
 * canvas, KonvaCanvas opens a node-type picker; choosing a type calls
 * createNodeAndConnect, which instantiates a new node AND the relation linking it
 * to the source — both in a **single undo transaction** (one Ctrl+Z reverts both).
 *
 * Reuses the same building blocks as the rest of the canvas:
 *   - VFS_DROP_CONFIG[stereotype]  — node element builders (shared with drag&drop).
 *   - the relation-kind / endpoint rules from useCanvasEventHandlers.onConnect.
 *
 * Standalone diagrams write to the file's localModel; shared diagrams write to the
 * global model store — same split as onConnect / useKonvaDnD.
 */

import { useCallback } from 'react';
import { useVFSStore } from '../../store/project-vfs.store';
import { emptyFileModel, emptyModel } from '../../store/emptyModel';
import { useModelStore } from '../../store/model.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { getLocalModel } from '../../store/standaloneModelOps';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import { undoTransaction } from '../../core/undo/undoBridge';
import { newNodeCorner } from '../../canvas/hooks/useKonvaDnD';
import { packageLineKind, TOOL_TO_RELATION_KIND } from '../../canvas/interactions/relationKinds';
import { VFS_DROP_CONFIG } from '../../canvas/hooks/dropConfig';
import { quickLinkArch } from '../../features/diagram/hooks/controllers/architectureDiagram';
import type { stereotype } from '../../features/diagram/types/diagram.types';
import type {
  RelationKind,
  VFSFile,
  DiagramView,
  ViewNode,
  ViewEdge,
} from '../../core/domain/vfs/vfs.types';

export interface UseQuickLinkerParams {
  activeTabId: string | null;
}

export interface UseQuickLinkerResult {
  /**
   * Creates a new node of `stereo` at `worldPos` and a relation from `sourceVNId`
   * (an existing ViewNode id) to it, in one undo transaction. The relation kind
   * is derived from the active palette mode (with note/package overrides).
   */
  createNodeAndConnect: (
    sourceVNId: string,
    stereo: stereotype,
    worldPos: { x: number; y: number },
  ) => void;
}

export function useQuickLinker({ activeTabId }: UseQuickLinkerParams): UseQuickLinkerResult {
  const createNodeAndConnect = useCallback(
    (sourceVNId: string, stereo: stereotype, worldPos: { x: number; y: number }) => {
      if (!activeTabId) return;

      const dropConfig = VFS_DROP_CONFIG[stereo];
      if (!dropConfig) return;

      const project = useVFSStore.getState().project;
      if (!project) return;
      const fileNode = project.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      const file = fileNode as VFSFile;
      if (!isDiagramView(file.content)) return;
      const view = file.content as DiagramView;

      const sourceVN = view.nodes.find((vn) => vn.id === sourceVNId);
      if (!sourceVN) return;

      const isStandalone = file.standalone === true;
      const isExternalFile = !!file.isExternal;
      const model = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;

      // The new node is centred on the drop point.
      const cornerFor = (viewNodeId: string, elementId: string, name: string) =>
        newNodeCorner(stereo, worldPos, file, model, { viewNodeId, elementId, name });

      // Architecture relations live in the repository, which has its own rules.
      if (file.diagramType === 'ARCHITECTURE_DIAGRAM') {
        if (model) {
          const name = dropConfig.getNextName(model);
          quickLinkArch(activeTabId, sourceVNId, stereo, name, cornerFor(crypto.randomUUID(), crypto.randomUUID(), name), worldPos);
        }
        return;
      }

      const isVisualOnly = !!dropConfig.isVisualOnly; // notes have no semantic element
      const newElementId = crypto.randomUUID();
      const newViewNodeId = crypto.randomUUID();
      const elementName = model && !isVisualOnly ? dropConfig.getNextName(model) : 'Note';
      const pos = cornerFor(newViewNodeId, newElementId, elementName);

      // ── Relation kind + endpoints (mirror onConnect) ──────────────────────
      const rawMode = useWorkspaceStore.getState().connectionModes?.[activeTabId] as string | undefined;
      const sourceIsNote = !sourceVN.elementId;
      const targetIsNote = isVisualOnly;
      // Notes use the ViewNode id as the relation endpoint (no semantic element).
      const sourceElementId = sourceVN.elementId || sourceVN.id;
      const targetElementId = isVisualOnly ? newViewNodeId : newElementId;
      const sourceIsPkg = !sourceIsNote && !!model?.packages[sourceElementId];
      const targetIsPkg = stereo === 'package';
      const kind: RelationKind =
        sourceIsNote || targetIsNote
          ? 'DEPENDENCY'
          : packageLineKind(TOOL_TO_RELATION_KIND[rawMode ?? ''], sourceIsPkg && targetIsPkg)
            ?? TOOL_TO_RELATION_KIND[rawMode ?? ''] ?? 'ASSOCIATION';

      const newRelationId = crypto.randomUUID();
      const newViewNode: ViewNode = {
        id: newViewNodeId,
        elementId: isVisualOnly ? '' : newElementId,
        x: pos.x,
        y: pos.y,
        ...(dropConfig.initialDimensions ?? {}),
      };
      const newViewEdge: ViewEdge = {
        id: crypto.randomUUID(),
        relationId: newRelationId,
        waypoints: [],
        // New edges default to free-form straight (legacy edges keep orthogonal).
        routingMode: 'straight',
      };

      if (isStandalone) {
        undoTransaction({
          label: 'Quick Linker',
          scope: activeTabId,
          mutations: [{
            store: 'vfs',
            mutate: (draft) => {
              const node = draft.project?.nodes[activeTabId];
              if (!node || node.type !== 'FILE') return;
              if (!node.localModel) node.localModel = emptyFileModel(node.name);
              if (!isVisualOnly) {
                dropConfig.applyToLocalModelDraft(node.localModel, newElementId, elementName);
              }
              node.localModel.relations[newRelationId] = {
                id: newRelationId, kind, sourceId: sourceElementId, targetId: targetElementId,
              };
              node.localModel.updatedAt = Date.now();
              if (isDiagramView(node.content)) {
                node.content.nodes.push(newViewNode);
                node.content.edges.push(newViewEdge);
              }
            },
          }],
        });
      } else {
        undoTransaction({
          label: 'Quick Linker',
          scope: 'global',
          mutations: [
            {
              store: 'model',
              mutate: (draft) => {
                if (!draft.model) {
                  draft.model = emptyModel(undefined, project.domainModelId);
                }
                if (!isVisualOnly) {
                  dropConfig.applyToModelDraft(draft.model, newElementId, elementName, isExternalFile || undefined);
                }
                draft.model.relations[newRelationId] = {
                  id: newRelationId, kind, sourceId: sourceElementId, targetId: targetElementId,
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
                node.content.nodes.push(newViewNode);
                node.content.edges.push(newViewEdge);
              },
            },
          ],
        });
      }
    },
    [activeTabId],
  );

  return { createNodeAndConnect };
}
