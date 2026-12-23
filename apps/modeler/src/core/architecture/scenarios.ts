/**
 * Dynamic scenarios: who says what to whom, in order, to get one thing done.
 *
 * A scenario belongs to the repository, not to a diagram, so it can be traced,
 * checked against the static relations and written into the report. A step is
 * numbered by where it sits in the list, which leaves no gaps and no repeats to
 * keep by hand. A step does not point at a relation: it is checked against them
 * (an answer travels the other way, and editing relations would drag steps).
 *
 * Operations return a new model or an error, like those of `repository`.
 */
import { ancestorsOf, descendantsOf } from './queries';
import { getViewpoint } from './viewpoints';
import type { ViewpointLookup } from './repository';
import type { ArchError, ArchErrorCode, ArchProblem, ArchResult, ArchScenario, ArchStep, ArchitectureModel } from './types';

export interface NewScenario {
  id: string;
  viewpoint: string;
  name: string;
  description?: string;
}

export interface ScenarioPatch {
  name?: string;
  description?: string;
  traces?: string[];
}

export type NewStep = ArchStep;
export type StepPatch = Partial<Omit<ArchStep, 'id'>>;

function fail(code: ArchErrorCode, message: string): { ok: false; error: ArchError } {
  return { ok: false, error: { code, message } };
}

const scenariosOf = (model: ArchitectureModel) => model.scenarios ?? {};

function withScenario(model: ArchitectureModel, scenario: ArchScenario): ArchitectureModel {
  return { ...model, scenarios: { ...scenariosOf(model), [scenario.id]: scenario } };
}

/** `value === undefined` removes the key, as in the element and relation patches. */
function patched<T extends object>(current: T, patch: object): T {
  const next = { ...current } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next as T;
}

export function addScenario(
  model: ArchitectureModel,
  input: NewScenario,
  lookup: ViewpointLookup = getViewpoint,
): ArchResult<{ id: string }> {
  if (model.elements[input.id] || model.relations[input.id] || scenariosOf(model)[input.id]) {
    return fail('DUPLICATE_ID', `Id "${input.id}" is already in use.`);
  }
  if (!lookup(input.viewpoint)) return fail('UNKNOWN_VIEWPOINT', `Unknown viewpoint "${input.viewpoint}".`);
  return { ok: true, id: input.id, model: withScenario(model, { ...input, steps: [] }) };
}

export function updateScenario(model: ArchitectureModel, id: string, patch: ScenarioPatch): ArchResult {
  const current = scenariosOf(model)[id];
  if (!current) return fail('NOT_FOUND', `Scenario "${id}" does not exist.`);
  return { ok: true, model: withScenario(model, patched(current, patch)) };
}

export function removeScenario(model: ArchitectureModel, id: string): ArchResult {
  if (!scenariosOf(model)[id]) return fail('NOT_FOUND', `Scenario "${id}" does not exist.`);
  const scenarios = Object.fromEntries(Object.entries(scenariosOf(model)).filter(([k]) => k !== id));
  return { ok: true, model: { ...model, scenarios } };
}

/** Both ends of a step exist, differ and speak the scenario's viewpoint. */
function checkEnds(model: ArchitectureModel, scenario: ArchScenario, step: Pick<ArchStep, 'sourceId' | 'targetId'>) {
  const source = model.elements[step.sourceId];
  const target = model.elements[step.targetId];
  if (!source || !target) return fail('ENDPOINT_NOT_FOUND', 'Both ends of a step must exist.');
  if (source.id === target.id) return fail('SELF_RELATION', 'A step needs two different elements.');
  if (source.viewpoint !== scenario.viewpoint || target.viewpoint !== scenario.viewpoint) {
    return fail('VIEWPOINT_MISMATCH', 'Both ends must belong to the scenario\'s viewpoint.');
  }
  return null;
}

/** Adds a step at the end, or before the step now in position `at`. */
export function addStep(model: ArchitectureModel, scenarioId: string, step: NewStep, at?: number): ArchResult<{ id: string }> {
  const scenario = scenariosOf(model)[scenarioId];
  if (!scenario) return fail('NOT_FOUND', `Scenario "${scenarioId}" does not exist.`);
  if (scenario.steps.some((s) => s.id === step.id)) return fail('DUPLICATE_ID', `Id "${step.id}" is already in use.`);
  const bad = checkEnds(model, scenario, step);
  if (bad) return bad;
  const steps = [...scenario.steps];
  steps.splice(at ?? steps.length, 0, { ...step });
  return { ok: true, id: step.id, model: withScenario(model, { ...scenario, steps }) };
}

export function updateStep(model: ArchitectureModel, scenarioId: string, stepId: string, patch: StepPatch): ArchResult {
  const scenario = scenariosOf(model)[scenarioId];
  const current = scenario?.steps.find((s) => s.id === stepId);
  if (!scenario || !current) return fail('NOT_FOUND', `Step "${stepId}" does not exist.`);
  const next = patched(current, patch);
  const bad = checkEnds(model, scenario, next);
  if (bad) return bad;
  return { ok: true, model: withScenario(model, { ...scenario, steps: scenario.steps.map((s) => (s.id === stepId ? next : s)) }) };
}

