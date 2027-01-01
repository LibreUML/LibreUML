/** No line leaves a system boundary, and only a note's reaches it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCanvasEventHandlers } from '../useCanvasEventHandlers';
import { useEdgeActions } from '../useEdgeActions';
import { useModelStore } from '../../../store/model.store';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { undoManager } from '../../../core/undo/instance';
import type { SemanticModel, VFSFile } from '../../../core/domain/vfs/vfs.types';

const model = (relations: object = {}) =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {}, relations,
    actors: { a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B' } },
    systemBoundaries: { s: { id: 's', name: 'S' } },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const nodes = [
  { id: 'va', elementId: 'a', x: 0, y: 0 }, { id: 'vb', elementId: 'b', x: 0, y: 200 },
  { id: 'vs', elementId: 's', x: 200, y: 0 }, { id: 'vn', x: 700, y: 0 },
];

const load = (relations: object = {}) => {
  const edges = Object.keys(relations).map((id) => ({ id: `e-${id}`, relationId: id, waypoints: [] }));
  const file = {
    id: 'f', type: 'FILE', name: 'f', parentId: null, extension: '.luml', diagramType: 'USE_CASE_DIAGRAM',
    isExternal: false, standalone: false, createdAt: 1, updatedAt: 1, content: { diagramId: 'f', nodes, edges },
  } as unknown as VFSFile;
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', nodes: { f: file }, createdAt: 1, updatedAt: 1,
  });
  useModelStore.setState({ model: model(relations) });
  useWorkspaceStore.setState({ activeTabId: 'f' });
  undoManager.clear();
};

const relations = () => Object.values(useModelStore.getState().model!.relations);
const connect = (source: string, target: string) =>
  renderHook(() => useCanvasEventHandlers({ activeTabId: 'f', isStandalone: false }))
    .result.current.onConnect({ source, target, sourceHandle: null, targetHandle: null } as never);
const edgeActions = () => renderHook(() => useEdgeActions({ activeTabId: 'f', isStandalone: false })).result.current;
const line = (sourceId: string, targetId: string) => ({ r: { id: 'r', kind: 'DEPENDENCY', sourceId, targetId } });

describe('lines and the system boundary', () => {
  beforeEach(() => load());

  it('links a note to it', () => {
    connect('vn', 'vs');
    expect(relations()).toMatchObject([{ sourceId: 'vn', targetId: 's' }]);
  });

  it.each([['vs', 'vn'], ['va', 'vs'], ['vs', 'va']])('makes no line from %s to %s', (source, target) => {
    connect(source, target);
    expect(relations()).toEqual([]);
  });

  it('does not turn a note link round', () => {
    load(line('vn', 's'));
    edgeActions().reverseEdgeById('e-r');
    expect(relations()).toMatchObject([{ sourceId: 'vn', targetId: 's' }]);
  });

  it('does not let an end be dragged onto it', () => {
    load(line('a', 'b'));
    expect(edgeActions().relinkEdgeEndpoint('e-r', 'target', 'vs')).toBe(false);
    expect(relations()).toMatchObject([{ sourceId: 'a', targetId: 'b' }]);
  });

  it('does not let the note end of its link be moved to something else', () => {
    load(line('vn', 's'));
    expect(edgeActions().relinkEdgeEndpoint('e-r', 'source', 'va')).toBe(false);
  });
});
