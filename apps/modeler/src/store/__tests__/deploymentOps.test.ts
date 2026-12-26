/** Deployment diagrams on both store surfaces: the project model and a file's own. */
import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../model.store';
import { standaloneModelOps, getLocalModel, ensureLocalModel } from '../standaloneModelOps';
import { useVFSStore } from '../project-vfs.store';
import { applyDuplicateDeploymentElement, deploymentRelationKind } from '../deploymentModelOps';
import { undoManager } from '../../core/undo/instance';
import type { ModelOperations } from '../modelOps';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-deployment-file';

function freshStandaloneFile() {
  useVFSStore.getState().loadProject({
    id: 'proj-deployment', projectName: 'Test', version: '1.0.0', domainModelId: 'dm-1',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Shop.luml', type: 'FILE', parentId: null, diagramType: 'DEPLOYMENT_DIAGRAM',
        extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      } as never,
    },
    createdAt: 1, updatedAt: 1,
  } as never);
  ensureLocalModel(FILE_ID);
}

const SURFACES: Array<{ name: string; scope: string; reset: () => void; model: () => SemanticModel; ops: () => ModelOperations }> = [
  {
    name: 'project model',
    scope: 'global',
    reset: () => {
      useModelStore.getState().resetModel();
      useModelStore.getState().initModel('test-deployment-model');
    },
    model: () => useModelStore.getState().model as SemanticModel,
    ops: () => useModelStore.getState(),
  },
  { name: 'standalone file', scope: FILE_ID, reset: freshStandaloneFile, model: () => getLocalModel(FILE_ID) as SemanticModel, ops: () => standaloneModelOps(FILE_ID) },
];

describe.each(SURFACES)('deployment operations — $name', ({ scope, reset, model, ops }) => {
  beforeEach(reset);

  const node = (name: string, parentNodeId?: string) =>
    ops().createDeploymentNode({ name, nodeType: 'DEVICE', ...(parentNodeId ? { parentNodeId } : {}) });
  const artifact = (name: string, parentNodeId?: string) =>
    ops().createArtifact({ name, ...(parentNodeId ? { parentNodeId } : {}) });
  const ids = () => [...Object.keys(model().nodes ?? {}), ...Object.keys(model().artifacts ?? {})].sort();

  it('deleting a node takes what is inside and their lines, in one undo step', () => {
    const server = node('Server');
    const runtime = node('JVM', server);
    const war = artifact('shop.war', runtime);
    const database = node('Database');
    const script = artifact('schema.sql');
    ops().createRelation({ kind: 'ASSOCIATION', sourceId: server, targetId: database });
    ops().createRelation({ kind: 'DEPENDENCY', sourceId: war, targetId: script });
    const kept = ops().createRelation({ kind: 'DEPLOYMENT', sourceId: script, targetId: database });

    ops().deleteDeploymentElement(server);

    expect(ids()).toEqual([database, script].sort());
    expect(Object.keys(model().relations)).toEqual([kept]);
    undoManager.undo(scope);
    expect(ids()).toEqual([server, runtime, war, database, script].sort());
    expect(Object.keys(model().relations)).toHaveLength(3);
  });

  it('nests only inside nodes and never in a circle', () => {
    const outer = node('Outer');
    const inner = node('Inner', outer);
    const file = artifact('a.jar');

    ops().setDeploymentParent(outer, inner);
    ops().setDeploymentParent(inner, file);
    ops().setDeploymentParent(outer, outer);
    expect(model().nodes![outer].parentNodeId).toBeUndefined();
    expect(model().nodes![inner].parentNodeId).toBe(outer);

    ops().setDeploymentParent(file, inner);
    expect(model().artifacts![file].parentNodeId).toBe(inner);
    ops().setDeploymentParent(file, undefined);
    expect(model().artifacts![file]).not.toHaveProperty('parentNodeId');
  });

  it('keeps a component out of every node, and takes its lines when deleted', () => {
    const server = node('Server');
    const war = artifact('shop.war');
    const orders = ops().createComponent({ name: 'Orders' });
    ops().createRelation({ kind: 'MANIFESTATION', sourceId: war, targetId: orders });

    ops().setDeploymentParent(orders, server);
    expect(model().components![orders]).not.toHaveProperty('parentNodeId');
    ops().updateComponent(orders, { name: 'Billing' });
    expect(model().components![orders].name).toBe('Billing');

    ops().deleteDeploymentElement(orders);
    expect(model().components![orders]).toBeUndefined();
    expect(Object.keys(model().relations)).toEqual([]);
    undoManager.undo(scope);
    expect(model().components![orders].name).toBe('Billing');
  });

  it('names a copy apart and leaves it in the same node', () => {
    const server = node('Server');
    const war = artifact('shop.war', server);
    const copy = { ...model() } as SemanticModel;
    // The same rule the canvas runs inside its own undo step.
    const clone = JSON.parse(JSON.stringify(copy)) as SemanticModel;
    applyDuplicateDeploymentElement(clone, war, 'copy');
    expect(clone.artifacts!.copy).toMatchObject({ name: 'shop.war 2', parentNodeId: server });
  });
});

