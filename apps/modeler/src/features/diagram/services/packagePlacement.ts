/**
 * Puts a package from the model on a diagram: by itself, or with its
 * classifiers and direct sub-packages laid out inside it.
 */
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { getLocalModel } from '../../../store/standaloneModelOps';
import { isDiagramView } from '../hooks/useVFSCanvasController';
import { undoTransaction } from '../../../core/undo/undoBridge';
import type { VFSFile } from '../../../core/domain/vfs/vfs.types';
import { measureElementSize } from '../../../canvas/engine/elementSize';

export interface PlacePackageInput {
  activeTabId: string;
  packageFullPath: string;
  position: { x: number; y: number };
  isStandaloneFile: boolean;
  /** The drawn package it goes inside, if its parent is on the diagram. */
  parentViewNodeId?: string | null;
}

export function placePackage({
  activeTabId, packageFullPath, position, isStandaloneFile, parentViewNodeId = null,
}: PlacePackageInput): void {
  const freshProject = useVFSStore.getState().project;
  if (!freshProject) return;
  const currentModel = isStandaloneFile ? getLocalModel(activeTabId) : useModelStore.getState().model;

  const newElementId = crypto.randomUUID();
  const newViewNodeId = crypto.randomUUID();

  // If package already exists in model, just add a view node
  if (currentModel?.packages) {
    const existingPkg =
      Object.values(currentModel.packages).find((p) => p.name === packageFullPath) ??
      Object.values(currentModel.packages).find((p) => p.name === packageFullPath.split('.').pop());
    if (existingPkg) {
      undoTransaction({
        label: `Add to canvas: ${packageFullPath}`,
        scope: isStandaloneFile ? activeTabId : 'global',
        mutations: [{
          store: 'vfs',
          mutate: (draft: any) => {
            const node = draft.project?.nodes[activeTabId];
            if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
            if (node.content.nodes.some((vn: any) => vn.elementId === existingPkg.id)) return;
            node.content.nodes.push({
              id: newViewNodeId, elementId: existingPkg.id,
              x: position.x, y: position.y, collapsed: false, parentPackageId: parentViewNodeId,
            });
          },
        }],
        affectedElementIds: [existingPkg.id],
      });
      return;
    }
  }

  if (isStandaloneFile) {
    undoTransaction({
      label: `Create Package: ${packageFullPath}`,
      scope: activeTabId,
      mutations: [{
        store: 'vfs',
        mutate: (draft: any) => {
          const node = draft.project?.nodes[activeTabId];
          if (!node || node.type !== 'FILE') return;
          if (!node.localModel) {
            const now = Date.now();
            node.localModel = {
              id: crypto.randomUUID(), name: `${node.name} (standalone)`, version: '1.0.0',
              packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
              attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
              objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
              packageNames: [],
              createdAt: now, updatedAt: now,
            };
          }
          // Ensure packageNames array exists
          if (!node.localModel.packageNames) node.localModel.packageNames = [];
          
          node.localModel.packages[newElementId] = {
            id: newElementId, name: packageFullPath, kind: 'PACKAGE',
            packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
          };
          // Remove from packageNames to avoid duplication in sidebar
          node.localModel.packageNames = node.localModel.packageNames.filter(
            (name: string) => name !== packageFullPath
          );
          node.localModel.updatedAt = Date.now();
          if (isDiagramView(node.content)) {
            node.content.nodes.push({
              id: newViewNodeId, elementId: newElementId,
              x: position.x, y: position.y, collapsed: false, parentPackageId: parentViewNodeId,
            });
          }
        },
      }],
    });
  } else {
    const domainModelId = freshProject.domainModelId ?? crypto.randomUUID();
    undoTransaction({
      label: `Create Package: ${packageFullPath}`,
      scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft: any) => {
            if (!draft.model) {
              const now = Date.now();
              draft.model = {
                id: domainModelId, name: 'Domain Model', version: '1.0.0',
                packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
                attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
                objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
                packageNames: [], createdAt: now, updatedAt: now,
              };
            }
            // Ensure packageNames array exists
            if (!draft.model.packageNames) draft.model.packageNames = [];
            
            draft.model.packages[newElementId] = {
              id: newElementId, name: packageFullPath, kind: 'PACKAGE',
              packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
            };
            // Remove from packageNames to avoid duplication in sidebar
            draft.model.packageNames = draft.model.packageNames.filter(
              (name: string) => name !== packageFullPath
            );
            draft.model.updatedAt = Date.now();
          },
        },
        {
          store: 'vfs',
          mutate: (draft: any) => {
            const node = draft.project?.nodes[activeTabId];
            if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
            node.content.nodes.push({
              id: newViewNodeId, elementId: newElementId,
              x: position.x, y: position.y, collapsed: false, parentPackageId: parentViewNodeId,
            });
          },
        },
      ],
    });
  }
}

