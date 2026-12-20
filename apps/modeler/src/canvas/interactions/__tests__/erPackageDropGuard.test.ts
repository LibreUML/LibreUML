/**
 * ER attribute ovals hang off their owner via `parentPackageId`. The package
 * drop handler used to treat "dropped on empty canvas" as "leave your package";
 * for an oval that would silently unlink it from its entity. ER nodes must be
 * ignored by it entirely — and a UML node must still work.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePackageDrop } from '../usePackageDrop';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { undoManager } from '../../../core/undo/instance';
import type { ShapeDescriptor } from '../../types/canvas.types';
import type { NodeBounds } from '../../edges/geometry';
import type { LibreUMLProject, SemanticModel, ViewNode } from '../../../core/domain/vfs/vfs.types';

const FILE = 'f';

function project(): LibreUMLProject {
  const now = Date.now();
  return {
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      [FILE]: {
        id: FILE, name: 'ER.luml', type: 'FILE', parentId: null, diagramType: 'ER_DIAGRAM',
        extension: '.luml', isExternal: false, standalone: false,
        content: {
          diagramId: FILE,
          nodes: [
            { id: 'vE', elementId: 'e', x: 100, y: 100 },
            { id: 'vA', elementId: 'a', x: 20, y: -60, parentPackageId: 'vE' },
          ] as ViewNode[],
          edges: [],
        },
        createdAt: now, updatedAt: now,
      } as any,
    },
    createdAt: now, updatedAt: now,
  } as any;
}

const model = () => ({
  id: 'dm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {},
  dataTypes: {}, attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {},
  objectInstances: {}, components: {}, nodes: {}, artifacts: {}, lifelines: {}, messages: {},
  relations: {}, packageNames: [], createdAt: 1, updatedAt: 1,
  erEntities: { e: { id: 'e', kind: 'ER_ENTITY', name: 'E', attributeIds: ['a'] } },
  erAttributes: { a: { id: 'a', kind: 'ER_ATTRIBUTE', name: 'a' } },
}) as unknown as SemanticModel;

const shapes: ShapeDescriptor[] = [
  { id: 'vE', type: 'class', x: 100, y: 100, parentPackageId: null,
    data: { __brand: 'erEntity', id: 'vE', domainId: 'e', name: 'E', notation: 'CHEN', isWeak: false, rows: [] } as any },
  { id: 'vA', type: 'class', x: 120, y: 40, parentPackageId: 'vE',
    data: { __brand: 'erAttribute', id: 'vA', domainId: 'a', name: 'a' } as any },
];
const boundsMap = new Map<string, NodeBounds>([
  ['vE', { x: 100, y: 100, width: 140, height: 56 }],
  ['vA', { x: 120, y: 40, width: 112, height: 40 }],
]);

beforeEach(() => {
  undoManager.clear();
  useVFSStore.getState().loadProject(project());
  useModelStore.getState().loadModel(model());
});

const dropOf = (id: string, x: number, y: number) =>
  ({ target: { id: () => id, x: () => x, y: () => y }, evt: { clientX: 0, clientY: 0 } }) as any;
const node = (id: string) =>
  ((useVFSStore.getState().project!.nodes[FILE] as any).content.nodes as ViewNode[]).find((n) => n.id === id)!;

describe('usePackageDrop — ER guard', () => {
  it('dropping an attribute oval on empty canvas keeps it linked to its owner and registers no undo step', () => {
    const { result } = renderHook(() => usePackageDrop({ shapes, boundsMap, activeTabId: FILE, isStandalone: false }));
    result.current.onDragEndWithPackageDetection(dropOf('vA', 120, 40));
    expect(node('vA').parentPackageId).toBe('vE');
    expect(undoManager.canUndo(FILE)).toBe(false);
  });

  it('dropping an entity leaves it untouched too', () => {
    const { result } = renderHook(() => usePackageDrop({ shapes, boundsMap, activeTabId: FILE, isStandalone: false }));
    result.current.onDragEndWithPackageDetection(dropOf('vE', 100, 100));
    expect(node('vE').parentPackageId ?? null).toBeNull();
    expect(undoManager.canUndo(FILE)).toBe(false);
  });
});
