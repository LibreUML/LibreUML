import i18n from 'i18next';
import { useCallback } from 'react';
import { useVFSStore } from '../../store/project-vfs.store';
import { useModelStore } from '../../store/model.store';
import { useToastStore } from '../../store/toast.store';
import { useSelectionStore } from '../../store/selection.store';
import { getLocalModel } from '../../store/standaloneModelOps';
import { hideFromDiagram, requestDeleteArchElement } from '../../features/diagram/hooks/controllers/architectureDiagram';
import { deleteElement } from '../../features/diagram/actions/deleteElement';
import { applyDuplicateStateVertex } from '../../store/stateMachineModelOps';
import { applyDuplicateDeploymentElement, deploymentElement } from '../../store/deploymentModelOps';
import { withDescendants } from '../../features/diagram/hooks/controllers/nesting';
import { boxNestingFor } from '../../features/diagram/hooks/controllers/boxNesting';
import { undoTransaction, withUndo } from '../../core/undo/undoBridge';
import type {
  DiagramView,
  VFSFile,
  ViewNode,
  IRAttribute,
  IROperation,
  SemanticModel,
  NodeBorderStyle,
} from '../../core/domain/vfs/vfs.types';
import { isDiagramView } from '../../features/diagram/hooks/useVFSCanvasController';
import { applyDuplicateSimpleElement, canDuplicateElement } from '../../store/duplicateSimpleElement';
import { draftFile } from '../../store/draftFile';
import { withoutClassLink } from '../../store/modelOps/classLink';

/**
 * Partial visual-style patch applied to view nodes. Only the keys present
 * are touched; a `null` value clears that property, an omitted key leaves it
 * untouched. Lets the toolbar set just one property without disturbing others,
 * while the format painter passes the whole set.
 */
export interface NodeStylePatch {
  color?: string | null;
  borderWidth?: number | null;
  borderStyle?: NodeBorderStyle | null;
  fontFamily?: string | null;
  fontSize?: number | null;
}

