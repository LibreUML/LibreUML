import i18n from 'i18next';
import { useState, useMemo, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ChevronRight, ChevronDown, Folder, FolderOpen, Package, FolderPlus } from "lucide-react";
import { useSettingsStore } from "../../../../store/settingsStore";
import { useUiStore } from "../../../../store/uiStore";
import { useModelStore } from "../../../../store/model.store";
import { useToastStore } from "../../../../store/toast.store";
import { useVFSStore } from "../../../../store/project-vfs.store";
import { useWorkspaceStore } from "../../../../store/workspace.store";
import { standaloneModelOps } from "../../../../store/standaloneModelOps";
import { buildPackageTree } from "./packageExplorer/buildPackageTree";
import { PackageItem } from "./packageExplorer/PackageItem";
import { ClassItem } from "./packageExplorer/ClassItem";
import { InlinePackageInput } from "./packageExplorer/InlinePackageInput";
import { DeletePackageModal } from "./packageExplorer/DeletePackageModal";
import { isDiagramView } from "../../hooks/useVFSCanvasController";
import { SIDEBAR_DND_TYPE } from "../../../../canvas/hooks/useKonvaDnD";
import type { UmlClassNode } from "../../types/diagram.types";
import type { DeletePackageState, TreeNode } from "./packageExplorer/types";
import type { SemanticModel, VFSFile, ViewNode } from "../../../../core/domain/vfs/vfs.types";
import { irToUmlNodes } from './packageExplorer/explorerModel';
import { deletePackage as deletePackageFromModel } from '../../services/deletePackage';
import { deleteElement as deleteElementEverywhere } from '../../actions/deleteElement';
import { moveIntoPackage } from '../../services/explorerPackages';
import { placePackage } from '../../services/packagePlacement';
import { cleanPath, joinPath, membersWithin, packageAt, packagePaths, parentPath } from '../../../../core/domain/vfs/packages';

const EMPTY_VIEW_NODES: ViewNode[] = [];


interface LocalContextMenu {
  x: number;
  y: number;
  type: "package" | "class";
  id: string;
  name: string;
  packagePath?: string;
}

interface PkgPickerState {
  elementId: string;
  x: number;
  y: number;
}

