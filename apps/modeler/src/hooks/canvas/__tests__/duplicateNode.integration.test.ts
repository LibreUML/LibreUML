/**
 * Duplicating a node copies its element too. A kind the copy does not know
 * must not leave a view node pointing at nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNodeActions } from '../useNodeActions';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { undoManager } from '../../../core/undo/instance';
import type { LibreUMLProject, SemanticModel } from '../../../core/domain/vfs/vfs.types';

const FILE_ID = 'file';

const record = (id: string, kind: string, name: string, extra: object = {}) => ({ id, kind, name, ...extra });

function model(): SemanticModel {
  return {
    id: 'model', name: 'm', version: '1.0.0',
    packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {}, attributes: {}, operations: {},
    actors: { actor: record('actor', 'ACTOR', 'Customer', { actorType: 'human' }) },
    useCases: { useCase: record('useCase', 'USECASE', 'Pay', { preconditions: 'logged in' }) },
    systemBoundaries: { boundary: record('boundary', 'SYSTEM_BOUNDARY', 'Shop') },
    activityNodes: { action: record('action', 'ACTIVITY_NODE', 'Ship', { activityId: 'a', activityType: 'ACTION' }) },
    lifelines: { lifeline: record('lifeline', 'LIFELINE', '', { participantKind: 'ANONYMOUS' }) },
    objectInstances: {}, components: {}, nodes: {}, artifacts: {}, relations: {},
    createdAt: 0, updatedAt: 0,
  } as unknown as SemanticModel;
}

const COPIED = [
  ['actor', 'actors'],
  ['useCase', 'useCases'],
  ['boundary', 'systemBoundaries'],
  ['action', 'activityNodes'],
] as const;

describe.each([false, true])('duplicating a node (standalone: %s)', (standalone) => {
  beforeEach(() => {
    const content = {
      diagramId: FILE_ID, edges: [],
      nodes: [...COPIED.map(([id]) => id), 'lifeline'].map((id) => ({ id: `vn-${id}`, elementId: id, x: 10, y: 20 })),
    };
    useVFSStore.setState({
      project: {
        id: 'p', projectName: 'p', version: '1.0.0', domainModelId: 'model', createdAt: 0, updatedAt: 0,
        nodes: {
          [FILE_ID]: {
            id: FILE_ID, name: 'd.luml', type: 'FILE', parentId: null, diagramType: 'USE_CASE_DIAGRAM',
            extension: '.luml', isExternal: false, standalone, content, createdAt: 0, updatedAt: 0,
            ...(standalone && { localModel: model() }),
          },
        },
      } as unknown as LibreUMLProject,
    });
    useModelStore.setState({ model: standalone ? null : model() });
    undoManager.clear();
  });

  const current = () => (standalone
    ? (useVFSStore.getState().project!.nodes[FILE_ID] as unknown as { localModel: SemanticModel }).localModel
    : useModelStore.getState().model!);
  const viewNodes = () =>
    (useVFSStore.getState().project!.nodes[FILE_ID] as unknown as { content: { nodes: { id: string; elementId: string }[] } }).content.nodes;
  const duplicate = (id: string) => renderHook(() =>
    useNodeActions({ activeTabId: FILE_ID, isStandalone: standalone, updateFileContent: () => {} }),
  ).result.current.duplicateNode(`vn-${id}`);

  it.each(COPIED)('copies the element of a %s under a new name, undone in one step', (id, collection) => {
    const copy = duplicate(id)!;

    const elementId = viewNodes().find((n) => n.id === copy)!.elementId;
    const elements = current()[collection] as Record<string, { name: string }>;
    const original = elements[id];
    expect(elements[elementId]).toMatchObject({ ...original, id: elementId, name: elements[elementId].name });
    expect(elements[elementId].name).not.toBe(original.name);

    undoManager.undo(standalone ? FILE_ID : 'global');
    expect(viewNodes()).toHaveLength(5);
    expect(Object.keys(current()[collection] as object)).toEqual([id]);
  });

  it('draws nothing for an element it cannot copy', () => {
    expect(duplicate('lifeline')).toBeNull();
    expect(viewNodes()).toHaveLength(5);
  });
});