/** Puts a step in another position; the others keep their order around it. */
export function moveStep(model: ArchitectureModel, scenarioId: string, stepId: string, to: number): ArchResult {
  const scenario = scenariosOf(model)[scenarioId];
  const from = scenario?.steps.findIndex((s) => s.id === stepId) ?? -1;
  if (!scenario || from < 0) return fail('NOT_FOUND', `Step "${stepId}" does not exist.`);
  const steps = [...scenario.steps];
  const [step] = steps.splice(from, 1);
  steps.splice(Math.max(0, Math.min(to, steps.length)), 0, step);
  return { ok: true, model: withScenario(model, { ...scenario, steps }) };
}

/** Removes one step, or several as one operation. */
export function removeStep(model: ArchitectureModel, scenarioId: string, stepIds: string | readonly string[]): ArchResult {
  const scenario = scenariosOf(model)[scenarioId];
  const gone = new Set(typeof stepIds === 'string' ? [stepIds] : stepIds);
  const steps = scenario?.steps.filter((s) => !gone.has(s.id));
  if (!scenario || !steps || steps.length === scenario.steps.length) return fail('NOT_FOUND', 'No such step.');
  return { ok: true, model: withScenario(model, { ...scenario, steps }) };
}

/**
 * The scenarios without the steps that name any of `gone`, and how many steps
 * went. Scenarios nothing was taken from are returned as they were.
 */
export function withoutStepsOf(
  scenarios: Record<string, ArchScenario> | undefined,
  gone: ReadonlySet<string>,
): { scenarios: Record<string, ArchScenario> | undefined; removed: number } {
  if (!scenarios) return { scenarios, removed: 0 };
  let removed = 0;
  const next = Object.fromEntries(
    Object.entries(scenarios).map(([id, scenario]) => {
      const steps = scenario.steps.filter((s) => !gone.has(s.sourceId) && !gone.has(s.targetId));
      removed += scenario.steps.length - steps.length;
      return [id, steps.length === scenario.steps.length ? scenario : { ...scenario, steps }];
    }),
  );
  return { scenarios: removed > 0 ? next : scenarios, removed };
}

/** Steps that name any of these elements, for a confirmation message. */
export function stepsLostBy(model: ArchitectureModel, id: string): number {
  const gone = new Set([id, ...descendantsOf(model, id).map((d) => d.id)]);
  return withoutStepsOf(model.scenarios, gone).removed;
}

/** The elements a scenario involves that still exist, in order of appearance. */
export function participantsOf(model: ArchitectureModel, scenario: ArchScenario): string[] {
  const ids = scenario.steps.flatMap((s) => [s.sourceId, s.targetId]);
  return [...new Set(ids)].filter((id) => !!model.elements[id]);
}

/** Whether some static relation joins the two ends of a step, or their parts, either way round. */
export function isSubstantiated(model: ArchitectureModel, step: Pick<ArchStep, 'sourceId' | 'targetId'>): boolean {
  const within = (id: string) => new Set([id, ...descendantsOf(model, id).map((e) => e.id)]);
  const source = within(step.sourceId);
  const target = within(step.targetId);
  return Object.values(model.relations).some(
    (r) => (source.has(r.sourceId) && target.has(r.targetId)) || (target.has(r.sourceId) && source.has(r.targetId)),
  );
}

export function scenarioProblems(model: ArchitectureModel): ArchProblem[] {
  const problems: ArchProblem[] = [];
  for (const scenario of Object.values(scenariosOf(model))) {
    const at = { subjectId: scenario.id };
    const seen = new Set<string>();

    scenario.steps.forEach((step, index) => {
      const number = String(index + 1);
      const where = { ...at, stepId: step.id };
      if (seen.has(step.id)) {
        problems.push({ ...where, code: 'STEP_ID_DUPLICATE', severity: 'error', params: { scenario: scenario.name, number }, message: `Step ${number} of "${scenario.name}" repeats the identity of another.` });
      }
      seen.add(step.id);

      const source = model.elements[step.sourceId];
      const target = model.elements[step.targetId];
      if (!source || !target || source === target) {
        problems.push({ ...where, code: 'STEP_ENDPOINT_MISSING', severity: 'error', params: { scenario: scenario.name, number }, message: `Step ${number} of "${scenario.name}" does not join two elements that exist.` });
        return;
      }
      const params = { scenario: scenario.name, number, from: source.name, to: target.name };
      if (step.label.trim() === '') {
        problems.push({ ...where, code: 'STEP_LABEL_MISSING', severity: 'warning', params, message: `Step ${number} of "${scenario.name}" does not say what happens.` });
      }
      if (!isSubstantiated(model, step)) {
        problems.push({ ...where, code: 'STEP_WITHOUT_RELATION', severity: 'warning', params, message: `Step ${number} of "${scenario.name}": nothing relates "${source.name}" and "${target.name}".` });
      }
    });

    // An element and something that holds it cannot both be actors of one story.
    const participants = new Set(participantsOf(model, scenario));
    for (const id of participants) {
      const holder = ancestorsOf(model, id).find((a) => participants.has(a.id));
      if (holder) {
        const params = { scenario: scenario.name, from: model.elements[id].name, to: holder.name };
        problems.push({ ...at, stepId: id, code: 'SCENARIO_LINEAGE', severity: 'warning', params, message: `"${scenario.name}" involves both "${params.from}" and "${params.to}", which contains it.` });
      }
    }
  }
  return problems;
}
