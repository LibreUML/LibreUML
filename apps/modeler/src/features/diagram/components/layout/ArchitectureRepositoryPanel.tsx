import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight, Boxes, FileDown, ListOrdered, Settings2 } from "lucide-react";
import { useModelStore } from "../../../../store/model.store";
import { useVFSStore } from "../../../../store/project-vfs.store";
import { useUiStore } from "../../../../store/uiStore";
import { useWorkspaceStore } from "../../../../store/workspace.store";
import { DRAG_TYPE_ARCH } from "../../../../canvas/hooks/dragTypes";
import { archLevelsOpenedBy, elementsShownBy, isNestedArchView, openArchitectureLevel } from "../../hooks/controllers/architectureDiagram";
import { repositoryTree } from "../../../../core/architecture";
import type { DiagramRef, RepositoryNode } from "../../../../core/architecture";
import { downloadArchitectureReport } from "../../actions/downloadArchitectureReport";
import { openScenarioDiagram } from "../../hooks/controllers/architectureScenarios";
import type { DiagramView, VFSFile } from "../../../../core/domain/vfs/vfs.types";

const BADGE_CLASS: Record<string, string> = {
  PERSON: "bg-sky-500/20 text-sky-300",
  SYSTEM: "bg-blue-500/20 text-blue-400",
  CONTAINER: "bg-indigo-500/20 text-indigo-300",
  COMPONENT: "bg-cyan-500/20 text-cyan-300",
};

function Row({ node, depth }: { node: RepositoryNode; depth: number }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const { element, children, usedIn, relationCount } = node;
  const hasChildren = children.length > 0;
  const usage = usedIn.length === 0
    ? t("architecture.explorer.unused")
    : t("architecture.explorer.usedIn", { diagrams: usedIn.map((d) => d.name).join(", ") });

  // An environment is never drawn as a box: its diagram is made on demand.
  const own = archLevelsOpenedBy(element).find((level) => isNestedArchView({ archViewpoint: element.viewpoint, archLevel: level }));
  const goTo = usedIn[0]
    ? () => useWorkspaceStore.getState().openTab(usedIn[0].id)
    : own ? () => openArchitectureLevel(element.id, own) : null;
  const mark = `text-[10px] tabular-nums shrink-0 ${usedIn.length === 0 ? "text-amber-400/70" : "text-text-muted/60"}`;

  return (
    <>
      <div
        data-testid={`arch-repo-row-${element.id}`}
        className="group flex items-center gap-1.5 pr-2 py-1 hover:bg-surface-hover cursor-pointer select-none"
        style={{ paddingLeft: 8 + depth * 14 }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE_ARCH, element.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        title={`${element.name} — ${usage}`}
        onClick={() => useUiStore.getState().openArchElementProps(element.id)}
      >
        <button
          type="button"
          className="w-3 h-3 shrink-0 text-text-muted"
          aria-label={hasChildren ? (open ? t("architecture.explorer.collapse") : t("architecture.explorer.expand")) : undefined}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) setOpen((v) => !v);
          }}
        >
          {hasChildren ? (open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />) : null}
        </button>
        <span
          className={`inline-flex items-center justify-center min-w-4 h-4 px-0.5 text-[9px] font-bold rounded shrink-0 ${BADGE_CLASS[element.type] ?? "bg-surface-hover text-text-muted"}`}
        >
          {t(`architecture.typeShort.${element.type}`, { defaultValue: element.type.charAt(0) })}
        </span>
        <span className={`flex-1 truncate text-xs ${element.external ? "italic text-text-muted" : "text-text-primary"} ${element.lifecycle === "RETIRED" ? "line-through" : ""}`}>
          {element.name}
        </span>
        <span className="text-[10px] text-text-muted/60 tabular-nums shrink-0" title={t("architecture.explorer.relations", { count: relationCount })}>
          {relationCount > 0 ? `↔${relationCount}` : ""}
        </span>
        {goTo ? (
          <button
            type="button"
            className={`${mark} hover:text-text-primary`}
            title={usage}
            aria-label={t("architecture.explorer.openDiagram", { name: element.name })}
            onClick={(e) => {
              e.stopPropagation();
              goTo();
            }}
          >
            {usedIn.length === 0 ? "∅" : `▣${usedIn.length}`}
          </button>
        ) : (
          <span className={mark} title={usage}>∅</span>
        )}
      </div>
      {open && children.map((c) => <Row key={c.element.id} node={c} depth={depth + 1} />)}
    </>
  );
}

