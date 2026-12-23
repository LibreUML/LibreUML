/** The report gathered from the real stores. */
import { beforeEach, describe, expect, it } from 'vitest';
import en from '../../../../i18n/locales/en.json';
import { buildArchitectureReport } from '../downloadArchitectureReport';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { decisionOps } from '../../../../store/decisionOps';
import type { ReportStrings } from '../../../../core/architecture';
import type { SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const strings = en.architecture.report as ReportStrings;

const file = (id: string, extra: object = {}) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
    isExternal: false, standalone: false, createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: [], edges: [] }, ...extra,
  }) as unknown as VFSFile;

const element = (id: string, name: string, extra: object = {}) => ({ id, viewpoint: 'C4', type: 'SYSTEM', name, ...extra });

describe('buildArchitectureReport', () => {
  beforeEach(() => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'Mi Proyecto', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1,
      nodes: {
        ctx: file('ctx'),
        alone: file('alone', { standalone: true, localModel: { archElements: { own: element('own', 'Own') }, archRelations: {} } }),
      },
    });
    useModelStore.setState({
      model: {
        useCases: { u: { id: 'u', name: 'Save money' } },
        archElements: { s: element('s', 'Shared', { traces: ['u'] }) }, archRelations: {}, updatedAt: 1,
      } as unknown as SemanticModel,
    });
    useWorkspaceStore.setState({ openTabs: ['ctx'], activeTabId: 'ctx' });
    const out = decisionOps.create({ title: 'Keep it', links: [{ kind: 'element', id: 's', label: 'Shared' }] });
    if (!out.ok) throw new Error();
    decisionOps.update(out.id, { context: 'c', decision: 'd' });
    decisionOps.accept(out.id);
    decisionOps.create({ title: 'Only a draft', links: [{ kind: 'element', id: 's', label: 'Shared' }] });
  });

  it('writes the project repository with its traces and sealed decisions', () => {
    const report = buildArchitectureReport(strings)!;
    expect(report.fileName).toBe('mi-proyecto-architecture.md');
    expect(report.content).toContain('**Shared**');
    expect(report.content).not.toContain('**Own**');
    expect(report.content).toContain('Traces: Save money');
    expect(report.content).toContain('Decisions: ADR-0001 Keep it\n');
    expect(report.content).not.toContain('Only a draft');
    expect(report.content).toContain('### ctx');
    expect(report.content).not.toContain('### alone');
  });

  it('draws each diagram without what was taken off it', () => {
    const chart = () => buildArchitectureReport(strings)!.content.split('```mermaid')[1]?.split('```')[0] ?? '';
    expect(chart()).toContain('Shared');
    useVFSStore.getState().updateFileContent('ctx', { diagramId: 'ctx', nodes: [], edges: [], archHidden: { s: { id: 'vn', elementId: 's', x: 0, y: 0 } } });
    expect(chart()).not.toContain('Shared');
  });

  it('writes in the language of the diagrams, not of the interface', () => {
    const report = () => buildArchitectureReport()!.content;
    useModelStore.getState().setArchLanguage('es');
    expect(report()).toContain('Informe de arquitectura');
    expect(report()).toContain('Sistema de software');
    useModelStore.getState().setArchLanguage('en');
    expect(report()).toContain('[Software System]');
    expect(report()).not.toContain('Informe');
  });

  it('writes only its own repository for a standalone file', () => {
    useWorkspaceStore.setState({ openTabs: ['alone'], activeTabId: 'alone' });
    const report = buildArchitectureReport(strings)!;
    expect(report.fileName).toBe('alone-architecture.md');
    expect(report.content).toContain('**Own**');
    expect(report.content).not.toContain('Shared');
  });
});
