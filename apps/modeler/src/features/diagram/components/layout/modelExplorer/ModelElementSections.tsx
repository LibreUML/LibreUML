/** Actors, use cases, entities and states in the Model Explorer, one folder per kind. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2 } from "lucide-react";
import { useUiStore } from "../../../../../store/uiStore";
import type { SemanticModel } from "../../../../../core/domain/vfs/vfs.types";
import { deleteStandaloneElement } from "../../../actions/deleteStandaloneElement";
import { ElementRow, PackageFolder } from "./ExplorerRows";
import { EXPLORER_KINDS, listElements, type ExplorerKind } from "./elementKinds";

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
        return (
          <PackageFolder key={kind.id} name={t(kind.titleKey)} count={elements.length}>
            {elements.map((element) => (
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
            ))}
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