export interface PlacePackageHierarchyInput {
  activeTabId: string;
  parentPath: string;
  position: { x: number; y: number };
  isStandaloneFile: boolean;
}

export function placePackageHierarchy({ activeTabId, parentPath, position, isStandaloneFile }: PlacePackageHierarchyInput): void {
  const freshProject = useVFSStore.getState().project;
  if (!freshProject) return;
  const freshFileNode = freshProject.nodes[activeTabId] as VFSFile;
  if (!freshFileNode || freshFileNode.type !== 'FILE') return;
  if (!isDiagramView(freshFileNode.content)) return;

  const currentModel = isStandaloneFile ? getLocalModel(activeTabId) : useModelStore.getState().model;
  if (!currentModel) return;

  // Layout constants — spacing is content-driven (real node sizes), so a
  // class with many members reserves more room and nodes never overlap.
  const PAD = 40;         // inner padding inside a package
  const TAB_H = 24;       // package header tab height
  const GAP_X = 28;       // horizontal gap between sibling nodes
  const GAP_Y = 28;       // vertical gap between rows
  const PKG_GAP = 32;     // vertical gap between stacked sub-packages
  const MAX_ROW_W = 1100; // wrap a row once it grows past this width
  const MIN_PKG_W = 240;
  const MIN_PKG_H = 160;

  // Collect elements
  const parentElements: Array<{ id: string }> = [
    ...Object.values(currentModel.classes).filter((c) => c.packageName === parentPath),
    ...Object.values(currentModel.interfaces).filter((i) => i.packageName === parentPath),
    ...Object.values(currentModel.enums).filter((e) => e.packageName === parentPath),
  ];

  const allPkgPaths = new Set([
    ...Object.values(currentModel.packages).map((p) => p.name),
    ...(currentModel.packageNames ?? []),
  ]);
  const directSubPkgPaths = [...allPkgPaths]
    .filter((n) => {
      if (!n.startsWith(parentPath + '.')) return false;
      return !n.slice(parentPath.length + 1).includes('.');
    })
    .sort();

  const subPkgElements = new Map<string, Array<{ id: string }>>();
  for (const subPkgPath of directSubPkgPaths) {
    subPkgElements.set(subPkgPath, [
      ...Object.values(currentModel.classes).filter((c) => c.packageName === subPkgPath),
      ...Object.values(currentModel.interfaces).filter((i) => i.packageName === subPkgPath),
      ...Object.values(currentModel.enums).filter((e) => e.packageName === subPkgPath),
    ]);
  }

  // Resolve a model element's real rendered size (name + every member).
  const sizeOf = (id: string): { width: number; height: number } => {
    const cls = currentModel.classes[id];
    if (cls) return measureElementSize(currentModel, cls, cls.isAbstract ? 'ABSTRACT_CLASS' : 'CLASS');
    const iface = currentModel.interfaces[id];
    if (iface) return measureElementSize(currentModel, iface, 'INTERFACE');
    const enm = currentModel.enums[id];
    if (enm) return measureElementSize(currentModel, enm, 'ENUM');
    return { width: 256, height: 120 };
  };

  // Shelf-packing: lay elements left→right, wrapping to a new row once the
  // current row exceeds MAX_ROW_W. Each row is as tall as its tallest node,
  // so variable-height nodes never collide.
  const packElements = (
    els: Array<{ id: string }>,
    originX: number,
    originY: number,
  ): { offsets: Map<string, { x: number; y: number }>; right: number; bottom: number } => {
    const offsets = new Map<string, { x: number; y: number }>();
    let x = originX;
    let y = originY;
    let rowH = 0;
    let right = originX;
    for (const el of els) {
      const { width: w, height: h } = sizeOf(el.id);
      if (x > originX && x + w > originX + MAX_ROW_W) {
        x = originX;
        y += rowH + GAP_Y;
        rowH = 0;
      }
      offsets.set(el.id, { x, y });
      right = Math.max(right, x + w);
      x += w + GAP_X;
      rowH = Math.max(rowH, h);
    }
    return { offsets, right, bottom: y + rowH };
  };

  // Compute layout — the dragged package's own elements first…
  const parentPack = packElements(parentElements, PAD, TAB_H + PAD);
  const parentElOffsets = parentPack.offsets;
  let contentRight = parentPack.right;
  let cursorY = parentElements.length > 0 ? parentPack.bottom + PKG_GAP : TAB_H + PAD;

  // …then each sub-package, sized to its own packed contents, stacked below.
  const subPkgOffsets = new Map<string, { x: number; y: number }>();
  const subPkgElOffsets = new Map<string, Map<string, { x: number; y: number }>>();
  const subPkgDims = new Map<string, { w: number; h: number }>();
  for (const subPkgPath of directSubPkgPaths) {
    const subEls = subPkgElements.get(subPkgPath) ?? [];
    const inner = packElements(subEls, PAD, TAB_H + PAD);
    const subW = Math.max(MIN_PKG_W, inner.right + PAD);
    const subH = Math.max(MIN_PKG_H, inner.bottom + PAD);
    subPkgElOffsets.set(subPkgPath, inner.offsets);
    subPkgDims.set(subPkgPath, { w: subW, h: subH });
    subPkgOffsets.set(subPkgPath, { x: PAD, y: cursorY });
    cursorY += subH + PKG_GAP;
    contentRight = Math.max(contentRight, PAD + subW);
  }

  const lastBottom = directSubPkgPaths.length > 0 ? cursorY - PKG_GAP : parentPack.bottom;
  const parentW = Math.max(MIN_PKG_W, contentRight + PAD);
  const parentH = Math.max(MIN_PKG_H, lastBottom + PAD);

  // Find or create package element IDs — exact name match only to avoid
  // incorrectly reusing an unrelated package with the same short name.
  const findPkg = (name: string) =>
    Object.values(currentModel.packages).find((p) => p.name === name);

  const parentPkgExisting = findPkg(parentPath);
  const parentPkgElementId = parentPkgExisting?.id ?? crypto.randomUUID();
  const parentPkgIsNew = !parentPkgExisting;
  const parentPkgViewNodeId = crypto.randomUUID();

  const subPkgInfo = new Map<string, { elementId: string; viewNodeId: string; isNew: boolean }>();
  for (const subPkgPath of directSubPkgPaths) {
    const existing = findPkg(subPkgPath);
    subPkgInfo.set(subPkgPath, {
      elementId: existing?.id ?? crypto.randomUUID(),
      viewNodeId: crypto.randomUUID(),
      isNew: !existing,
    });
  }

  const parentElViewNodeIds = new Map<string, string>();
  for (const el of parentElements) parentElViewNodeIds.set(el.id, crypto.randomUUID());

  const subPkgElViewNodeIds = new Map<string, Map<string, string>>();
  for (const subPkgPath of directSubPkgPaths) {
    const m = new Map<string, string>();
    for (const el of subPkgElements.get(subPkgPath) ?? []) m.set(el.id, crypto.randomUUID());
    subPkgElViewNodeIds.set(subPkgPath, m);
  }

  // Relations between placed elements
  const allPlacedIds = new Set([
    ...parentElements.map((el) => el.id),
    ...[...subPkgElements.values()].flatMap((els) => els.map((el) => el.id)),
  ]);
  const relevantRelations = Object.values(currentModel.relations ?? {}).filter(
    (rel) => allPlacedIds.has(rel.sourceId) && allPlacedIds.has(rel.targetId),
  );

  const domainModelId = freshProject.domainModelId ?? crypto.randomUUID();

  // Build flat view nodes array with absolute canvas coordinates
  const buildViewNodes = () => {
    const nodes: Array<Record<string, unknown>> = [];
    nodes.push({ id: parentPkgViewNodeId, elementId: parentPkgElementId, x: position.x, y: position.y, width: parentW, height: parentH, collapsed: false, parentPackageId: null });
    for (const el of parentElements) {
      const off = parentElOffsets.get(el.id);
      if (!off) continue;
      // Store position relative to parent package
      nodes.push({ id: parentElViewNodeIds.get(el.id)!, elementId: el.id, x: off.x, y: off.y, parentPackageId: parentPkgViewNodeId });
    }
    for (const subPkgPath of directSubPkgPaths) {
      const info = subPkgInfo.get(subPkgPath)!;
      const off = subPkgOffsets.get(subPkgPath)!;
      const dims = subPkgDims.get(subPkgPath)!;
      // Store position relative to parent package
      nodes.push({ id: info.viewNodeId, elementId: info.elementId, x: off.x, y: off.y, width: dims.w, height: dims.h, collapsed: false, parentPackageId: parentPkgViewNodeId });
      const elVNIds = subPkgElViewNodeIds.get(subPkgPath)!;
      const elOffs = subPkgElOffsets.get(subPkgPath)!;
      for (const el of subPkgElements.get(subPkgPath) ?? []) {
        const elOff = elOffs.get(el.id);
        if (!elOff) continue;
        // Store position relative to sub-package
        nodes.push({ id: elVNIds.get(el.id)!, elementId: el.id, x: elOff.x, y: elOff.y, parentPackageId: info.viewNodeId });
      }
    }
    return nodes;
  };

  // Edges drawn onto the canvas now default to free-form straight; legacy
  // edges (no routingMode) keep orthogonal so existing diagrams are unchanged.
  const viewEdges = relevantRelations.map((rel) => ({ id: crypto.randomUUID(), relationId: rel.id, waypoints: [], routingMode: 'straight' as const }));

  if (isStandaloneFile) {
    undoTransaction({
      label: `Place Hierarchy: ${parentPath}`,
      scope: activeTabId,
      mutations: [{
        store: 'vfs',
        mutate: (draft: any) => {
          const file = draft.project?.nodes[activeTabId];
          if (!file || file.type !== 'FILE') return;
          if (!file.localModel) {
            const now = Date.now();
            file.localModel = {
              id: crypto.randomUUID(), name: `${file.name} (standalone)`, version: '1.0.0',
              packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
              attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
              objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
              packageNames: [],
              createdAt: now, updatedAt: now,
            };
          }
          // Ensure packageNames array exists
          if (!file.localModel.packageNames) file.localModel.packageNames = [];
          
          if (parentPkgIsNew) {
            file.localModel.packages[parentPkgElementId] = {
              id: parentPkgElementId, name: parentPath, kind: 'PACKAGE',
              packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
            };
            // Remove from packageNames to avoid duplication in sidebar
            file.localModel.packageNames = file.localModel.packageNames.filter(
              (name: string) => name !== parentPath
            );
          }
          for (const subPkgPath of directSubPkgPaths) {
            const info = subPkgInfo.get(subPkgPath)!;
            if (info.isNew) {
              file.localModel.packages[info.elementId] = {
                id: info.elementId, name: subPkgPath, kind: 'PACKAGE',
                packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
              };
              // Remove from packageNames to avoid duplication in sidebar
              file.localModel.packageNames = file.localModel.packageNames.filter(
                (name: string) => name !== subPkgPath
              );
            }
          }
          file.localModel.updatedAt = Date.now();
          if (!isDiagramView(file.content)) return;
          const existingEls = new Set(file.content.nodes.map((vn: any) => vn.elementId));
          for (const vn of buildViewNodes()) {
            if (existingEls.has(vn.elementId)) continue;
            file.content.nodes.push(vn);
          }
          file.content.edges.push(...viewEdges);
        },
      }],
    });
  } else {
    undoTransaction({
      label: `Place Hierarchy: ${parentPath}`,
      scope: 'global',
      mutations: [
        {
          store: 'model',
          mutate: (draft: any) => {
            if (!draft.model) {
              const now = Date.now();
              draft.model = {
                id: domainModelId, name: 'Domain Model', version: '1.0.0',
                packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
                attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
                objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
                packageNames: [], createdAt: now, updatedAt: now,
              };
            }
            // Ensure packageNames array exists
            if (!draft.model.packageNames) draft.model.packageNames = [];
            
            if (parentPkgIsNew) {
              draft.model.packages[parentPkgElementId] = {
                id: parentPkgElementId, name: parentPath, kind: 'PACKAGE',
                packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
              };
              // Remove from packageNames to avoid duplication in sidebar
              draft.model.packageNames = draft.model.packageNames.filter(
                (name: string) => name !== parentPath
              );
            }
            for (const subPkgPath of directSubPkgPaths) {
              const info = subPkgInfo.get(subPkgPath)!;
              if (info.isNew) {
                draft.model.packages[info.elementId] = {
                  id: info.elementId, name: subPkgPath, kind: 'PACKAGE',
                  packageIds: [], classIds: [], interfaceIds: [], enumIds: [], dataTypeIds: [],
                };
                // Remove from packageNames to avoid duplication in sidebar
                draft.model.packageNames = draft.model.packageNames.filter(
                  (name: string) => name !== subPkgPath
                );
              }
            }
            draft.model.updatedAt = Date.now();
          },
        },
        {
          store: 'vfs',
          mutate: (draft: any) => {
            const node = draft.project?.nodes[activeTabId];
            if (!node || node.type !== 'FILE' || !isDiagramView(node.content)) return;
            const existingEls = new Set(node.content.nodes.map((vn: any) => vn.elementId));
            for (const vn of buildViewNodes()) {
              if (existingEls.has(vn.elementId)) continue;
              node.content.nodes.push(vn);
            }
            node.content.edges.push(...viewEdges);
          },
        },
      ],
    });
  }
}
