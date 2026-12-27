import { useMemo } from 'react';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { validateModel } from '../utils/validateModel';
import { resolveSemanticElement } from './controllers/sharedNodeBuilders';
import { isDiagramView } from './useVFSCanvasController';
import { addStandaloneToProject } from '../actions/addStandaloneToProject';
import { decisionProblems } from '../../decisions/decisionProblems';
import { danglingTraces } from '../../../store/archTraceOps';
import { useUiStore } from '../../../store/uiStore';
import { isOrphanArchView } from './controllers/architectureDiagram';
import { drawnOnWholeLevel } from './controllers/architectureViews';
import { createStepRelation } from './controllers/architectureScenarios';
import { useWorkspaceStore } from '../../../store/workspace.store';
import i18n from 'i18next';
import { getDiagramRegistry, isDiagramTypeRegistered } from '../../../core/registry/diagram-registry';
import { activityDiagramValidator } from '../../../core/validation/activity-diagram.validator';
import { stateMachineDiagramValidator } from '../../../core/validation/state-machine-diagram.validator';
import { deploymentDiagramValidator } from '../../../core/validation/deployment-diagram.validator';
import { packageDiagramValidator } from '../../../core/validation/package-diagram.validator';
import { componentDiagramValidator } from '../../../core/validation/component-diagram.validator';
import { objectDiagramValidator } from '../../../core/validation/object-diagram.validator';
import { notationProblems, problemsInScope, validateModel as validateArchitecture } from '../../../core/architecture';
import { archProblemRows } from './archProblemRows';
import { archModelOf } from '../../../store/architectureModelOps';
import { useTranslation } from 'react-i18next';
import { validateErModel } from '../../../core/validation/er-diagram.validator';
import { DEFAULT_ER_NOTATION } from '../../../core/domain/vfs/vfs.types';
import { erDeleteCascadeIds } from '../../../store/erModelOps';
import { unlinkedNamesakes } from '../../../store/modelOps/classLink';
import { standaloneModelOps } from '../../../store/standaloneModelOps';
import { resolvedElementToDomainNode, relationToDomainEdge } from './domainNodeAdapter';
import type { DomainNode } from '../../../core/domain/models/nodes';
import type { LibreUMLProject, VFSFile, SemanticModel } from '../../../core/domain/vfs/vfs.types';

export type ProblemSeverity = 'error' | 'warning' | 'info';
export type ProblemCategory = 'model' | 'structure' | 'save' | 'validation';

export interface ProblemFix {
  label: string;
  run: () => void;
}

export interface Problem {
  id: string;
  severity: ProblemSeverity;
  category: ProblemCategory;
  message: string;
  /** File id of the diagram this problem belongs to (absent = project-wide). */
  diagramId?: string;
  diagramName?: string;
  fix?: ProblemFix;
  /** Says the finding is intended, so it is not raised again. */
  dismiss?: ProblemFix;
  /** Where clicking the row goes, when it is not a diagram. */
  open?: () => void;
}

