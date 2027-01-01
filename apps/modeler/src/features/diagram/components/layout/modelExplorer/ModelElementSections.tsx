/** Actors, use cases, entities and states in the Model Explorer: a folder per kind, and in it one per diagram. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2 } from "lucide-react";
import { useUiStore } from "../../../../../store/uiStore";
import { useVFSStore } from "../../../../../store/project-vfs.store";
import type { SemanticModel } from "../../../../../core/domain/vfs/vfs.types";
import { deleteStandaloneElement } from "../../../actions/deleteStandaloneElement";
import { ElementRow, PackageFolder } from "./ExplorerRows";
import { EXPLORER_KINDS, listElements, type ExplorerKind } from "./elementKinds";
import { groupByDiagram } from "./diagramFolders";

interface MenuState {
  kind: ExplorerKind;
  id: string;
  name: string;
  x: number;
  y: number;
}

interface Props {
  model: SemanticModel | null;
  /** Set when the model is the one a standalone file carries. */
  standaloneFileId?: string;
}

export default function ModelElementSections({ model, standaloneFileId }: Props) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const project = useVFSStore((s) => s.project);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  if (!model) return null;

  const remove = (target: MenuState) => {
    // In a project the dialog says what else goes; a standalone file only has itself.
    if (standaloneFileId) deleteStandaloneElement(standaloneFileId, target.id);
    else useUiStore.getState().openGlobalDelete(target.id);
    setMenu(null);
  };

  return (
    <>
      {EXPLORER_KINDS.map((kind) => {
        const elements = listElements(kind, model);
        if (elements.length === 0) return null;
        const row = (element: { id: string; name: string }) => (
          <ElementRow
            key={element.id}
            id={element.id}
            name={element.name}
            badge={kind.badge}
            badgeClass={kind.badgeClass}
            onOpen={kind.edit}
            onShowContextMenu={(id, x, y) => {
              if (kind.edit || kind.deletable) setMenu({ kind, id, name: element.name, x, y });
            }}
          />
        );
        // A standalone file is a single diagram: nothing to tell apart.
        const folders = project && !standaloneFileId
          ? groupByDiagram(elements, project, model, t("sidebar.noDiagram"))
          : null;
        return (
          <PackageFolder key={kind.id} name={t(kind.titleKey)} count={elements.length}>
            {folders
              ? folders.map((folder) => (
                  <PackageFolder
                    key={folder.fileId ?? "undrawn"}
                    name={folder.name}
                    count={folder.elements.length}
                    isDefault={!folder.fileId}
                  >
                    {folder.elements.map(row)}
                  </PackageFolder>
                ))
              : elements.map(row)}
          </PackageFolder>
        );
      })}

      {menu && (
        <div
          role="menu"
          className="fixed z-[9000] bg-[#1a2235] border border-[#2d3f5c] rounded-lg shadow-2xl py-1 min-w-[180px]"
          style={{ top: Math.min(menu.y, window.innerHeight - 100), left: Math.min(menu.x, window.innerWidth - 190) }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {menu.kind.edit && (
            <button
              role="menuitem"
              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5 transition-colors"
              onClick={() => { menu.kind.edit!(menu.id); setMenu(null); }}
            >
              <Pencil className="w-3.5 h-3.5 text-slate-400" />
              {t("sidebar.edit")}
            </button>
          )}
          {menu.kind.deletable && (
            <button
              role="menuitem"
              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-red-400 hover:bg-red-950/40 transition-colors"
              onClick={() => remove(menu)}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t(standaloneFileId ? "sidebar.deleteFromDiagram" : "sidebar.deleteFromProject")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