describe('what a line between deployment elements is', () => {
  const model = {
    nodes: { a: {}, b: {} },
    artifacts: { x: {}, y: {} },
    components: { c: {}, d: {} },
  } as unknown as SemanticModel;
  const kind = (from: string, to: string, picked: Parameters<typeof deploymentRelationKind>[3]) =>
    deploymentRelationKind(model, from, to, picked);

  it('reads the plain tool by what it joins', () => {
    expect(kind('a', 'b', 'ASSOCIATION')).toEqual({ kind: 'ASSOCIATION' });
    expect(kind('x', 'a', 'ASSOCIATION')).toEqual({ kind: 'DEPLOYMENT' });
    expect(kind('x', 'y', 'ASSOCIATION')).toEqual({ kind: 'DEPENDENCY' });
  });

  it('keeps «deploy» running from an artifact to a node', () => {
    expect(kind('x', 'a', 'DEPLOYMENT')).toEqual({ kind: 'DEPLOYMENT' });
    for (const [from, to] of [['a', 'x'], ['a', 'b'], ['x', 'y']]) {
      expect(kind(from, to, 'DEPLOYMENT')).toEqual({ refusal: 'deployDirection' });
    }
    expect(kind('a', 'x', 'ASSOCIATION')).toEqual({ refusal: 'deployDirection' });
  });

  it('has components reach nodes through the artifacts that manifest them', () => {
    expect(kind('x', 'c', 'ASSOCIATION')).toEqual({ kind: 'MANIFESTATION' });
    expect(kind('x', 'c', 'MANIFESTATION')).toEqual({ kind: 'MANIFESTATION' });
    expect(kind('c', 'd', 'ASSOCIATION')).toEqual({ kind: 'DEPENDENCY' });
    expect(kind('c', 'x', 'ASSOCIATION')).toEqual({ refusal: 'manifestDirection' });
    for (const [from, to] of [['c', 'x'], ['x', 'a'], ['c', 'a']]) {
      expect(kind(from, to, 'MANIFESTATION')).toEqual({ refusal: 'manifestDirection' });
    }
    expect(kind('c', 'a', 'ASSOCIATION')).toEqual({ refusal: 'componentNeedsArtifact' });
    expect(kind('a', 'c', 'ASSOCIATION')).toEqual({ refusal: 'componentNeedsArtifact' });
    expect(kind('c', 'a', 'DEPLOYMENT')).toEqual({ refusal: 'deployDirection' });
  });

  it('lets anything depend on anything else, and joins nothing to itself', () => {
    expect(kind('a', 'x', 'DEPENDENCY')).toEqual({ kind: 'DEPENDENCY' });
    expect(kind('a', 'a', 'ASSOCIATION')).toEqual({ refusal: 'selfLine' });
  });
});
