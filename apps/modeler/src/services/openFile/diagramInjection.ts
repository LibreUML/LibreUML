/** Puts a diagram read from a .luml export into the project. */
import i18n from 'i18next';
import type { IRAttribute, IROperation, ViewNode, ViewEdge, DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import { useWorkspaceStore } from '../../store/workspace.store';
import { useToastStore } from '../../store/toast.store';
import { standaloneModelOps } from '../../store/standaloneModelOps';
import { type OpenMode, ensureContext, findDiagramsFolderId } from './context';

// ─── Diagram injection (from .luml diagram export) ────────────────────────────

/**
 * Injects a pre-parsed DiagramView + partial SemanticModel into the workspace.
 *
 * All element and relation IDs are remapped to fresh UUIDs on import to prevent
 * any collision with elements already present in the target project's model.
 */
export async function injectDiagramIntoVFS(
  view: DiagramView,
  partialModel: SemanticModel,
  name: string,
  mode: OpenMode,
): Promise<void> {
  ensureContext(mode, name);

  // ── Standalone path: inject into per-file localModel ──────────────────────
  // Elements never touch the global SemanticModel — all writes go through
  // standaloneModelOps which targets the file's VFSFile.localModel.
  if (mode === 'standalone') {
    const fileId = useVFSStore.getState().createFile(
      null,                // always root for standalone files
      name,
      'CLASS_DIAGRAM',
      '.luml',
      false,               // isExternal: false
      true,                // standalone: true — seeds empty localModel automatically
    );

    const ops = standaloneModelOps(fileId);
    const idMap = new Map<string, string>();

    for (const [oldId, cls] of Object.entries(partialModel.classes)) {
      const newAttrs: IRAttribute[] = cls.attributeIds
        .map((id) => partialModel.attributes[id])
        .filter(Boolean)
        .map((a) => ({ ...a, id: crypto.randomUUID() }));
      const newOps: IROperation[] = cls.operationIds
        .map((id) => partialModel.operations[id])
        .filter(Boolean)
        .map((o) => ({ ...o, id: crypto.randomUUID(), parameters: o.parameters ?? [] }));
      const newId = cls.isAbstract
        ? ops.createAbstractClass({ name: cls.name, packageName: cls.packageName, attributeIds: [], operationIds: [], visibility: cls.visibility })
        : ops.createClass({ name: cls.name, packageName: cls.packageName, attributeIds: [], operationIds: [], visibility: cls.visibility, isAbstract: false });
      ops.setElementMembers(newId, newAttrs, newOps);
      idMap.set(oldId, newId);
    }

    for (const [oldId, iface] of Object.entries(partialModel.interfaces)) {
      const newOps: IROperation[] = iface.operationIds
        .map((id) => partialModel.operations[id])
        .filter(Boolean)
        .map((o) => ({ ...o, id: crypto.randomUUID(), parameters: o.parameters ?? [] }));
      const newId = ops.createInterface({ name: iface.name, packageName: iface.packageName, operationIds: [], visibility: iface.visibility });
      ops.setElementMembers(newId, [], newOps);
      idMap.set(oldId, newId);
    }

    for (const [oldId, enm] of Object.entries(partialModel.enums)) {
      const newId = ops.createEnum({ name: enm.name, packageName: enm.packageName, literals: [...(enm.literals ?? [])], visibility: enm.visibility });
      idMap.set(oldId, newId);
    }

    for (const [oldRelId, rel] of Object.entries(partialModel.relations)) {
      const newSourceId = idMap.get(rel.sourceId);
      const newTargetId = idMap.get(rel.targetId);
      if (!newSourceId || !newTargetId) continue;
      const { id: _id, ...relData } = rel;
      const newRelId = ops.createRelation({
        ...relData,
        sourceId: newSourceId,
        targetId: newTargetId,
        ...(rel.sourceEnd ? { sourceEnd: { ...rel.sourceEnd, elementId: newSourceId } } : {}),
        ...(rel.targetEnd ? { targetEnd: { ...rel.targetEnd, elementId: newTargetId } } : {}),
      });
      idMap.set(oldRelId, newRelId);
    }

    for (const pkgName of (partialModel.packageNames ?? [])) {
      if (pkgName) ops.addPackageName(pkgName);
    }

    // Fallback: collect package names from individual elements (for older exports)
    const packageNamesFromElements = new Set<string>();
    for (const cls of Object.values(partialModel.classes)) {
      if (cls.packageName) packageNamesFromElements.add(cls.packageName);
    }
    for (const iface of Object.values(partialModel.interfaces)) {
      if (iface.packageName) packageNamesFromElements.add(iface.packageName);
    }
    for (const enm of Object.values(partialModel.enums)) {
      if (enm.packageName) packageNamesFromElements.add(enm.packageName);
    }
    for (const pkgName of packageNamesFromElements) {
      ops.addPackageName(pkgName);
    }

    const viewNodes: ViewNode[] = view.nodes.flatMap((n) => {
      if (!n.elementId) return [{ ...n, id: crypto.randomUUID() }];
      if (!idMap.has(n.elementId)) return [];
      return [{ ...n, id: crypto.randomUUID(), elementId: idMap.get(n.elementId)! }];
    });

    // Distribute nodes in a grid layout to avoid overlapping
    const GRID_SPACING = 250; // spacing between nodes
    const COLS = Math.ceil(Math.sqrt(viewNodes.length)); // square-ish grid
    viewNodes.forEach((node, index) => {
      const col = index % COLS;
      const row = Math.floor(index / COLS);
      node.x = 100 + col * GRID_SPACING;
      node.y = 100 + row * GRID_SPACING;
    });

    const viewEdges: ViewEdge[] = view.edges
      .filter((e) => idMap.has(e.relationId))
      .map((e) => ({ ...e, id: crypto.randomUUID(), relationId: idMap.get(e.relationId)! }));

    useVFSStore.getState().updateFileContent(fileId, { diagramId: fileId, nodes: viewNodes, edges: viewEdges });
    useWorkspaceStore.getState().openTab(fileId);
    useToastStore.getState().show(i18n.t('toast.openedStandalone', { name }));
    return;
  }

  // ── Project path: inject into global SemanticModel ────────────────────────
  const modelStore = useModelStore.getState();

  // ── Remap and create IR elements ───────────────────────────────────────────
  const idMap = new Map<string, string>(); // oldId → newId

  // Classes
  for (const [oldId, cls] of Object.entries(partialModel.classes)) {
    const newAttrs: IRAttribute[] = cls.attributeIds
      .map((id) => partialModel.attributes[id])
      .filter(Boolean)
      .map((a) => ({ ...a, id: crypto.randomUUID() }));

    const newOps: IROperation[] = cls.operationIds
      .map((id) => partialModel.operations[id])
      .filter(Boolean)
      .map((o) => ({
        ...o,
        id: crypto.randomUUID(),
        parameters: o.parameters ?? [],
      }));

    const newId = cls.isAbstract
      ? modelStore.createAbstractClass({
          name: cls.name,
          packageName: cls.packageName,
          attributeIds: [],
          operationIds: [],
          visibility: cls.visibility,
        })
      : modelStore.createClass({
          name: cls.name,
          packageName: cls.packageName,
          attributeIds: [],
          operationIds: [],
          visibility: cls.visibility,
          isAbstract: false,
        });

    modelStore.setElementMembers(newId, newAttrs, newOps);
    idMap.set(oldId, newId);
  }

  // Interfaces
  for (const [oldId, iface] of Object.entries(partialModel.interfaces)) {
    const newOps: IROperation[] = iface.operationIds
      .map((id) => partialModel.operations[id])
      .filter(Boolean)
      .map((o) => ({
        ...o,
        id: crypto.randomUUID(),
        parameters: o.parameters ?? [],
      }));

    const newId = modelStore.createInterface({
      name: iface.name,
      packageName: iface.packageName,
      operationIds: [],
      visibility: iface.visibility,
    });
    modelStore.setElementMembers(newId, [], newOps);
    idMap.set(oldId, newId);
  }

  // Enums
  for (const [oldId, enm] of Object.entries(partialModel.enums)) {
    const newId = modelStore.createEnum({
      name: enm.name,
      packageName: enm.packageName,
      literals: [...(enm.literals ?? [])],
      visibility: enm.visibility,
    });
    idMap.set(oldId, newId);
  }

  // Sync package names from the imported model
  // First, add any packageNames array from the model
  for (const pkgName of (partialModel.packageNames ?? [])) {
    if (pkgName) modelStore.addPackageName(pkgName);
  }
  
  // Fallback: collect package names from individual elements (for older exports)
  const packageNamesFromElements = new Set<string>();
  for (const cls of Object.values(partialModel.classes)) {
    if (cls.packageName) packageNamesFromElements.add(cls.packageName);
  }
  for (const iface of Object.values(partialModel.interfaces)) {
    if (iface.packageName) packageNamesFromElements.add(iface.packageName);
  }
  for (const enm of Object.values(partialModel.enums)) {
    if (enm.packageName) packageNamesFromElements.add(enm.packageName);
  }
  for (const pkgName of packageNamesFromElements) {
    modelStore.addPackageName(pkgName);
  }

  // Relations (after all elements so source/target IDs can be remapped)
  for (const [oldRelId, rel] of Object.entries(partialModel.relations)) {
    const newSourceId = idMap.get(rel.sourceId);
    const newTargetId = idMap.get(rel.targetId);
    if (!newSourceId || !newTargetId) continue;

    const newRelId = modelStore.createRelation({
      kind: rel.kind,
      sourceId: newSourceId,
      targetId: newTargetId,
      name: rel.name,
      stereotypes: rel.stereotypes,
      ...(rel.sourceEnd || rel.targetEnd
        ? {
            sourceEnd: rel.sourceEnd
              ? { ...rel.sourceEnd, elementId: newSourceId }
              : undefined,
            targetEnd: rel.targetEnd
              ? { ...rel.targetEnd, elementId: newTargetId }
              : undefined,
          }
        : {}),
    });
    idMap.set(oldRelId, newRelId);
  }

  // ── Build new DiagramView with remapped IDs ────────────────────────────────
  const parentId = findDiagramsFolderId();

  const fileId = useVFSStore.getState().createFile(
    parentId,
    name,
    'CLASS_DIAGRAM',
    '.luml',
    false,
  );

  const viewNodes: ViewNode[] = view.nodes.flatMap((n) => {
    // Note ViewNodes use an empty elementId as a sentinel (view-only, no IR element).
    // Pass them through with a fresh id while preserving their content / noteTitle.
    if (!n.elementId) {
      return [{ ...n, id: crypto.randomUUID() }];
    }
    if (!idMap.has(n.elementId)) return [];
    return [{ ...n, id: crypto.randomUUID(), elementId: idMap.get(n.elementId)! }];
  });

  // Distribute nodes in a grid layout to avoid overlapping
  const GRID_SPACING = 250; // spacing between nodes
  const COLS = Math.ceil(Math.sqrt(viewNodes.length)); // square-ish grid
  viewNodes.forEach((node, index) => {
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    node.x = 100 + col * GRID_SPACING;
    node.y = 100 + row * GRID_SPACING;
  });

  const viewEdges: ViewEdge[] = view.edges
    .filter((e) => idMap.has(e.relationId))
    .map((e) => ({
      ...e,
      id: crypto.randomUUID(),
      relationId: idMap.get(e.relationId)!,
    }));

  useVFSStore.getState().updateFileContent(fileId, {
    diagramId: fileId,
    nodes: viewNodes,
    edges: viewEdges,
  });

  useWorkspaceStore.getState().openTab(fileId);
}