export interface ProjectProblems {
  problems: Problem[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

const EMPTY: ProjectProblems = { problems: [], errorCount: 0, warningCount: 0, infoCount: 0 };

/**
 * Runs `getDiagramRegistry(file.diagramType).validator` (§16) over every node
 * and edge of one diagram, via `domainNodeAdapter`. This is what makes each
 * diagram type's `validateNode`/`validateEdge` reach a surface the user
 * actually looks at — until A5 they were "inversión hecha y desconectada"
 * (§16.1): the rules existed, nobody saw them.
 *
 * Activity Diagram additionally runs `validateActivityStructure` (fan-in/
 * fan-out on decision/merge/fork/join), a special entry point BaseValidator
 * has no room for — same reasoning as `SequenceDiagramValidator.validateMessage`
 * needing the full model, not just two endpoints.
 */
function pushRegistryValidation(
  problems: Problem[],
  file: VFSFile,
  model: SemanticModel,
  nodes: LibreUMLProject['nodes'],
): void {
  if (!isDiagramView(file.content) || !isDiagramTypeRegistered(file.diagramType)) return;
  const validator = getDiagramRegistry(file.diagramType).validator;

  const nodesById = new Map<string, DomainNode>();
  let i = 0;

  for (const vn of file.content.nodes) {
    if (!vn.elementId) continue;
    const resolved = resolveSemanticElement(model, vn.elementId);
    const domainNode = resolvedElementToDomainNode(resolved, model);
    if (!domainNode) continue;
    nodesById.set(vn.elementId, domainNode);

    const result = validator.validateNode(domainNode);
    for (const msg of result.errors ?? []) {
      problems.push({ id: `validation:${file.id}:${i++}`, severity: 'error', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
    }
    for (const msg of result.warnings ?? []) {
      problems.push({ id: `validation:${file.id}:${i++}`, severity: 'warning', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
    }
  }

  for (const ve of file.content.edges) {
    const rel = model.relations?.[ve.relationId];
    if (!rel) continue;
    const domainEdge = relationToDomainEdge(rel, file.diagramType);
    if (!domainEdge) continue;
    const src = nodesById.get(rel.sourceId);
    const tgt = nodesById.get(rel.targetId);
    if (!src || !tgt) continue; // dangling endpoint — already surfaced by the 'structure' check

    const result = validator.validateEdge(domainEdge, src, tgt);
    for (const msg of result.errors ?? []) {
      problems.push({ id: `validation:${file.id}:${i++}`, severity: 'error', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
    }
    for (const msg of result.warnings ?? []) {
      problems.push({ id: `validation:${file.id}:${i++}`, severity: 'warning', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
    }
  }

  if (file.diagramType === 'ARCHITECTURE_DIAGRAM') {
    // The repository validates itself (core/architecture); a diagram shows what concerns what it draws.
    const arch = archModelOf(model);
    // A partial view only adds what the view of its whole level does not already report.
    const reported = drawnOnWholeLevel(nodes, file);
    const drawn = new Set(file.content.nodes.map((n) => n.elementId).filter((id): id is string => !!id && !reported.has(id)));
    const found = problemsInScope(arch, [...validateArchitecture(arch), ...notationProblems(arch)], drawn, file.content.archScenarioId);
    for (const row of archProblemRows(found, i18n.t, i18n.language)) {
      const step = row.step;
      problems.push({
        // Going to a step also puts the steps panel on it; an unbacked one can be fixed from here.
        ...(step ? { open: () => { useWorkspaceStore.getState().openTab(file.id); useUiStore.getState().setArchStepFocus(step.id); } } : {}),
        ...(step?.unbacked ? { fix: { label: i18n.t('architecture.scenario.createRelation'), run: () => { createStepRelation(file.id, step.id); } } } : {}),
        id: `validation:${file.id}:arch:${row.key}`,
        severity: row.severity,
        category: 'validation',
        message: row.message,
        diagramId: file.id,
        diagramName: file.name,
      });
    }
  }

  if (file.diagramType === 'ER_DIAGRAM') {
    const ids = new Set(file.content.nodes.map((n) => n.elementId).filter((id): id is string => !!id));
    // En pata de gallo los atributos son filas, no ViewNodes, y el bucle de
    // arriba no los vería: sus reglas locales (derivado como clave…) se pasan
    // aquí para los atributos (anidados incluidos) de dueños visibles que no
    // tengan nodo propio. Así el resultado no depende de la notación.
    const hiddenAttrIds = new Set<string>();
    for (const ownerId of ids) {
      if (!model.erEntities?.[ownerId] && !model.erRelationships?.[ownerId]) continue;
      for (const attrId of erDeleteCascadeIds(model, ownerId)) {
        if (attrId !== ownerId && !nodesById.has(attrId)) hiddenAttrIds.add(attrId);
      }
    }
    for (const attrId of hiddenAttrIds) {
      const domainNode = resolvedElementToDomainNode(resolveSemanticElement(model, attrId), model);
      if (!domainNode) continue;
      const result = validator.validateNode(domainNode);
      for (const msg of result.errors ?? []) {
        problems.push({ id: `validation:${file.id}:${i++}`, severity: 'error', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
      }
      for (const msg of result.warnings ?? []) {
        problems.push({ id: `validation:${file.id}:${i++}`, severity: 'warning', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
      }
    }
    const findings = validateErModel(model, ids, file.content.erNotation ?? DEFAULT_ER_NOTATION);
    const push = (severity: ProblemSeverity, msgs: string[]) => {
      for (const message of msgs) {
        problems.push({ id: `validation:${file.id}:er:${i++}`, severity, category: 'validation', message, diagramId: file.id, diagramName: file.name });
      }
    };
    push('error', findings.errors);
    push('warning', findings.warnings);
    push('info', findings.infos);
  }

  if (file.diagramType === 'STATE_MACHINE_DIAGRAM') {
    const machineIds = new Set(
      Object.values(model.stateVertices ?? {})
        .filter((v) => nodesById.has(v.id))
        .map((v) => v.stateMachineId),
    );
    for (const machineId of machineIds) {
      const result = stateMachineDiagramValidator.validateMachine(machineId, model);
      for (const [severity, messages] of [['error', result.errors], ['warning', result.warnings]] as const) {
        for (const message of messages ?? []) {
          problems.push({ id: `validation:${file.id}:sm:${machineId}:${i++}`, severity, category: 'validation', message, diagramId: file.id, diagramName: file.name });
        }
      }
    }
  }

  if (file.diagramType === 'PACKAGE_DIAGRAM' || file.diagramType === 'CLASS_DIAGRAM') {
    const shown = file.content.nodes.map((n) => n.elementId).filter((id) => !!model.packages?.[id]);
    const { errors, warnings } = packageDiagramValidator.validatePackages(shown, model);
    for (const [severity, messages] of [['error', errors], ['warning', warnings]] as const) {
      for (const message of messages ?? []) {
        problems.push({ id: `validation:${file.id}:pk:${i++}`, severity, category: 'validation', message, diagramId: file.id, diagramName: file.name });
      }
    }
  }

  if (file.diagramType === 'OBJECT_DIAGRAM') {
    const shown = Object.keys(model.objectInstances ?? {}).filter((id) => nodesById.has(id));
    for (const message of objectDiagramValidator.validateLinks(shown, model).warnings ?? []) {
      problems.push({ id: `validation:${file.id}:ob:${i++}`, severity: 'warning', category: 'validation', message, diagramId: file.id, diagramName: file.name });
    }
  }

  if (file.diagramType === 'COMPONENT_DIAGRAM') {
    const shown = Object.keys(model.interfaces).filter((id) => nodesById.has(id));
    for (const message of componentDiagramValidator.validateAssembly(shown, model).warnings ?? []) {
      problems.push({ id: `validation:${file.id}:cm:${i++}`, severity: 'warning', category: 'validation', message, diagramId: file.id, diagramName: file.name });
    }
  }

  if (file.diagramType === 'DEPLOYMENT_DIAGRAM') {
    const shown = Object.keys(model.artifacts ?? {}).filter((id) => nodesById.has(id));
    const parts = Object.keys(model.components ?? {}).filter((id) => nodesById.has(id));
    const warnings = [
      ...(deploymentDiagramValidator.validateDeployment(shown, model).warnings ?? []),
      ...(deploymentDiagramValidator.validateManifestation(parts, model).warnings ?? []),
    ];
    for (const message of warnings) {
      problems.push({ id: `validation:${file.id}:dp:${i++}`, severity: 'warning', category: 'validation', message, diagramId: file.id, diagramName: file.name });
    }
  }

  if (file.diagramType === 'ACTIVITY_DIAGRAM') {
    const activityIds = new Set(
      Object.values(model.activityNodes ?? {})
        .filter((n) => nodesById.has(n.id))
        .map((n) => n.activityId),
    );
    for (const activityId of activityIds) {
      const result = activityDiagramValidator.validateActivityStructure(activityId, model);
      for (const msg of result.warnings ?? []) {
        problems.push({ id: `validation:${file.id}:activity:${activityId}:${i++}`, severity: 'warning', category: 'validation', message: msg, diagramId: file.id, diagramName: file.name });
      }
    }
  }
}

/** An actor or an entity and a class called the same, with nothing saying whether they are one subject. */
function namesakeProblems(model: SemanticModel, file?: VFSFile): Problem[] {
  return unlinkedNamesakes(model).map(({ subjectId, kind, classId, name }) => {
    const patch = (change: { classId?: string; notTheNamesake?: boolean }) => {
      const ops = file ? standaloneModelOps(file.id) : useModelStore.getState();
      if (kind === 'actor') ops.updateActor(subjectId, change);
      else ops.updateDomainEntity(subjectId, change);
    };
    return {
      id: `namesake:${subjectId}`,
      severity: 'warning',
      category: 'model',
      message: i18n.t(kind === 'actor' ? 'problems.actorNamesake' : 'problems.entityNamesake', { name }),
      ...(file ? { diagramId: file.id, diagramName: file.name } : {}),
      fix: { label: i18n.t('problems.link'), run: () => patch({ classId }) },
      dismiss: { label: i18n.t('problems.notTheSame'), run: () => patch({ notTheNamesake: true }) },
    };
  });
}

/**
 * Project-wide problem aggregation for ALL diagram types.
 *
 * Walks every diagram FILE in the active project and folds three sources into a
 * single, navigable list with optional quick-fixes:
 *   - **model**: structural validation (validateModel, B2) of the global model
 *     AND each standalone's private localModel — duplicate classifiers/members.
 *   - **save**: standalone files sit outside the project, so they're silently
 *     excluded from the `.luml.zip` export (gap F1) → warning + "Add to Project".
 *   - **structure**: view nodes whose elementId resolves to UNKNOWN (orphan
 *     reference to a missing IR element) → they render as Notes.
 *
 * Pure read over the stores; safe to call from the StatusBar badge + ProblemsPanel.
 */
export function useProjectProblems(): ProjectProblems {
  const project = useVFSStore((s) => s.project);
  const globalModel = useModelStore((s) => s.model);
  // The findings are worded here, so a change of language words them again.
  const language = useTranslation().i18n.language;

  return useMemo(() => {
    void language; // the words below come from i18n, which this names
    if (!project?.nodes) return EMPTY;

    const problems: Problem[] = [];

    const diagramFiles = Object.values(project.nodes).filter(
      (n): n is VFSFile => n.type === 'FILE' && (n as VFSFile).extension === '.luml',
    );

    // ── model: global model validation (project-wide, no single diagram) ──────
    for (const [i, msg] of validateModel(globalModel).errors.entries()) {
      problems.push({ id: `model:global:${i}`, severity: 'error', category: 'model', message: msg });
    }

    if (globalModel) problems.push(...namesakeProblems(globalModel));

    // ── traces: architecture pointing at something that no longer exists ──
    for (const d of globalModel ? danglingTraces(globalModel) : []) {
      problems.push({
        id: `traces:${d.elementId}`,
        severity: 'warning',
        category: 'structure',
        message: `"${d.name}" traces ${d.count} element${d.count !== 1 ? 's' : ''} that no longer exist${d.count !== 1 ? '' : 's'}.`,
        open: () => {
          const ui = useUiStore.getState();
          if (globalModel?.archScenarios?.[d.elementId]) ui.openArchScenarioProps(d.elementId);
          else ui.openArchElementProps(d.elementId);
        },
      });
    }

    // ── decisions: the register of the project (ADR-0023) ─────────────────
    problems.push(...decisionProblems(globalModel, project.nodes));

    for (const file of diagramFiles) {
      const isStandalone = file.standalone === true;

      // ── model: each standalone validates its own private localModel ─────────
      if (isStandalone && file.localModel) {
        for (const [i, msg] of validateModel(file.localModel).errors.entries()) {
          problems.push({
            id: `model:${file.id}:${i}`,
            severity: 'error',
            category: 'model',
            message: msg,
            diagramId: file.id,
            diagramName: file.name,
          });
        }
      }

      if (isStandalone && file.localModel) problems.push(...namesakeProblems(file.localModel, file));

      // ── save: standalone is excluded from project export (gap F1) ───────────
      if (isStandalone) {
        problems.push({
          id: `save:${file.id}`,
          severity: 'warning',
          category: 'save',
          message: `"${file.name}" is standalone — it will be excluded when you export the project.`,
          diagramId: file.id,
          diagramName: file.name,
          fix: { label: 'Add to Project', run: () => addStandaloneToProject(file.id) },
        });
      }

      // ── structure: orphan view nodes (elementId → missing IR element) ───────
      const model: SemanticModel | null = isStandalone ? file.localModel ?? null : globalModel;
      // An architecture diagram whose subject was deleted: said once, not node by node.
      if (file.diagramType === 'ARCHITECTURE_DIAGRAM' && isDiagramView(file.content) && isOrphanArchView(file.content, model)) {
        problems.push({
          id: `structure:${file.id}:orphan`,
          severity: 'warning',
          category: 'structure',
          message: i18n.t('architecture.orphan.problem', { name: file.name }),
          diagramId: file.id,
          diagramName: file.name,
        });
        continue;
      }
      if (model && isDiagramView(file.content)) {
        let orphanCount = 0;
        for (const vn of file.content.nodes) {
          if (!vn.elementId) continue;
          if (resolveSemanticElement(model, vn.elementId).kind === 'UNKNOWN') orphanCount++;
        }
        if (orphanCount > 0) {
          problems.push({
            id: `structure:${file.id}`,
            severity: 'warning',
            category: 'structure',
            message: `"${file.name}" has ${orphanCount} element${orphanCount !== 1 ? 's' : ''} not in the model — ${orphanCount !== 1 ? 'they render' : 'it renders'} as a Note.`,
            diagramId: file.id,
            diagramName: file.name,
          });
        }

        // ── validation: per-diagram-type registry validator (§16) ──────────────
        pushRegistryValidation(problems, file, model, project.nodes);
      }
    }

    let errorCount = 0;
    let warningCount = 0;
    let infoCount = 0;
    for (const p of problems) {
      if (p.severity === 'error') errorCount++;
      else if (p.severity === 'warning') warningCount++;
      else infoCount++;
    }

    return { problems, errorCount, warningCount, infoCount };
  }, [project, globalModel, language]);
}
