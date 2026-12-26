/**
 * A standalone file keeps its own model, so each change to it has to be its own
 * undo step: without one, deleting from such a file cannot be taken back.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { undoManager } from '../../core/undo/instance';
import { useVFSStore } from '../project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../standaloneModelOps';
import type { VFSFile } from '../../core/domain/vfs/vfs.types';

const FILE_ID = 'standalone-undo-file';

beforeEach(() => {
  undoManager.clear();
  const now = 1;
  useVFSStore.getState().loadProject({
    id: 'proj', projectName: 'Test', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      [FILE_ID]: {
        id: FILE_ID, name: 'Seq.luml', type: 'FILE', parentId: null,
        diagramType: 'SEQUENCE_DIAGRAM', extension: '.luml', isExternal: false, standalone: true,
        content: { diagramId: FILE_ID, nodes: [], edges: [] },
        createdAt: now, updatedAt: now,
      } as never,
    },
    createdAt: now, updatedAt: now,
  } as never);
  ensureLocalModel(FILE_ID);
});

const model = () => getLocalModel(FILE_ID)!;
const ops = () => standaloneModelOps(FILE_ID);
const undo = () => undoManager.undo(FILE_ID);

describe('standalone file edits are undoable', () => {
  it('gives back a deleted lifeline together with its messages and executions', () => {
    const a = ops().createLifeline({ name: 'A' } as never);
    const b = ops().createLifeline({ name: 'B' } as never);
    ops().createMessage({ name: 'go', messageKind: 'SYNC', sourceLifelineId: a, targetLifelineId: b, sequenceNumber: 1 } as never);
    const before = structuredClone(model());

    ops().deleteLifeline(b);
    expect(Object.keys(model().messages ?? {})).toHaveLength(0);
    undo();

    expect(model()).toEqual(before);
  });

  it('takes back a class, and redoes it', () => {
    const id = ops().createClass({ name: 'Order', attributeIds: [], operationIds: [] } as never);

    undo();
    expect(model().classes[id]).toBeUndefined();
    undoManager.redo(FILE_ID);

    expect(model().classes[id]?.name).toBe('Order');
  });

  it('marks the file changed, so the autosave and the cloud sync see it', () => {
    ops().createLifeline({ name: 'A' } as never);

    const project = useVFSStore.getState().project!;
    expect((project.nodes[FILE_ID] as VFSFile).updatedAt).toBeGreaterThan(1);
    expect(project.updatedAt).toBeGreaterThan(1);
  });

  it('records nothing and leaves the file alone when there is nothing to change', () => {
    const fileStamp = () => (useVFSStore.getState().project!.nodes[FILE_ID] as VFSFile).updatedAt;
    const before = fileStamp();

    ops().deleteLifeline('not-there');
    ops().updateMessage('not-there', { name: 'x' });

    expect(undoManager.canUndo(FILE_ID)).toBe(false);
    expect(fileStamp()).toBe(before);
  });
});
