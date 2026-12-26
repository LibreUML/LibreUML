/** The rows of the Model Explorer: a folder and a model element that can be dragged out. */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Folder, FolderOpen, Plus } from "lucide-react";
import { DRAG_TYPE_EXISTING } from "../../../../../canvas/hooks/useKonvaDnD";
import type { IRAttribute, IROperation } from "../../../../../core/domain/vfs/vfs.types";

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center w-4 h-4 text-[9px] font-bold rounded shrink-0 ${className}`}
    >
      {label}
    </span>
  );
}

// ─── MemberRow ────────────────────────────────────────────────────────────────

function MemberRow({
  label,
  badgeClass,
  text,
}: {
  label: string;
  badgeClass: string;
  text: string;
}) {
  return (
    <div className="flex items-center gap-1.5 py-0.5 pl-10 pr-2">
      <Badge label={label} className={badgeClass} />
      <span className="text-[11px] text-text-muted truncate font-mono">{text}</span>
    </div>
  );
}

// ─── ElementRow ───────────────────────────────────────────────────────────────

interface ElementRowProps {
  id: string;
  name: string;
  badge: string;
  badgeClass: string;
  attributes?: IRAttribute[];
  operations?: IROperation[];
  onShowContextMenu: (id: string, x: number, y: number) => void;
  /** Double click on a row without members to unfold. */
  onOpen?: (id: string) => void;
}

export function ElementRow({
  id,
  name,
  badge,
  badgeClass,
  attributes = [],
  operations = [],
  onShowContextMenu,
  onOpen,
}: ElementRowProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const hasMembers = attributes.length > 0 || operations.length > 0;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE_EXISTING, id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onShowContextMenu(id, e.clientX, e.clientY);
  };

  return (
    <div>
      <div
        draggable
        onDragStart={handleDragStart}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (hasMembers) setExpanded((v) => !v);
          else onOpen?.(id);
        }}
        onContextMenu={handleContextMenu}
        className="flex items-center gap-1 px-2 py-0.5 hover:bg-surface-hover cursor-grab active:cursor-grabbing select-none"
        title={t(hasMembers ? "sidebar.rowHintMembers" : "sidebar.rowHint")}
      >
        <button
          draggable={false}
          onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
          className="shrink-0 p-0.5 rounded hover:bg-white/5"
          onClick={(e) => { e.stopPropagation(); if (hasMembers) setExpanded((v) => !v); }}
        >
          {hasMembers ? (
            expanded ? (
              <ChevronDown className="w-3 h-3 text-text-muted" />
            ) : (
              <ChevronRight className="w-3 h-3 text-text-muted" />
            )
          ) : (
            <span className="w-3 h-3 block" />
          )}
        </button>
        <Badge label={badge} className={badgeClass} />
        <span className="text-xs text-text-primary flex-1 truncate ml-1">{name}</span>
      </div>

      {expanded && hasMembers && (
        <div>
          {attributes.map((attr) => (
            <MemberRow
              key={attr.id}
              label="f"
              badgeClass="bg-slate-500/20 text-slate-400"
              text={`${attr.name}: ${attr.type}`}
            />
          ))}
          {operations.map((op) => (
            <MemberRow
              key={op.id}
              label="m"
              badgeClass="bg-teal-500/20 text-teal-400"
              text={`${op.name}(): ${op.returnType ?? "void"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── PackageFolder ────────────────────────────────────────────────────────────

interface PackageFolderProps {
  name: string;
  count: number;
  isDefault?: boolean;
  onCreate?: () => void;
  children: React.ReactNode;
}

export function PackageFolder({ name, count, isDefault = false, onCreate, children }: PackageFolderProps) {
  const [open, setOpen] = useState(true);
  const { t } = useTranslation();

  return (
    <div>
      <div className="flex items-center">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 px-2 py-1 hover:bg-surface-hover select-none flex-1 min-w-0"
        >
          {open ? (
            <FolderOpen className="w-3.5 h-3.5 text-blue-400/60 shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-blue-400/60 shrink-0" />
          )}
          <span
            className={`text-[11px] font-semibold flex-1 text-left truncate ${
              isDefault ? "text-text-muted/40 italic" : "text-text-muted"
            }`}
          >
            {name}
          </span>
          <span className="text-[10px] text-text-muted/40 font-mono tabular-nums mr-1">
            {count}
          </span>
        </button>

        {onCreate && (
          <button
            onClick={(e) => { e.stopPropagation(); onCreate(); }}
            className="px-1.5 py-1 hover:bg-surface-hover rounded transition-colors mr-1"
            title={t("sidebar.newPackage")}
          >
            <Plus className="w-3 h-3 text-text-muted hover:text-text-primary" />
          </button>
        )}
      </div>

      {open && (
        <div className="ml-3 pl-1 border-l border-surface-border/30">
          {children}
          {count === 0 && (
            <p className="text-[10px] text-text-muted/30 italic px-4 py-0.5">— {t("sidebar.none")} —</p>
          )}
        </div>
      )}
    </div>
  );
}
