/**
 * Architecture repository operations on a SemanticModel, shared by both store
 * surfaces (ADR-0001).
 *
 * The rules live in `core/architecture` and are pure. This file only connects
 * them to the model: it *plans* an operation against the model's two
 * collections without touching it, and hands back either the error or a patch.
 * A surface commits the patch inside its own transaction (`withUndo` on the
 * global store, `updateLocalModel` on a standalone file). A refused operation
 * therefore writes nothing and leaves no undo entry, and a composite one — a
 * system with its containers, components and relations — is one patch, so one
 * undo step.
 */
import {
  addElement,
  addRelation,
  addScenario,
  addStep,
  moveStep,
  removeScenario,
  removeStep,
  updateScenario,
  updateStep,
  moveElement,
  removeElement,
  removeRelation,
  retargetRelation,
  updateElement,
  updateRelation,
  toArchLanguage,
} from '../core/architecture';
import type {
  ArchElement,
  ArchError,
  ArchRelation,
  ArchResult,
  ArchScenario,
  ArchitectureModel,
  ElementPatch,
  NewElement,
  NewRelation,
  NewScenario,
  NewStep,
  RelationPatch,
  ScenarioPatch,
  StepPatch,
} from '../core/architecture';
import i18n from 'i18next';
import type { SemanticModel } from '../core/domain/vfs/vfs.types';

export type ArchElementInput = Omit<NewElement, 'id'>;
export type ArchRelationInput = Omit<NewRelation, 'id'>;
export type ArchScenarioInput = Omit<NewScenario, 'id'>;
export type ArchStepInput = Omit<NewStep, 'id'>;
export type {
  ElementPatch as ArchElementPatch,
  RelationPatch as ArchRelationPatch,
  ScenarioPatch as ArchScenarioPatch,
  StepPatch as ArchStepPatch,
};

/** What a surface returns to its caller. */
export type ArchOpResult<X extends object = Record<never, never>> =
  | ({ ok: true } & X)
  | { ok: false; error: ArchError };

/** The collections an operation writes, as plain data. */
export interface ArchPatch {
  archElements: Record<string, ArchElement>;
  archRelations: Record<string, ArchRelation>;
  archScenarios?: Record<string, ArchScenario>;
}

export type Planned<X extends object = Record<never, never>> =
  | { ok: true; patch: ArchPatch; result: X }
  | { ok: false; error: ArchError };

/** The repository of a model, as the core reads it. */
export function archModelOf(model: SemanticModel): ArchitectureModel {
  return { elements: model.archElements ?? {}, relations: model.archRelations ?? {}, scenarios: model.archScenarios };
}

function plan<X extends object>(
  model: SemanticModel | null | undefined,
  run: (arch: ArchitectureModel) => ArchResult<X>,
): Planned<X> {
  if (!model) return { ok: false, error: { code: 'NOT_FOUND', message: 'No model is open.' } };
  const out = run(archModelOf(model));
  if (!out.ok) return out;
  const { ok: _ok, model: next, ...result } = out;
  void _ok;
  return {
    ok: true,
    patch: { archElements: next.elements, archRelations: next.relations, archScenarios: next.scenarios },
    result: result as unknown as X,
  };
}

/** Writes a planned patch. Call it inside the surface's transaction. */
export function commitArchPatch(model: SemanticModel, patch: ArchPatch): void {
  // Whoever starts a repository writes it in their language.
  const starts = Object.keys(model.archElements ?? {}).length === 0 && Object.keys(patch.archElements).length > 0;
  if (starts && !model.archLanguage) model.archLanguage = toArchLanguage(i18n.language);
  model.archElements = patch.archElements;
  model.archRelations = patch.archRelations;
  // A repository without scenarios is not given an empty collection of them.
  if (patch.archScenarios) model.archScenarios = patch.archScenarios;
  model.updatedAt = Date.now();
}

/** Turns a plan into what the caller sees, once it has been committed. */
export function toArchResult<X extends object>(planned: Planned<X>): ArchOpResult<X> {
  return planned.ok ? { ok: true, ...planned.result } : planned;
}

export const planAddArchElement = (model: SemanticModel | null | undefined, id: string, input: ArchElementInput) =>
  plan(model, (m) => addElement(m, { ...input, id }));

export const planUpdateArchElement = (model: SemanticModel | null | undefined, id: string, patch: ElementPatch) =>
  plan(model, (m) => updateElement(m, id, patch));

export const planMoveArchElement = (model: SemanticModel | null | undefined, id: string, parentId: string | null) =>
  plan(model, (m) => moveElement(m, id, parentId));

export const planRemoveArchElement = (model: SemanticModel | null | undefined, id: string) =>
  plan(model, (m) => removeElement(m, id));

export const planAddArchRelation = (model: SemanticModel | null | undefined, id: string, input: ArchRelationInput) =>
  plan(model, (m) => addRelation(m, { ...input, id }));

export const planUpdateArchRelation = (model: SemanticModel | null | undefined, id: string, patch: RelationPatch) =>
  plan(model, (m) => updateRelation(m, id, patch));

export const planRetargetArchRelation = (
  model: SemanticModel | null | undefined,
  id: string,
  ends: { sourceId?: string; targetId?: string },
) => plan(model, (m) => retargetRelation(m, id, ends));

export const planRemoveArchRelation = (model: SemanticModel | null | undefined, id: string) =>
  plan(model, (m) => removeRelation(m, id));

export const planAddArchScenario = (model: SemanticModel | null | undefined, id: string, input: ArchScenarioInput) =>
  plan(model, (m) => addScenario(m, { ...input, id }));

export const planUpdateArchScenario = (model: SemanticModel | null | undefined, id: string, patch: ScenarioPatch) =>
  plan(model, (m) => updateScenario(m, id, patch));

export const planRemoveArchScenario = (model: SemanticModel | null | undefined, id: string) =>
  plan(model, (m) => removeScenario(m, id));

export const planAddArchStep = (
  model: SemanticModel | null | undefined,
  scenarioId: string,
  id: string,
  input: ArchStepInput,
  at?: number,
) => plan(model, (m) => addStep(m, scenarioId, { ...input, id }, at));

export const planUpdateArchStep = (model: SemanticModel | null | undefined, scenarioId: string, stepId: string, patch: StepPatch) =>
  plan(model, (m) => updateStep(m, scenarioId, stepId, patch));

export const planMoveArchStep = (model: SemanticModel | null | undefined, scenarioId: string, stepId: string, to: number) =>
  plan(model, (m) => moveStep(m, scenarioId, stepId, to));

export const planRemoveArchStep = (
  model: SemanticModel | null | undefined,
  scenarioId: string,
  stepIds: string | readonly string[],
) => plan(model, (m) => removeStep(m, scenarioId, stepIds));
