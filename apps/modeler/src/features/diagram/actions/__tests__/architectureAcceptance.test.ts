/**
 * Acceptance of the architecture diagrams on two real systems: every diagram
 * draws all it was given, the repository has no errors, the report is in
 * Spanish, and neither the project file nor the cloud loses anything.
 */
import { writeFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { notationProblems, validateModel } from '../../../../core/architecture';
import { libreuml, expenses } from '../../../../core/architecture/__tests__/acceptanceModels';
import { archModelOf } from '../../../../store/architectureModelOps';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { downloadProject, importProject } from '../../../../services/projectIO.service';
import { buildVfsSnapshot } from '../../../cloud/services/vfsSnapshot';
import { reconstructProject } from '../../../cloud/services/reconstructProject';
import { reconcileArchitectureView } from '../../hooks/controllers/architectureDiagram';
import { buildArchitectureReport } from '../downloadArchitectureReport';
import { acceptanceProject } from './acceptanceProject';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import type { ProjectFullResponse } from '../../../../api/types';

const json = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe.each([expenses(), libreuml()])('acceptance: $name', (system) => {
  const { project, model } = acceptanceProject(system);
  const files = () => Object.values(useVFSStore.getState().project!.nodes).filter((n): n is VFSFile => n.type === 'FILE' && n.id !== 'dm');
  const views = () => Object.fromEntries(files().map((f) => [f.id, f.content as DiagramView]));
  const repository = () => {
    const m = useModelStore.getState().model!;
    return json({ elements: m.archElements, relations: m.archRelations, scenarios: m.archScenarios, language: m.archLanguage });
  };

  beforeEach(() => {
    useVFSStore.getState().loadProject(json(project));
    useModelStore.getState().loadModel(json(model));
    // What opening each diagram does: bring it up to date with the repository.
    for (const file of files()) {
      const next = reconcileArchitectureView(file.content as DiagramView, useModelStore.getState().model!);
      if (next) useVFSStore.getState().updateFileContent(file.id, next);
    }
    useWorkspaceStore.getState().openTab(system.diagrams[0].id);
  });

  it('draws every element it was given on every diagram', () => {
    for (const diagram of system.diagrams) {
      expect(views()[diagram.id].nodes.map((n) => n.elementId).sort(), diagram.name).toEqual(diagram.nodes.map(([id]) => id).sort());
      expect(views()[diagram.id].edges.length, diagram.name).toBeGreaterThan(0);
      // New lines go straight, like every line the app creates.
      expect(views()[diagram.id].edges.filter((e) => e.routingMode !== 'straight'), diagram.name).toEqual([]);
    }
  });

  it('has no errors to report', () => {
    const arch = archModelOf(useModelStore.getState().model!);
    const errors = [...validateModel(arch), ...notationProblems(arch)].filter((p) => p.severity === 'error');
    expect(errors).toEqual([]);
  });

  it('writes its report in Spanish', () => {
    const report = buildArchitectureReport()!.content;
    if (process.env.ACCEPTANCE_OUT) writeFileSync(`${process.env.ACCEPTANCE_OUT}/${system.name}.md`, report, 'utf8');
    for (const diagram of system.diagrams) expect(report).toContain(diagram.name);
    expect(report).toContain('```mermaid');
    expect(report).not.toMatch(/\b(Software System|Deployment node|Container diagram|Elements|Relationships)\b/);
  });

  it('comes back whole from a project file', async () => {
    const before = { repository: repository(), views: json(views()) };
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob;
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await downloadProject();
    useModelStore.getState().resetModel();

    await importProject(new File([saved!], 'p.luml.zip'));
    expect(repository()).toEqual(before.repository);
    expect(views()).toEqual(before.views);
    vi.restoreAllMocks();
  });

  it('comes back whole from the cloud', () => {
    const stored = useVFSStore.getState().project!;
    const before = { repository: repository(), views: json(views()) };
    // As cloudSync sends it, and as the diagram picker loads it back.
    const full = json({
      project: { id: 'c', name: stored.projectName, projectVersion: stored.version, version: 1, vfsSnapshot: buildVfsSnapshot(stored), diagrams: [] },
      model: { id: 'm', projectId: 'c', data: useModelStore.getState().model, version: 1 },
      diagrams: files().map((f) => ({ id: `c-${f.id}`, name: f.name, diagramType: 'ARCHITECTURE', path: f.id, viewData: f.content, version: 1 })),
    }) as unknown as ProjectFullResponse;
    useModelStore.getState().resetModel();

    useVFSStore.getState().loadProject(reconstructProject(full)!);
    useModelStore.getState().loadModel(full.model.data as unknown as SemanticModel);
    expect(repository()).toEqual(before.repository);
    expect(views()).toEqual(before.views);
  });
});
