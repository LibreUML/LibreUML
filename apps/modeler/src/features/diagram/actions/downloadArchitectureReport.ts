/** Gathers what the report needs from the stores and hands the file to the browser. */
import i18n from 'i18next';
import { architectureReport, notationLanguageOf } from '../../../core/architecture';
import { reportStringsOf } from '../../../canvas/shapes/archNotation';
import type { ReportDiagram, ReportStrings } from '../../../core/architecture';
import { decisionRef, decisionsAbout } from '../../../core/decisions';
import { slug } from '../../../core/decisions/markdown';
import type { DiagramView, VFSFile } from '../../../core/domain/vfs/vfs.types';
import { traceTargets } from '../../../store/archTraceOps';
import { readRegister } from '../../../store/decisionOps';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { downloadText } from '../../decisions/downloadRegister';
import { elementsShownBy } from '../hooks/controllers/architectureDiagram';

/**
 * The report of the repository the active file works on: its own when standalone,
 * else the project's. Written in the language of its diagrams unless told otherwise.
 */
export function buildArchitectureReport(strings?: ReportStrings): { fileName: string; content: string } | null {
  const project = useVFSStore.getState().project;
  if (!project) return null;
  const activeId = useWorkspaceStore.getState().activeTabId;
  const active = activeId ? (project.nodes[activeId] as VFSFile | undefined) : undefined;
  const alone = active?.standalone ? active : undefined;
  const model = alone ? alone.localModel : useModelStore.getState().model;

  const elements = model?.archElements ?? {};
  const diagrams: ReportDiagram[] = Object.values(project.nodes)
    .filter((n): n is VFSFile => n.type === 'FILE' && (n as VFSFile).diagramType === 'ARCHITECTURE_DIAGRAM')
    .filter((f) => (alone ? f.id === alone.id : !f.standalone))
    .map((f) => {
      const view = f.content as DiagramView;
      return {
        id: f.id,
        name: f.name,
        elementIds: elementsShownBy(view),
        viewpoint: view?.archViewpoint ?? 'C4',
        level: view?.archLevel ?? 'CONTEXT',
        scopeId: view?.archScopeId ?? null,
        hiddenIds: Object.keys(view?.archHidden ?? {}),
        onlyIds: view?.archOnly,
      };
    });

  // A standalone file has no decisions of its own (ADR-0023).
  const register = readRegister(alone ? null : model);
  const decisions = Object.fromEntries(
    [...Object.keys(elements), ...Object.keys(model?.archScenarios ?? {})].map((id) => [id, decisionsAbout(register, id).filter((d) => d.number !== undefined).map((d) => `${decisionRef(d)} ${d.title}`)]),
  );
  const name = alone ? alone.name : project.projectName;

  return {
    fileName: `${slug(name) || 'project'}-architecture.md`,
    content: architectureReport({
      projectName: name,
      model: { elements, relations: model?.archRelations ?? {}, scenarios: model?.archScenarios },
      diagrams,
      traceNames: Object.fromEntries(traceTargets(model).map((x) => [x.id, x.name])),
      decisions,
      strings: strings ?? reportStringsOf(notationLanguageOf(model, i18n.language)),
    }),
  };
}

export function downloadArchitectureReport(): void {
  const report = buildArchitectureReport();
  if (report) downloadText(report.content, report.fileName);
}
