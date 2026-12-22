/**
 * Decision register operations on the project model (ADR-0023).
 *
 * The rules live in `core/decisions` and are pure. This connects them to the
 * store: each accepted operation is one undo step; a refused one, or one that
 * changes nothing, writes nothing. There is deliberately no standalone-file
 * counterpart: decisions belong to a project.
 */
import * as core from '../core/decisions';
import type {
  Decision,
  DecisionError,
  DecisionLink,
  DecisionLinkKind,
  DecisionRegister,
  DecisionResult,
  DecisionSections,
  DecisionSnapshot,
} from '../core/decisions';
import { withUndo } from '../core/undo/undoBridge';
import type { SemanticModel } from '../core/domain/vfs/vfs.types';
import { useModelStore } from './model.store';

export type DecisionOpResult = { ok: true } | { ok: false; error: DecisionError };

export function readRegister(model: SemanticModel | null | undefined): DecisionRegister {
  return { decisions: model?.decisions ?? {}, counter: model?.decisionCounter ?? 0 };
}

const currentRegister = () => readRegister(useModelStore.getState().model);

function run(label: string, operation: (register: DecisionRegister) => DecisionResult): DecisionOpResult {
  if (!useModelStore.getState().model) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'No project is open.' } };
  }
  const register = currentRegister();
  const out = operation(register);
  if (!out.ok) return out;
  if (out.register !== register) {
    withUndo('model', label, 'global', (draft) => {
      const model = draft.model as SemanticModel | null;
      if (!model) return;
      model.decisions = out.register.decisions;
      model.decisionCounter = out.register.counter;
      // Strictly increasing: the project syncs on a change of this stamp.
      model.updatedAt = Math.max(Date.now(), model.updatedAt + 1);
    });
  }
  return { ok: true };
}

const titleOf = (id: string): string => currentRegister().decisions[id]?.title || 'decision';

export const decisionOps = {
  create(input: { title?: string; links?: DecisionLink[]; supersedes?: string } = {}):
    | { ok: true; id: string }
    | { ok: false; error: DecisionError } {
    const id = crypto.randomUUID();
    const out = run('New decision', (r) => core.createDraft(r, { ...input, id, now: Date.now() }));
    return out.ok ? { ok: true, id } : out;
  },
  update: (id: string, patch: Partial<DecisionSections>) =>
    run(`Edit ${titleOf(id)}`, (r) => {
      const d: Decision | undefined = r.decisions[id];
      const unchanged = d && (Object.keys(patch) as (keyof DecisionSections)[]).every((k) => patch[k] === d[k]);
      return unchanged && d.status === 'DRAFT' ? { ok: true, register: r } : core.updateDraft(r, id, patch);
    }),
  link: (id: string, link: DecisionLink) => run(`Link ${titleOf(id)}`, (r) => core.addLink(r, id, link)),
  unlink: (id: string, kind: DecisionLinkKind, targetId: string) =>
    run(`Unlink ${titleOf(id)}`, (r) => core.removeLink(r, id, kind, targetId)),
  attachSnapshot: (id: string, snapshot: DecisionSnapshot) =>
    run(`Attach diagram to ${titleOf(id)}`, (r) => core.attachSnapshot(r, id, snapshot)),
  removeSnapshot: (id: string, diagramId: string) =>
    run(`Remove diagram from ${titleOf(id)}`, (r) => core.removeSnapshot(r, id, diagramId)),
  deleteDraft: (id: string) => run(`Delete ${titleOf(id)}`, (r) => core.deleteDraft(r, id)),
  accept: (id: string, labelOf?: (link: DecisionLink) => string | undefined) =>
    run(`Accept ${titleOf(id)}`, (r) => core.accept(r, id, { now: Date.now(), labelOf })),
};