/**
 * The architecture repository as a tree, independent of any diagram: every
 * element once, with what it is related to and where it is drawn. Clicking
 * edits it; the mark at the end of the row goes to a diagram that draws it.
 */
export default function ArchitectureRepositoryPanel() {
  const { t } = useTranslation();
  const nodes = useVFSStore((s) => s.project?.nodes);
  // A standalone file keeps its own repository; everything else shares the project's.
  const activeTabId = useWorkspaceStore((s) => s.activeTabId);
  const active = activeTabId ? (nodes?.[activeTabId] as VFSFile | undefined) : undefined;
  const alone = active?.standalone ? active : undefined;
  const projectElements = useModelStore((s) => s.model?.archElements);
  const projectRelations = useModelStore((s) => s.model?.archRelations);
  const projectScenarios = useModelStore((s) => s.model?.archScenarios);
  const scenarios = Object.values((alone ? alone.localModel?.archScenarios : projectScenarios) ?? {});
  const elements = alone ? alone.localModel?.archElements : projectElements;
  const relations = alone ? alone.localModel?.archRelations : projectRelations;

  const tree = useMemo(() => {
    const diagrams: DiagramRef[] = Object.values(nodes ?? {})
      .filter((n): n is VFSFile => n.type === "FILE" && (n as VFSFile).diagramType === "ARCHITECTURE_DIAGRAM")
      .filter((f) => (alone ? f.id === alone.id : !f.standalone))
      .map((f) => ({
        id: f.id,
        name: f.name,
        elementIds: elementsShownBy(f.content as DiagramView | undefined),
      }));
    return repositoryTree({ elements: elements ?? {}, relations: relations ?? {} }, diagrams);
  }, [elements, relations, nodes, alone]);

  if (tree.length === 0 && scenarios.length === 0) return null;

  return (
    <section data-testid="arch-repository" className="border-t border-surface-border mt-1 pt-1">
      <div className="flex items-center gap-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
        <Boxes className="w-3 h-3" />
        <span className="flex-1">{t("architecture.explorer.title")}</span>
        <button type="button" onClick={downloadArchitectureReport} title={t("architecture.explorer.report")} aria-label={t("architecture.explorer.report")} className="hover:text-text-primary">
          <FileDown className="w-3.5 h-3.5" />
        </button>
      </div>
      {tree.map((n) => (
        <Row key={n.element.id} node={n} depth={0} />
      ))}
      {scenarios.length > 0 && (
        <>
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
            {t("architecture.scenario.explorer")}
          </p>
          {scenarios.map((s) => (
            <div key={s.id} data-testid={`arch-repo-scenario-${s.id}`} className="flex items-center gap-1.5 pr-2 pl-3 hover:bg-surface-hover">
              <button type="button" onClick={() => openScenarioDiagram(s.id)} className="flex-1 min-w-0 flex items-center gap-1.5 py-1 text-left">
                <ListOrdered className="w-3 h-3 shrink-0 text-text-muted" />
                <span className="flex-1 truncate text-xs text-text-primary">{s.name}</span>
                <span className="text-[10px] text-text-muted/60 tabular-nums">{t("architecture.scenario.stepsCount", { count: s.steps.length })}</span>
              </button>
              <button type="button" onClick={() => useUiStore.getState().openArchScenarioProps(s.id)} title={t("architecture.scenario.edit")} aria-label={t("architecture.scenario.edit")} className="p-0.5 text-text-muted hover:text-text-primary">
                <Settings2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
