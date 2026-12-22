/**
 * decisionOps against the REAL model, VFS and undo stores: one undo step per
 * operation, nothing written when refused or unchanged, and the register
 * reaching the project that gets saved.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { decisionOps, readRegister } from '../decisionOps';
import { useModelStore } from '../model.store';
import { useVFSStore } from '../project-vfs.store';
import { undoManager } from '../../core/undo/instance';
import type { SemanticModel } from '../../core/domain/vfs/vfs.types';

const model = () => useModelStore.getState().model!;
const register = () => readRegister(model());
const text = { title: 'T', context: 'C', decision: 'D' };

function newDraft(): string {
  const out = decisionOps.create();
  if (!out.ok) throw new Error(out.error.code);
  return out.id;
}

describe('decisionOps', () => {
  beforeEach(() => {
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global',
      nodes: {}, createdAt: 1, updatedAt: 1,
    });
    useModelStore.getState().initModel('global');
    useVFSStore.getState().syncSemanticModel(model() as SemanticModel);
    undoManager.clear();
  });

  it('writes the register into the model and the saved project', () => {
    const id = newDraft();
    expect(decisionOps.update(id, text)).toEqual({ ok: true });
    expect(decisionOps.accept(id)).toEqual({ ok: true });
    expect(register().decisions[id]).toMatchObject({ status: 'ACCEPTED', number: 1 });
    expect(model().decisionCounter).toBe(1);
    expect(useVFSStore.getState().project!.semanticModel!.decisions![id].number).toBe(1);
  });

  it('makes each operation one undo step', () => {
    const id = newDraft();
    decisionOps.update(id, text);
    decisionOps.accept(id);
    undoManager.undo();
    expect(register().decisions[id].status).toBe('DRAFT');
    expect(register().counter).toBe(0);
    undoManager.undo();
    expect(register().decisions[id].title).toBe('');
    undoManager.undo();
    expect(register().decisions[id]).toBeUndefined();
  });

  it('leaves no trace when refused or when nothing changes', () => {
    const id = newDraft();
    decisionOps.update(id, text);
    const before = model();
    expect(decisionOps.update(id, { title: 'T' })).toEqual({ ok: true });
    expect(model()).toBe(before);

    decisionOps.accept(id);
    const accepted = model();
    const refused = decisionOps.update(id, { title: 'T' });
    expect(refused.ok).toBe(false);
    expect(model()).toBe(accepted);
  });

  it('keeps the target name it is given at acceptance', () => {
    const id = newDraft();
    decisionOps.update(id, text);
    decisionOps.link(id, { kind: 'element', id: 'e1', label: 'draft name' });
    decisionOps.accept(id, () => 'final name');
    expect(register().decisions[id].links[0].label).toBe('final name');
  });
});
