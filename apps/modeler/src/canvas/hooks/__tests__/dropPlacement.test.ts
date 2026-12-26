/**
 * Whatever is dropped on the canvas lands centred on the pointer, at the size it
 * is really drawn. Driven through onDrop, on both store surfaces.
 *
 * Sizes are written out, not asked of the shapes: with no 2D context in the test
 * DOM, text measures 7px a character.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useKonvaDnD, DRAG_TYPE_NEW, DRAG_TYPE_EXISTING } from '../useKonvaDnD';
import { useVFSStore } from '../../../store/project-vfs.store';
import { useModelStore } from '../../../store/model.store';
import { useWorkspaceStore } from '../../../store/workspace.store';
import { undoManager } from '../../../core/undo/instance';
import { SB_DEFAULT_W, SB_DEFAULT_H } from '../../shapes/SystemBoundaryShape';
import type { DiagramType, LibreUMLProject, SemanticModel } from '../../../core/domain/vfs/vfs.types';

const FILE_ID = 'file-1';
/** Where the pointer is let go, in canvas coordinates. */
const POINT = { x: 400, y: 300 };
/** A panned, zoomed stage, so screen and canvas coordinates differ. */
const STAGE = { left: 50, top: 20, x: 30, y: -10, scale: 2 };

const model = (): SemanticModel => ({
  id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: {}, activityNodes: {}, objectInstances: {}, components: {}, nodes: {},
  artifacts: {}, relations: {}, useCases: {}, packageNames: [], createdAt: 0, updatedAt: 0,
  actors: { existing: { id: 'existing', name: 'Administrator', kind: 'ACTOR' } },
});

function load(diagramType: DiagramType, standalone: boolean) {
  const project: LibreUMLProject = {
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 0, updatedAt: 0,
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'D.luml', type: 'FILE', parentId: null, diagramType, extension: '.luml',
        isExternal: false, standalone, createdAt: 0, updatedAt: 0,
        content: { diagramId: FILE_ID, nodes: [], edges: [] },
        ...(standalone ? { localModel: model() } : {}),
      } as never,
    },
  };
  useVFSStore.getState().loadProject(project);
  useModelStore.setState({ model: model() });
  useWorkspaceStore.setState({ activeTabId: FILE_ID } as never);
}

const nodes = () => (useVFSStore.getState().project!.nodes[FILE_ID] as never as {
  content: { nodes: { x: number; y: number }[] };
}).content.nodes;

function drop(type: string, value: string) {
  const stage = {
    container: () => ({ getBoundingClientRect: () => ({ left: STAGE.left, top: STAGE.top }) }),
    scaleX: () => STAGE.scale,
    x: () => STAGE.x,
    y: () => STAGE.y,
  };
  const { result } = renderHook(() => useKonvaDnD({ stageRef: { current: stage as never } }));
  result.current.onDrop({
    preventDefault: () => {},
    clientX: POINT.x * STAGE.scale + STAGE.x + STAGE.left,
    clientY: POINT.y * STAGE.scale + STAGE.y + STAGE.top,
    dataTransfer: { types: [type], getData: (t: string) => (t === type ? value : '') },
  } as never);
}

const centred = (width: number, height: number) => ({ x: POINT.x - width / 2, y: POINT.y - height / 2 });

/** BODY_BOT 58 + legs 18 + gap 8 + name 18 + 4. */
const ACTOR_H = 106;

beforeEach(() => undoManager.clear());

describe.each([['project model', false], ['standalone model', true]] as const)('dropping (%s)', (_label, standalone) => {
  it.each([
    // "UseCase 1" is narrower than the smallest ellipse.
    ['use_case', 'USE_CASE_DIAGRAM', 140, 56],
    // "Actor 1": 7 × 7 + 16.
    ['actor', 'USE_CASE_DIAGRAM', 65, ACTOR_H],
    ['system_boundary', 'USE_CASE_DIAGRAM', SB_DEFAULT_W, SB_DEFAULT_H],
  ] as const)('centres a new %s on the pointer', (tool, diagramType, width, height) => {
    load(diagramType, standalone);
    drop(DRAG_TYPE_NEW, tool);
    expect(nodes()).toHaveLength(1);
    expect(nodes()[0]).toMatchObject(centred(width, height));
  });

  it('centres a lifeline on the pointer across, and keeps it at the top', () => {
    load('SEQUENCE_DIAGRAM', standalone);
    drop(DRAG_TYPE_NEW, 'lifeline');
    expect(nodes()[0].y).toBe(0);
    expect(nodes()[0].x).toBeGreaterThan(POINT.x - 100);
    expect(nodes()[0].x).toBeLessThan(POINT.x);
  });

  it('centres an element dragged from the explorer by its own size', () => {
    load('USE_CASE_DIAGRAM', standalone);
    drop(DRAG_TYPE_EXISTING, 'existing');
    // "Administrator": 13 × 7 + 16.
    expect(nodes()[0]).toMatchObject(centred(107, ACTOR_H));
  });

  it('takes one undo to remove what was dropped', () => {
    load('USE_CASE_DIAGRAM', standalone);
    drop(DRAG_TYPE_NEW, 'use_case');
    undoManager.undo(standalone ? FILE_ID : 'global');
    expect(nodes()).toHaveLength(0);
  });
});
