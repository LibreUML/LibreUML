/**
 * Deployment against the real stores, on a file of the project and on a
 * standalone one: deleting what runs somewhere takes its copies in one step.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  archDeletionImpact,
  deleteArchElement,
  reconcileArchitectureView,
  requestDeleteArchElement,
} from '../controllers/architectureDiagram';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useUiStore } from '../../../../store/uiStore';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, parentId?: string, extra: object = {}) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}), ...extra });

const model = () =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {},
    archElements: {
      shop: element('shop', 'SYSTEM', 'Shop'),
      web: element('web', 'CONTAINER', 'Web', 'shop'),
      api: element('api', 'CONTAINER', 'Api', 'shop'),
      prod: element('prod', 'ENVIRONMENT', 'Production'),
      host: element('host', 'DEPLOYMENT_NODE', 'Host', 'prod'),
      iweb: element('iweb', 'INSTANCE', 'Web', 'host', { instanceOf: 'web' }),
      iapi: element('iapi', 'INSTANCE', 'Api', 'host', { instanceOf: 'api' }),
    },
    archRelations: {
      calls: { id: 'calls', viewpoint: 'C4', type: 'USES', sourceId: 'web', targetId: 'api', label: 'Calls' },
    },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const file = (standalone: boolean) => {
  const content = { diagramId: 'f', nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'DEPLOYMENT', archScopeId: 'prod' } as unknown as DiagramView;
  return {
    id: 'f', type: 'FILE', name: 'f', parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: reconcileArchitectureView(content, model()) ?? content,
    ...(standalone ? { localModel: model() } : {}),
  } as unknown as VFSFile;
};

const view = () => (useVFSStore.getState().project!.nodes.f as VFSFile).content as DiagramView;

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('deleting what is deployed (%s)', (_label, standalone) => {
  const current = () =>
    standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!;
  const elements = () => Object.keys(current().archElements ?? {}).sort();
  const drawn = () => view().nodes.map((n) => n.elementId).sort();
  const lines = () => view().edges.map((e) => e.relationId);

  beforeEach(() => {
    undoManager.clear();
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
      nodes: { f: file(standalone) },
    } as never);
    useModelStore.getState().loadModel(standalone ? ({ ...model(), archElements: {}, archRelations: {} } as SemanticModel) : model());
    useWorkspaceStore.getState().openTab('f');
    useUiStore.getState().closeModals();
  });

  it('draws the copies, joined as their originals are', () => {
    expect(drawn()).toEqual(['host', 'iapi', 'iweb']);
    expect(lines()).toEqual(['agg:iweb>iapi']);
  });

  it('counts the copies apart from the parts, and names where they run', () => {
    expect(archDeletionImpact('f', 'web')).toMatchObject({ parts: 0, relations: 1, instances: { count: 1, environments: ['Production'] } });
    expect(archDeletionImpact('f', 'shop')).toMatchObject({ parts: 2, instances: { count: 2 } });
    expect(archDeletionImpact('f', 'host')).toMatchObject({ parts: 2, instances: { count: 0 } });
  });

  it('asks before taking copies along, even when nothing is inside', () => {
    requestDeleteArchElement('f', 'web');
    expect(useUiStore.getState().activeModal).toBe('arch-delete-confirm');
    expect(elements()).toContain('web');
  });

  it('takes the copies and their places with it, and one undo brings all back', () => {
    deleteArchElement('f', 'web');
    expect(elements()).toEqual(['api', 'host', 'iapi', 'prod', 'shop']);
    expect(drawn()).toEqual(['host', 'iapi']);
    undoManager.undo('f');
    expect(elements()).toEqual(['api', 'host', 'iapi', 'iweb', 'prod', 'shop', 'web']);
    expect(drawn()).toEqual(['host', 'iapi', 'iweb']);
    expect(Object.keys(current().archRelations ?? {})).toEqual(['calls']);
  });
});