export default function PackageExplorer() {
  const model = useModelStore((s) => s.model);

  const { openSSoTClassEditor, openSingleGenerator } = useUiStore();
  const showToast = useToastStore((s) => s.show);
  const theme = useSettingsStore((s) => s.theme);
  const { t } = useTranslation();

  // ── Standalone context ─────────────────────────────────────────────────

  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const isStandalone = useVFSStore((s): boolean => {
    if (!activeTabId || !s.project) return false;
    const node = s.project.nodes[activeTabId];
    if (!node || node.type !== 'FILE') return false;
    return (node as VFSFile).standalone === true;
  });
  const localModel = useVFSStore((s): SemanticModel | null => {
    if (!activeTabId || !s.project) return null;
    const node = s.project.nodes[activeTabId];
    if (!node || node.type !== 'FILE') return null;
    return (node as VFSFile).localModel ?? null;
  });

  const activeModel = isStandalone ? localModel : model;

  const viewNodes = useVFSStore((s): ViewNode[] => {
    if (!activeTabId || !s.project) return EMPTY_VIEW_NODES;
    const node = s.project.nodes[activeTabId];
    if (!node || node.type !== 'FILE') return EMPTY_VIEW_NODES;
    const content = (node as VFSFile).content;
    if (!isDiagramView(content)) return EMPTY_VIEW_NODES;
    return content.nodes;
  });

  // ── Derived data ───────────────────────────────────────────────────────

  const transformedNodes: UmlClassNode[] = useMemo(() => {
    if (!activeModel) return [];
    return irToUmlNodes(activeModel);
  }, [activeModel]);

  const allPackages = useMemo(() => packagePaths(activeModel).map((name) => ({ name })), [activeModel]);

  const packageTree = useMemo(() => buildPackageTree(allPackages, transformedNodes), [allPackages, transformedNodes]);
  const packageTreeForItem = useMemo(() => ({ ...packageTree, classes: [] }), [packageTree]);

  const totalElements = transformedNodes.length;
  const unassignedCount = packageTree.classes.length;
  const displayedPackageCount = allPackages.length + (unassignedCount > 0 ? 1 : 0);
  const hasPackages = allPackages.length > 0;

  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(new Set());
  const [isAddingGlobal, setIsAddingGlobal] = useState(false);
  const [newPackageName, setNewPackageName] = useState("");
  const [contextMenu, setContextMenu] = useState<LocalContextMenu | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [addingChildToPath, setAddingChildToPath] = useState<string | null>(null);
  const [deletePackageState, setDeletePackageState] = useState<DeletePackageState | null>(null);
  const [pkgPicker, setPkgPicker] = useState<PkgPickerState | null>(null);

  useEffect(() => {
    const handleClickOutside = () => {
      setContextMenu(null);
      setPkgPicker(null);
    };
    if (contextMenu || pkgPicker) {
      document.addEventListener("click", handleClickOutside);
      return () => document.removeEventListener("click", handleClickOutside);
    }
  }, [contextMenu, pkgPicker]);

  /** The operations of whichever model the active file uses. */
  const operations = useCallback(
    () => (isStandalone && activeTabId ? standaloneModelOps(activeTabId) : useModelStore.getState()),
    [isStandalone, activeTabId],
  );

  const addPackage = useCallback((path: string) => {
    const name = cleanPath(path);
    if (!name) return;
    const added = operations().addPackage(name);
    showToast(i18n.t(added ? 'toast.packageCreated' : 'toast.packageExists', { name }));
  }, [operations, showToast]);

  const updatePackageName = useCallback((packagePath: string, newName: string) => {
    const own = packageAt(activeModel, packagePath);
    const path = joinPath(parentPath(packagePath), cleanPath(newName));
    if (!own || !cleanPath(newName) || path === packagePath) return;
    const renamed = operations().movePackage(own.id, path);
    showToast(i18n.t(renamed ? 'toast.packageRenamed' : 'toast.packageExists', { name: path }));
  }, [activeModel, operations, showToast]);

  const deletePackage = useCallback((path: string, deleteClasses: boolean) => {
    const own = packageAt(activeModel, path);
    if (!own) return;
    const deleted = deletePackageFromModel({ fileId: activeTabId ?? undefined, packageId: own.id, deleteClasses });
    if (deleted) showToast(i18n.t('toast.packageDeleted', { name: path }));
  }, [activeModel, activeTabId, showToast]);

  const deleteElement = useCallback((elementId: string) => {
    deleteElementEverywhere(elementId, isStandalone && activeTabId ? activeTabId : undefined);
  }, [isStandalone, activeTabId]);

  const renameElement = useCallback((elementId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || !activeModel) return;
    const ops = operations();
    if (activeModel.classes[elementId]) ops.updateClass(elementId, { name: trimmed });
    else if (activeModel.interfaces[elementId]) ops.updateInterface(elementId, { name: trimmed });
    else if (activeModel.enums[elementId]) ops.updateEnum(elementId, { name: trimmed });
    showToast(i18n.t('toast.renamed', { name: trimmed }));
  }, [activeModel, operations, showToast]);

  const handleToggle = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleClassToggle = (classId: string) => {
    setExpandedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  };

  const handleClassClick = (nodeId: string) => {
    openSSoTClassEditor(nodeId);
  };

  const handleEditClass = (nodeId: string) => {
    openSSoTClassEditor(nodeId);
  };

  const handleAddPackageClick = () => {
    setIsAddingGlobal(true);
    setNewPackageName("");
  };

  const handleCommitGlobalPackage = () => {
    if (newPackageName.trim()) {
      addPackage(newPackageName.trim());
      setIsAddingGlobal(false);
      setNewPackageName("");
    }
  };

  const handleCancelGlobalPackage = () => {
    setIsAddingGlobal(false);
    setNewPackageName("");
  };

  const handleAddChildPackage = (parentPath: string, childName: string) => {
    const fullPath = `${parentPath}.${childName}`;
    addPackage(fullPath);
    setAddingChildToPath(null);
    setExpandedPaths((prev) => new Set(prev).add(parentPath));
  };

  const handleCancelAddChild = () => setAddingChildToPath(null);

  const handlePackageContextMenu = (e: React.MouseEvent, packagePath: string, packageName: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, type: "package", id: packagePath, name: packageName, packagePath });
  };

  const handleClassContextMenu = (e: React.MouseEvent, classId: string, className: string) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY, type: "class", id: classId, name: className });
  };

  const handleRenameClick = () => {
    if (!contextMenu) return;
    setRenamingId(contextMenu.type === "package" ? contextMenu.packagePath! : contextMenu.id);
    setContextMenu(null);
  };

  const handleAddChildClick = () => {
    if (!contextMenu || contextMenu.type !== "package") return;
    setAddingChildToPath(contextMenu.packagePath!);
    setExpandedPaths((prev) => new Set(prev).add(contextMenu.packagePath!));
    setContextMenu(null);
  };

  const handleDeleteClick = () => {
    if (!contextMenu) return;
    if (contextMenu.type === "package") {
      const classesInPackage = activeModel ? membersWithin(activeModel, contextMenu.packagePath!) : [];
      setDeletePackageState({
        id: contextMenu.packagePath!,
        name: contextMenu.name,
        packagePath: contextMenu.packagePath!,
        hasClasses: classesInPackage.length > 0,
        classCount: classesInPackage.length,
      });
    } else {
      deleteElement(contextMenu.id);
    }
    setContextMenu(null);
  };

  const handleConfirmDeletePackage = (deleteClasses: boolean) => {
    if (!deletePackageState) return;
    deletePackage(deletePackageState.packagePath, deleteClasses);
    setDeletePackageState(null);
  };

  const handleCancelDeletePackage = () => setDeletePackageState(null);

  const handleRenamePackage = (packagePath: string, newName: string) => {
    updatePackageName(packagePath, newName);
    setRenamingId(null);
  };

  const handleRenameClass = (classId: string, newName: string) => {
    renameElement(classId, newName);
    setRenamingId(null);
  };

  const handleCancelRename = () => setRenamingId(null);

  const handleMoveToPackage = useCallback((elementId: string, target: string | undefined) => {
    if (activeTabId) moveIntoPackage({ fileId: activeTabId, elementId, path: target });
    else operations().setElementPackage(elementId, target);
    showToast(target ? i18n.t('toast.moved', { name: target }) : i18n.t('toast.removedFromPackage'));
    setPkgPicker(null);
  }, [activeTabId, operations, showToast]);

  const getViewNodeId = useCallback(
    (elementId: string): string | undefined => viewNodes.find((vn) => vn.elementId === elementId)?.id,
    [viewNodes],
  );

  const handleClassDragStart = useCallback((e: React.DragEvent, elementId: string, viewNodeId: string | undefined) => {
    e.dataTransfer.setData(SIDEBAR_DND_TYPE, JSON.stringify({ elementId, viewNodeId }));
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDropOnPackage = useCallback((e: React.DragEvent, targetPkgPath: string) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData(SIDEBAR_DND_TYPE);
    if (!raw) return;
    try {
      const { elementId } = JSON.parse(raw) as { elementId: string };
      handleMoveToPackage(elementId, targetPkgPath);
    } catch { /* Not something this explorer started. */ }
  }, [handleMoveToPackage]);

  const handleAddToCanvas = useCallback((path: string) => {
    if (!activeTabId) return;
    const added = placePackage({ fileId: activeTabId, path });
    showToast(i18n.t(added ? 'toast.addedToCanvas' : 'toast.alreadyOnCanvas', { name: path }));
    setContextMenu(null);
  }, [activeTabId, showToast]);

  return (
    <div className="flex flex-col h-full bg-surface-primary border-r border-surface-border">
      <div className="px-4 py-3 border-b border-surface-border">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-uml-class-border" />
            <h3 className="text-sm font-bold text-text-primary uppercase tracking-wide">
              {t('ui.packages')}
            </h3>
          </div>
          <button
            onClick={handleAddPackageClick}
            className="p-1.5 hover:bg-surface-hover rounded transition-colors text-text-secondary hover:text-uml-class-border"
            title={t('ui.newPackage')}
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span>{displayedPackageCount} {t('ui.package')}{displayedPackageCount !== 1 ? "s" : ""}</span>
          <span>•</span>
          <span>{totalElements} {t('ui.element')}{totalElements !== 1 ? "s" : ""}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-2">
        {isAddingGlobal && (
          <InlinePackageInput
            value={newPackageName}
            onChange={setNewPackageName}
            onCommit={handleCommitGlobalPackage}
            onCancel={handleCancelGlobalPackage}
            placeholder="com.example.models"
            level={0}
          />
        )}

        {!activeModel || (totalElements === 0 && !hasPackages && !isAddingGlobal) ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <Package className="w-12 h-12 text-text-muted/30 mb-3" />
            <p className="text-sm text-text-muted">{t('packageExplorer.noPackages')}</p>
            <p className="text-xs text-text-muted/70 mt-1">
              {t('packageExplorer.addClasses')}
            </p>
          </div>
        ) : (
          <>
            {unassignedCount > 0 && (
              <div className="mb-4">
                <div
                  className="flex items-center gap-1.5 px-2 py-1.5 hover:bg-surface-hover rounded cursor-pointer group transition-colors"
                  onClick={() => handleToggle("__unassigned__")}
                >
                  <button className="w-4 h-4 flex items-center justify-center text-text-muted hover:text-text-primary">
                    {expandedPaths.has("__unassigned__") ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {expandedPaths.has("__unassigned__") ? (
                    <FolderOpen className="w-4 h-4 text-gray-500" />
                  ) : (
                    <Folder className="w-4 h-4 text-gray-600" />
                  )}
                  <span className="text-sm text-text-secondary group-hover:text-text-primary flex-1">
                    {t('ui.default')}
                  </span>
                  <span className="text-[10px] text-text-muted bg-surface-secondary px-1.5 py-0.5 rounded">
                    {unassignedCount}
                  </span>
                </div>

                {expandedPaths.has("__unassigned__") &&
                  packageTree.classes.map((classNode) => (
                    <ClassItem
                      key={classNode.id}
                      classNode={classNode}
                      level={1}
                      isExpanded={expandedClasses.has(classNode.id)}
                      isRenaming={renamingId === classNode.id}
                      onToggle={handleClassToggle}
                      onClassClick={handleClassClick}
                      onEditClass={handleEditClass}
                      onContextMenu={handleClassContextMenu}
                      onRename={handleRenameClass}
                      onCancelRename={handleCancelRename}
                      viewNodeId={getViewNodeId(classNode.id)}
                      onDragStart={handleClassDragStart}
                    />
                  ))}
              </div>
            )}

            <PackageItem
              node={packageTreeForItem}
              level={0}
              expandedPaths={expandedPaths}
              expandedClasses={expandedClasses}
              renamingId={renamingId}
              addingChildToPath={addingChildToPath}
              onToggle={handleToggle}
              onClassToggle={handleClassToggle}
              onClassClick={handleClassClick}
              onEditClass={handleEditClass}
              onPackageContextMenu={handlePackageContextMenu}
              onClassContextMenu={handleClassContextMenu}
              onRenameClass={handleRenameClass}
              onCancelRename={handleCancelRename}
              onRenamePackage={handleRenamePackage}
              onAddChildPackage={handleAddChildPackage}
              onCancelAddChild={handleCancelAddChild}
              getViewNodeId={getViewNodeId}
              onClassDragStart={handleClassDragStart}
              onDropOnPackage={handleDropOnPackage}
            />
          </>
        )}
      </div>

      <div className="px-4 py-3 border-t border-surface-border">
        <button
          className="w-full text-xs text-text-secondary hover:text-text-primary hover:bg-surface-hover py-2 rounded transition-colors"
          onClick={() => {
            const allPaths = new Set<string>();
            const collectPaths = (node: TreeNode) => {
              if (node.fullPath) allPaths.add(node.fullPath);
              node.children.forEach((child) => collectPaths(child));
            };
            collectPaths(packageTree);
            allPaths.add("__unassigned__");
            setExpandedPaths(allPaths);
          }}
        >
          {t('ui.expandAll')}
        </button>
        <button
          className="w-full text-xs text-text-secondary hover:text-text-primary hover:bg-surface-hover py-2 rounded transition-colors"
          onClick={() => setExpandedPaths(new Set())}
        >
          {t('ui.collapseAll')}
        </button>
      </div>

      {/* ── Custom context menu ──────────────────────────────────────────── */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-surface-primary border border-surface-border rounded shadow-lg py-1 min-w-[160px]"
          style={{ top: Math.min(contextMenu.y, window.innerHeight - 200), left: Math.min(contextMenu.x, window.innerWidth - 180) }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.type === "package" ? (
            <>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={handleAddChildClick}
              >
                {t('ui.newSubPackage')}
              </button>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={handleRenameClick}
              >
                {t('ui.rename')}
              </button>
              {activeTabId && (
                <button
                  className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                  onClick={() => handleAddToCanvas(contextMenu.packagePath!)}
                >
                  {t('ui.addToCanvas')}
                </button>
              )}
              <hr className="border-surface-border my-1" />
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-red-400 hover:bg-surface-hover"
                onClick={handleDeleteClick}
              >
                {t('ui.delete')}
              </button>
            </>
          ) : (
            <>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={() => { openSSoTClassEditor(contextMenu.id); setContextMenu(null); }}
              >
                {t('ui.edit')}
              </button>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={() => { openSingleGenerator(contextMenu.id); setContextMenu(null); }}
              >
                {t('ui.generateCode')}
              </button>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={() => {
                  setPkgPicker({ elementId: contextMenu.id, x: contextMenu.x, y: contextMenu.y });
                  setContextMenu(null);
                }}
              >
                {t('ui.moveToPackage')}
              </button>
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
                onClick={handleRenameClick}
              >
                {t('ui.rename')}
              </button>
              <hr className="border-surface-border my-1" />
              <button
                className="w-full text-left px-3 py-1.5 text-sm text-red-400 hover:bg-surface-hover"
                onClick={handleDeleteClick}
              >
                {t('ui.delete')}
              </button>
            </>
          )}
        </div>
      )}
      {pkgPicker && (
        <div
          className="fixed z-50 bg-surface-primary border border-surface-border rounded shadow-lg py-1 min-w-[180px]"
          style={{ top: Math.min(pkgPicker.y, window.innerHeight - 220), left: Math.min(pkgPicker.x, window.innerWidth - 200) }}
          onClick={(e) => e.stopPropagation()}
        >
          <p className="px-3 py-1 text-xs text-text-muted font-semibold uppercase tracking-wide border-b border-surface-border mb-1">
            {t('ui.moveToPackage2')}
          </p>
          <button
            className="w-full text-left px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-hover italic"
            onClick={() => handleMoveToPackage(pkgPicker.elementId, undefined)}
          >
            {t('ui.default')}
          </button>
          {packagePaths(activeModel).map((pkgName) => (
            <button
              key={pkgName}
              className="w-full text-left px-3 py-1.5 text-sm text-text-primary hover:bg-surface-hover"
              onClick={() => handleMoveToPackage(pkgPicker.elementId, pkgName)}
            >
              {pkgName}
            </button>
          ))}
        </div>
      )}

      <DeletePackageModal
        isOpen={deletePackageState !== null}
        packageName={deletePackageState?.name || ""}
        hasClasses={deletePackageState?.hasClasses || false}
        classCount={deletePackageState?.classCount || 0}
        onConfirm={handleConfirmDeletePackage}
        onCancel={handleCancelDeletePackage}
        isDark={theme === "dark"}
        t={t}
      />
    </div>
  );
}
