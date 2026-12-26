/**
 * useKonvaAutoLayout — dagre-based auto-layout for the Konva canvas (MAG-01.13).
 *
 * Reads node/edge data from VFSStore, runs dagre layout, writes back
 * updated positions via updateFileContent, then calls fitView.
 */

import i18n from 'i18next';
import { useCallback } from 'react';
import { useVFSStore } from '../../store/project-vfs.store';
import { useModelStore } from '../../store/model.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { useUiStore } from '../../store/uiStore';
import { useToastStore } from '../../store/toast.store';
import { useViewportControlStore } from '../store/viewportControlStore';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import { withUndo } from '../../core/undo/undoBridge';
import { nestedBoxesOf } from '../../features/diagram/hooks/controllers/nesting';
import { boxNestingFor } from '../../features/diagram/hooks/controllers/boxNesting';
import type { VFSFile, RelationKind } from '../../core/domain/vfs/vfs.types';

const NODE_WIDTH = 180;
const NODE_HEIGHT = 120;
const NODE_SEP = 80;
const RANK_SEP = 150;
const MARGIN = 40;

const REVERSED_KINDS = new Set<RelationKind>(['GENERALIZATION', 'REALIZATION']);

export const LOCKED_WARNING_KEY = 'libreuml.autoLayout.skipLockedWarning';

export function useKonvaAutoLayout() {
  const fitView = useViewportControlStore((s) => s.fitView);
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const openAutoLayoutLockedWarning = useUiStore((s) => s.openAutoLayoutLockedWarning);

  const executeLayout = useCallback(() => {
    const project = useVFSStore.getState().project;
    if (!activeTabId || !project) return;

    const fileNode = project.nodes[activeTabId];
    if (!fileNode || fileNode.type !== 'FILE') return;

    const content = (fileNode as VFSFile).content;
    if (!isDiagramView(content)) return;

    const view = content;
    const file = fileNode as VFSFile;
    const model = file.standalone ? file.localModel : useModelStore.getState().model;
    if (!model) return;

    import('dagre').then((mod) => {
      const dagre = mod.default;

      const g = new dagre.graphlib.Graph();
      g.setDefaultEdgeLabel(() => ({}));
      g.setGraph({
        rankdir: 'TB',
        nodesep: NODE_SEP,
        ranksep: RANK_SEP,
        marginx: MARGIN,
        marginy: MARGIN,
      });

      // ER attribute ovals are children positioned relative to their owner: they
      // travel rigidly with it, so dagre must not place them.
      // So does everything inside a box that holds others.
      const isErFile = fileNode.diagramType === 'ER_DIAGRAM';
      const nesting = boxNestingFor(fileNode.diagramType);
      const boxes = nesting ? nestedBoxesOf(view.nodes, nesting.rules(model)) : null;
      const laidOut = (vn: { parentPackageId?: string | null }) => !((isErFile || boxes) && vn.parentPackageId);
      const sizeOf = (id: string) => boxes?.get(id) ?? { width: NODE_WIDTH, height: NODE_HEIGHT };
      /** A line to something nested counts for the box that is being placed. */
      const placedFor = (id: string) => {
        let at = id;
        for (let holder = boxes?.has(at) ? view.nodes.find((n) => n.id === at)?.parentPackageId : null; holder;
          holder = view.nodes.find((n) => n.id === at)?.parentPackageId) at = holder;
        return at;
      };

      for (const vn of view.nodes) {
        if (!laidOut(vn)) continue;
        g.setNode(vn.id, { width: sizeOf(vn.id).width, height: sizeOf(vn.id).height });
      }

      const elementToViewNode = new Map<string, string>();
      for (const vn of view.nodes) {
        if (vn.elementId) elementToViewNode.set(vn.elementId, vn.id);
      }

      for (const ve of view.edges) {
        if (ve.anchorLocked) continue;
        const rel = model.relations[ve.relationId];
        if (!rel) continue;
        const from = elementToViewNode.get(rel.sourceId);
        const to = elementToViewNode.get(rel.targetId);
        if (!from || !to) continue;
        const srcVN = placedFor(from);
        const tgtVN = placedFor(to);
        if (srcVN === tgtVN) continue;

        if (REVERSED_KINDS.has(rel.kind)) {
          g.setEdge(tgtVN, srcVN);
        } else {
          g.setEdge(srcVN, tgtVN);
        }
      }

      dagre.layout(g);

      const updatedNodes = view.nodes.map((vn) => {
        if (!g.hasNode(vn.id)) return vn;
        const dn = g.node(vn.id);
        return {
          ...vn,
          x: dn.x - sizeOf(vn.id).width / 2,
          y: dn.y - sizeOf(vn.id).height / 2,
        };
      });

      withUndo('vfs', 'Auto-layout', activeTabId, (draft: any) => {
        const node = draft.project?.nodes[activeTabId];
        if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
        node.content.nodes = updatedNodes;
      });

      requestAnimationFrame(() => {
        fitView();
      });
    });
  }, [activeTabId, fitView]);

  const runLayout = useCallback(() => {
    const project = useVFSStore.getState().project;
    if (!activeTabId || !project) return;

    const fileNode = project.nodes[activeTabId];
    if (!fileNode || fileNode.type !== 'FILE') return;

    const content = (fileNode as VFSFile).content;
    if (!isDiagramView(content)) return;

    const hasLockedEdges = content.edges.some((e) => e.anchorLocked);

    if (hasLockedEdges) {
      const skipWarning = localStorage.getItem(LOCKED_WARNING_KEY) === 'true';
      if (skipWarning) {
        executeLayout();
        useToastStore.getState().show(i18n.t('toast.autoLayoutLocked'));
      } else {
        openAutoLayoutLockedWarning();
      }
    } else {
      executeLayout();
    }
  }, [activeTabId, executeLayout, openAutoLayoutLockedWarning]);

  return { runLayout, executeLayout };
}