function getNextName(existingNames: string[], baseName: string): string {
  const base = baseName.replace(/\s+\d+$/, '');
  let n = 2;
  while (existingNames.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export interface UseNodeActionsParams {
  activeTabId: string | null;
  isStandalone: boolean;
}

export interface UseNodeActionsResult {
  removeNodeFromDiagram: (viewNodeId: string) => void;
  deleteElementFromModel: (viewNodeId: string) => void;
  duplicateNode: (viewNodeId: string) => string | null;
  /**
   * Applies a visual style patch (color / border width / border line style) to one
   * or more view nodes in a single undo transaction. Only keys present in
   * `style` are touched; `null` clears that property.
   */
  applyNodeStyle: (viewNodeIds: string[], style: NodeStylePatch) => void;
}

/** True for a node that draws an architecture element; those have their own rules. */
function isArchitectureNode(fileId: string, vn: ViewNode): boolean {
  const file = useVFSStore.getState().project?.nodes[fileId];
  return !!vn.elementId && file?.type === 'FILE' && (file as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM';
}

export function useNodeActions({
  activeTabId,
  isStandalone,
}: UseNodeActionsParams): UseNodeActionsResult {
  const removeNodeFromDiagram = useCallback(
    (viewNodeId: string) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const removedVN = currentView.nodes.find((vn) => vn.id === viewNodeId);
      if (!removedVN) return;
      if (isArchitectureNode(activeTabId, removedVN)) {
        hideFromDiagram(activeTabId, [viewNodeId]);
        return;
      }

      const activeModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;

      // What is drawn inside a box that holds others leaves the diagram with it.
      const gone = boxNestingFor((fileNode as VFSFile).diagramType)
        ? withDescendants(currentView.nodes, [viewNodeId])
        : new Set([viewNodeId]);
      const elementIds = new Set(currentView.nodes.filter((vn) => gone.has(vn.id)).map((vn) => vn.elementId).filter(Boolean));

      const updatedNodes = currentView.nodes.filter((vn) => !gone.has(vn.id));
      let updatedEdges = currentView.edges;
      if (elementIds.size > 0 && activeModel) {
        updatedEdges = currentView.edges.filter((ve) => {
          const relation = activeModel.relations[ve.relationId];
          if (!relation) return false;
          return !elementIds.has(relation.sourceId) && !elementIds.has(relation.targetId);
        });
      }

      withUndo('vfs', 'Remove from Diagram', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        node.content.nodes = updatedNodes;
        node.content.edges = updatedEdges;
      });
    },
    [activeTabId, isStandalone],
  );

  const deleteElementFromModel = useCallback(
    (viewNodeId: string) => {
      if (!activeTabId) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const removedVN = currentView.nodes.find((vn) => vn.id === viewNodeId);
      if (!removedVN?.elementId) return;
      if (isArchitectureNode(activeTabId, removedVN)) {
        requestDeleteArchElement(activeTabId, removedVN.elementId);
        return;
      }

      const name = deleteElement(removedVN.elementId, isStandalone ? activeTabId : undefined);
      if (name === null) return;
      const message = isStandalone ? 'toast.deletedStandalone' : 'toast.deletedFromModel';
      useToastStore.getState().show(i18n.t(message, { name }));
    },
    [activeTabId, isStandalone],
  );

  const duplicateNode = useCallback(
    (viewNodeId: string): string | null => {
      if (!activeTabId) return null;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return null;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return null;
      if (!isDiagramView((fileNode as VFSFile).content)) return null;

      const currentView = (fileNode as VFSFile).content as DiagramView;
      const sourceVN = currentView.nodes.find((vn) => vn.id === viewNodeId);
      if (!sourceVN) return null;
      // An element exists once: there is no second copy of it to draw.
      if (isArchitectureNode(activeTabId, sourceVN)) return null;

      // NOTE-only duplicate (no semantic element)
      if (!sourceVN.elementId) {
        const newViewNode: ViewNode = {
          id: crypto.randomUUID(),
          elementId: '',
          x: sourceVN.x + 50,
          y: sourceVN.y + 50,
          content: sourceVN.content,
          noteTitle: sourceVN.noteTitle ? `${sourceVN.noteTitle} 2` : 'Note 2',
        };
        withUndo('vfs', 'Duplicate Note', activeTabId, (draft) => {
          const node = draftFile(draft, activeTabId);
          if (!node || !isDiagramView(node.content)) return;
          node.content.nodes.push(newViewNode);
        });
        useSelectionStore.getState().setSelectedNodes([newViewNode.id]);
        return newViewNode.id;
      }

      const elementId = sourceVN.elementId;
      // Without a copy of the element the new node would point at nothing.
      const sourceModel = isStandalone ? getLocalModel(activeTabId) : useModelStore.getState().model;
      if (!sourceModel || !canDuplicateElement(sourceModel, elementId)) return null;
      const newViewNodeId = crypto.randomUUID();
      const newElementId = crypto.randomUUID();

      if (isStandalone) {
        const localM = getLocalModel(activeTabId);
        if (!localM) return null;

        const cls = localM.classes[elementId];
        const iface = localM.interfaces[elementId];
        const enm = localM.enums[elementId];
        const domainEntity = localM.domainEntities?.[elementId];
        const vertex = localM.stateVertices?.[elementId];
        const deployed = deploymentElement(localM, elementId);

        undoTransaction({
          label: 'Duplicate Node',
          scope: activeTabId,
          mutations: [{
            store: 'vfs',
            mutate: (draft) => {
              const node = draftFile(draft, activeTabId);
              if (!node || !node.localModel) return;
              const lm: SemanticModel = node.localModel;

              if (domainEntity) {
                const newAttrIds: string[] = [];
                lm.domainAttributes = lm.domainAttributes ?? {};
                for (const aid of domainEntity.attributeIds) {
                  const a = lm.domainAttributes[aid]; if (!a) continue;
                  const nid = crypto.randomUUID();
                  lm.domainAttributes[nid] = { ...a, id: nid };
                  newAttrIds.push(nid);
                }
                const existingNames = Object.values(lm.domainEntities ?? {}).map((e) => e.name);
                const newName = getNextName(existingNames, domainEntity.name);
                lm.domainEntities = lm.domainEntities ?? {};
                lm.domainEntities[newElementId] = { ...withoutClassLink(domainEntity), id: newElementId, name: newName, attributeIds: newAttrIds };
              } else if (cls) {
                const newAttrIds: string[] = [];
                const newAttrs: IRAttribute[] = [];
                for (const aid of cls.attributeIds) {
                  const a = lm.attributes[aid]; if (!a) continue;
                  const nid = crypto.randomUUID();
                  newAttrs.push({ ...a, id: nid }); newAttrIds.push(nid);
                }
                const newOpIds: string[] = [];
                const newOps: IROperation[] = [];
                for (const oid of cls.operationIds) {
                  const o = lm.operations[oid]; if (!o) continue;
                  const nid = crypto.randomUUID();
                  newOps.push({ ...o, id: nid }); newOpIds.push(nid);
                }
                const existingNames = Object.values(lm.classes).map((c) => c.name);
                const newName = getNextName(existingNames, cls.name);
                lm.classes[newElementId] = { ...cls, id: newElementId, name: newName, attributeIds: newAttrIds, operationIds: newOpIds };
                newAttrs.forEach((a) => { lm.attributes[a.id] = a; });
                newOps.forEach((o) => { lm.operations[o.id] = o; });
              } else if (iface) {
                const newOpIds: string[] = [];
                const newOps: IROperation[] = [];
                for (const oid of iface.operationIds) {
                  const o = lm.operations[oid]; if (!o) continue;
                  const nid = crypto.randomUUID();
                  newOps.push({ ...o, id: nid }); newOpIds.push(nid);
                }
                const existingNames = Object.values(lm.interfaces).map((i) => i.name);
                const newName = getNextName(existingNames, iface.name);
                lm.interfaces[newElementId] = { ...iface, id: newElementId, name: newName, operationIds: newOpIds };
                newOps.forEach((o) => { lm.operations[o.id] = o; });
              } else if (enm) {
                const existingNames = Object.values(lm.enums).map((e) => e.name);
                const newName = getNextName(existingNames, enm.name);
                lm.enums[newElementId] = { ...enm, id: newElementId, name: newName };
              } else if (vertex) {
                applyDuplicateStateVertex(lm, vertex.id, newElementId);
              } else if (deployed) {
                applyDuplicateDeploymentElement(lm, elementId, newElementId);
              } else {
                applyDuplicateSimpleElement(lm, elementId, newElementId, getNextName);
              }
              lm.updatedAt = Date.now();

              if (isDiagramView(node.content)) {
                // A copy of something nested stays where the original is: inside its holder.
                node.content.nodes.push({ id: newViewNodeId, elementId: newElementId, x: sourceVN.x + 50, y: sourceVN.y + 50, ...((vertex || deployed) && sourceVN.parentPackageId && { parentPackageId: sourceVN.parentPackageId }) });
              }
            },
          }],
        });
      } else {
        const ms = useModelStore.getState();
        if (!ms.model) return null;

        const cls = ms.model.classes[elementId];
        const iface = ms.model.interfaces[elementId];
        const enm = ms.model.enums[elementId];
        const domainEntity = ms.model.domainEntities?.[elementId];
        const vertex = ms.model.stateVertices?.[elementId];
        const deployed = deploymentElement(ms.model, elementId);

        // Pre-compute new IDs for attrs/ops outside the transaction so they're consistent
        const attrMap = new Map<string, string>();
        const opMap = new Map<string, string>();
        const domainAttrMap = new Map<string, string>();
        if (cls) {
          cls.attributeIds.forEach((id) => attrMap.set(id, crypto.randomUUID()));
          cls.operationIds.forEach((id) => opMap.set(id, crypto.randomUUID()));
        } else if (iface) {
          iface.operationIds.forEach((id) => opMap.set(id, crypto.randomUUID()));
        } else if (domainEntity) {
          domainEntity.attributeIds.forEach((id) => domainAttrMap.set(id, crypto.randomUUID()));
        }

        undoTransaction({
          label: 'Duplicate Node',
          scope: 'global',
          mutations: [
            {
              store: 'model',
              mutate: (draft) => {
                if (!draft.model) return;
                const m = draft.model;
                if (domainEntity) {
                  const newAttrIds = domainEntity.attributeIds.map((id: string) => domainAttrMap.get(id)!);
                  domainEntity.attributeIds.forEach((id: string) => {
                    const a = m.domainAttributes?.[id];
                    if (a) { m.domainAttributes = m.domainAttributes ?? {}; m.domainAttributes[domainAttrMap.get(id)!] = { ...a, id: domainAttrMap.get(id)! }; }
                  });
                  const existingNames = Object.values(m.domainEntities ?? {}).map((e) => e.name);
                  const newName = getNextName(existingNames, domainEntity.name);
                  m.domainEntities = m.domainEntities ?? {};
                  m.domainEntities[newElementId] = { ...withoutClassLink(domainEntity), id: newElementId, name: newName, attributeIds: newAttrIds };
                } else if (cls) {
                  const newAttrIds = cls.attributeIds.map((id: string) => attrMap.get(id)!);
                  const newOpIds = cls.operationIds.map((id: string) => opMap.get(id)!);
                  cls.attributeIds.forEach((id: string) => {
                    const a = m.attributes[id]; if (a) m.attributes[attrMap.get(id)!] = { ...a, id: attrMap.get(id)! };
                  });
                  cls.operationIds.forEach((id: string) => {
                    const o = m.operations[id]; if (o) m.operations[opMap.get(id)!] = { ...o, id: opMap.get(id)! };
                  });
                  const existingNames = Object.values(m.classes).map((c) => c.name);
                  const newName = getNextName(existingNames, cls.name);
                  m.classes[newElementId] = { ...cls, id: newElementId, name: newName, attributeIds: newAttrIds, operationIds: newOpIds };
                } else if (iface) {
                  const newOpIds = iface.operationIds.map((id: string) => opMap.get(id)!);
                  iface.operationIds.forEach((id: string) => {
                    const o = m.operations[id]; if (o) m.operations[opMap.get(id)!] = { ...o, id: opMap.get(id)! };
                  });
                  const existingNames = Object.values(m.interfaces).map((i) => i.name);
                  const newName = getNextName(existingNames, iface.name);
                  m.interfaces[newElementId] = { ...iface, id: newElementId, name: newName, operationIds: newOpIds };
                } else if (enm) {
                  const existingNames = Object.values(m.enums).map((e) => e.name);
                  const newName = getNextName(existingNames, enm.name);
                  m.enums[newElementId] = { ...enm, id: newElementId, name: newName };
                } else if (vertex) {
                  applyDuplicateStateVertex(m, vertex.id, newElementId);
                } else if (deployed) {
                  applyDuplicateDeploymentElement(m, elementId, newElementId);
                } else {
                  applyDuplicateSimpleElement(m, elementId, newElementId, getNextName);
                }
                m.updatedAt = Date.now();
              },
            },
            {
              store: 'vfs',
              mutate: (draft) => {
                const node = draftFile(draft, activeTabId);
                if (!node || !isDiagramView(node.content)) return;
                // A copy of something nested stays where the original is: inside its holder.
                node.content.nodes.push({ id: newViewNodeId, elementId: newElementId, x: sourceVN.x + 50, y: sourceVN.y + 50, ...((vertex || deployed) && sourceVN.parentPackageId && { parentPackageId: sourceVN.parentPackageId }) });
              },
            },
          ],
        });
      }

      useSelectionStore.getState().setSelectedNodes([newViewNodeId]);
      return newViewNodeId;
    },
    [activeTabId, isStandalone],
  );

  const applyNodeStyle = useCallback(
    (viewNodeIds: string[], style: NodeStylePatch) => {
      if (!activeTabId || viewNodeIds.length === 0) return;
      const currentProject = useVFSStore.getState().project;
      if (!currentProject) return;
      const fileNode = currentProject.nodes[activeTabId];
      if (!fileNode || fileNode.type !== 'FILE') return;
      if (!isDiagramView((fileNode as VFSFile).content)) return;

      const idSet = new Set(viewNodeIds);
      // View-only change (style lives on the ViewNode) → single vfs transaction.
      // Only keys present in the patch are touched; null clears the property.
      withUndo('vfs', 'Apply Style', activeTabId, (draft) => {
        const node = draftFile(draft, activeTabId);
        if (!node || !isDiagramView(node.content)) return;
        for (const vn of node.content.nodes as ViewNode[]) {
          if (!idSet.has(vn.id)) continue;
          if ('color' in style) {
            if (style.color == null) delete vn.color;
            else vn.color = style.color;
          }
          if ('borderWidth' in style) {
            if (style.borderWidth == null) delete vn.borderWidth;
            else vn.borderWidth = style.borderWidth;
          }
          if ('borderStyle' in style) {
            if (style.borderStyle == null) delete vn.borderStyle;
            else vn.borderStyle = style.borderStyle;
          }
          if ('fontFamily' in style) {
            if (style.fontFamily == null) delete vn.fontFamily;
            else vn.fontFamily = style.fontFamily;
          }
          if ('fontSize' in style) {
            if (style.fontSize == null) delete vn.fontSize;
            else vn.fontSize = style.fontSize;
          }
        }
      });
    },
    [activeTabId],
  );

  return { removeNodeFromDiagram, deleteElementFromModel, duplicateNode, applyNodeStyle };
}
