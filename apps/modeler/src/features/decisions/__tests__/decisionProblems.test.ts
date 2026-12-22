import { describe, expect, it } from 'vitest';
import { decisionProblems } from '../decisionProblems';
import { useUiStore } from '../../../store/uiStore';
import { accept, addLink, createDraft, emptyDecisionRegister, updateDraft } from '../../../core/decisions';
import type { DecisionLink, DecisionResult } from '../../../core/decisions';
import type { SemanticModel, VFSFile, VFSFolder } from '../../../core/domain/vfs/vfs.types';

function must(r: DecisionResult) {
  if (!r.ok) throw new Error(r.error.code);
  return r.register;
}

function modelWith(links: DecisionLink[]): SemanticModel {
  let r = must(createDraft(emptyDecisionRegister(), { id: 'a', now: 1 }));
  r = must(updateDraft(r, 'a', { title: 'T', context: 'C', decision: 'D' }));
  for (const link of links) r = must(addLink(r, 'a', link));
  r = must(accept(r, 'a', { now: 2 }));
  return {
    classes: { c1: { id: 'c1', name: '' } },
    relations: { u1: {} },
    archRelations: { r1: {} },
    decisions: r.decisions,
  } as unknown as SemanticModel;
}

const files: Record<string, VFSFile | VFSFolder> = {
  d1: { id: 'd1', type: 'FILE' } as VFSFile,
  dir: { id: 'dir', type: 'FOLDER' } as VFSFolder,
};

const link = (kind: DecisionLink['kind'], id: string): DecisionLink => ({ kind, id, label: id });

describe('decisionProblems', () => {
  it('is silent while every link points at something', () => {
    const model = modelWith([link('element', 'c1'), link('relation', 'u1'), link('relation', 'r1'), link('diagram', 'd1')]);
    expect(decisionProblems(model, files)).toEqual([]);
  });

  it('reports each link whose target is gone', () => {
    const model = modelWith([link('element', 'x'), link('relation', 'y'), link('diagram', 'dir')]);
    expect(decisionProblems(model, files).map((p) => p.message)).toEqual([
      'ADR-0001 is about "x", which no longer exists.',
      'ADR-0001 is about "y", which no longer exists.',
      'ADR-0001 is about "dir", which no longer exists.',
    ]);
  });

  it('opens the decision when its row is clicked, and copes with no register', () => {
    const [problem] = decisionProblems(modelWith([]), files);
    expect(problem).toMatchObject({ severity: 'warning', category: 'validation' });
    problem.open!();
    expect(useUiStore.getState()).toMatchObject({ activeModal: 'decision', editingId: 'a' });
    expect(decisionProblems(null, files)).toEqual([]);
  });
});
