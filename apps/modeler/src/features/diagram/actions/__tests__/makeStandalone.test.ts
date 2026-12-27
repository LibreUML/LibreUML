/** Taking a diagram out of the project, or bringing one in, loses nothing it draws. */
import { beforeEach, describe, expect, it } from 'vitest';
import { packagePaths } from '../../../../core/domain/vfs/packages';
import type { DiagramType, DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { undoManager } from '../../../../core/undo/instance';
import { injectDiagram } from '../../../../services/openFile/diagramInjection';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { getLocalModel } from '../../../../store/standaloneModelOps';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { makeStandalone } from '../makeStandalone';

const file = (id = 'f1') => useVFSStore.getState().project!.nodes[id] as VFSFile;
const view = (id = 'f1') => file(id).content as DiagramView;
const project = () => useModelStore.getState().model!;

function start(diagramType: DiagramType) {
  useModelStore.getState().initModel('dm');
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      f1: {
        id: 'f1', name: 'd.luml', type: 'FILE', parentId: null, diagramType, extension: '.luml', isExternal: false,
        content: { diagramId: 'f1', nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      },
    },
    createdAt: 1, updatedAt: 1,
  } as never);
  undoManager.clear();
}
const draw = (elementIds: string[], relationIds: string[] = []) => useVFSStore.getState().updateFileContent('f1', {
  diagramId: 'f1',
  nodes: elementIds.map((elementId, i) => ({ id: `v${i}`, elementId, x: i * 200, y: 0 })),
  edges: relationIds.map((relationId, i) => ({ id: `e${i}`, relationId, waypoints: [] })),
} as DiagramView);

describe('making a diagram standalone', () => {
  it('takes along actors and use cases, and undoes in one step', () => {
    start('USE_CASE_DIAGRAM');
    const store = useModelStore.getState();
    const actor = store.createActor({ name: 'Buyer' });
    const useCase = store.createUseCase({ name: 'Pay' });
    const line = store.createRelation({ kind: 'ASSOCIATION', sourceId: actor, targetId: useCase });
    draw([actor, useCase], [line]);
    undoManager.clear();
    const before = file();

    expect(makeStandalone('f1')).toBe(true);
    const own = getLocalModel('f1')!;
    const [a, u] = view().nodes.map((n) => n.elementId);
    expect([own.actors![a].name, own.useCases![u].name]).toEqual(['Buyer', 'Pay']);
    expect(own.relations[view().edges[0].relationId]).toMatchObject({ sourceId: a, targetId: u });
    // The project keeps its own.
    expect(project().actors![actor].name).toBe('Buyer');

    expect(undoManager.getUndoStack('global')).toHaveLength(1);
    undoManager.undo('global');
    expect(file().standalone).toBeFalsy();
    expect(view()).toEqual(before.content);
  });
});

describe('opening a diagram from a file', () => {
  beforeEach(() => start('CLASS_DIAGRAM'));
  const read = () => ({
    model: {
      id: 'x', name: 'X', version: '1.0.0', schemaVersion: 2, createdAt: 1, updatedAt: 1,
      packages: { p: { id: 'p', kind: 'PACKAGE', name: 'shop.sales' } },
      classes: { c: { id: 'c', kind: 'CLASS', name: 'Box', generics: '<T>', packageName: 'shop.sales', attributeIds: [], operationIds: [] } },
      interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {}, relations: {},
    } as unknown as SemanticModel,
    view: {
      diagramId: 'x', edges: [],
      nodes: [{ id: 'vp', elementId: 'p', x: 50, y: 50 }, { id: 'vc', elementId: 'c', x: 40, y: 60, parentPackageId: 'vp' }],
    } as unknown as DiagramView,
  });

  it.each(['project', 'standalone'] as const)('keeps its packages, generics and layout (%s)', (mode) => {
    const { model, view: drawing } = read();
    injectDiagram(drawing, model, 'Opened', 'PACKAGE_DIAGRAM', mode);

    const id = useWorkspaceStore.getState().activeTabId!;
    expect(file(id).diagramType).toBe('PACKAGE_DIAGRAM');
    const target = mode === 'project' ? project() : getLocalModel(id)!;
    expect(packagePaths(target)).toEqual(['shop', 'shop.sales']);
    expect(Object.values(target.classes)).toMatchObject([{ name: 'Box', generics: '<T>', packageName: 'shop.sales' }]);
    const [pkg, cls] = view(id).nodes;
    expect(target.packages[pkg.elementId].name).toBe('shop.sales');
    expect(cls).toMatchObject({ x: 40, y: 60, parentPackageId: pkg.id });
  });

  it('puts it in the package of the project with the same path', () => {
    useModelStore.getState().addPackage('shop.sales');
    const known = Object.keys(project().packages).sort();
    const { model, view: drawing } = read();
    injectDiagram(drawing, model, 'Opened', 'CLASS_DIAGRAM', 'project');
    expect(Object.keys(project().packages).sort()).toEqual(known);
    expect(known).toContain(view(useWorkspaceStore.getState().activeTabId!).nodes[0].elementId);
  });
});
