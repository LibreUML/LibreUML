/** An acceptance system as the project the app would hold: one file per diagram. */
import type { AcceptanceSystem } from '../../../../core/architecture/__tests__/acceptanceModels';
import type { LibreUMLProject, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

export function acceptanceProject(system: AcceptanceSystem): { project: LibreUMLProject; model: SemanticModel } {
  const at = 1;
  const files = system.diagrams.map((d): VFSFile => ({
    id: d.id, name: d.name, type: 'FILE', parentId: null, extension: '.luml', isExternal: false,
    diagramType: 'ARCHITECTURE_DIAGRAM', createdAt: at, updatedAt: at,
    content: {
      diagramId: d.id, archViewpoint: 'C4', archLevel: d.level, edges: [],
      ...(d.scopeId ? { archScopeId: d.scopeId } : {}),
      ...(d.scenarioId ? { archScenarioId: d.scenarioId } : {}),
      nodes: d.nodes.map(([elementId, x, y]) => ({ id: `${d.id}-${elementId}`, elementId, x, y })),
    },
  }));
  const model = {
    id: 'model', name: system.name, version: '1.0.0', createdAt: at, updatedAt: at,
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
    actors: {}, useCases: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {}, artifacts: {},
    lifelines: {}, messages: {}, relations: {},
    archElements: system.model.elements,
    archRelations: system.model.relations,
    archScenarios: system.model.scenarios,
    // Both are written in Spanish.
    archLanguage: 'es',
  } as unknown as SemanticModel;
  const project: LibreUMLProject = {
    id: 'acceptance', projectName: system.name, version: '1.0.0', domainModelId: 'dm', createdAt: at, updatedAt: at,
    nodes: Object.fromEntries(files.map((f) => [f.id, f])),
  };
  return { project, model };
}
