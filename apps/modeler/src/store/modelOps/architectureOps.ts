/**
 * The architecture repository. Each operation is planned first (see
 * architectureModelOps): a refused one writes nothing and returns the reason,
 * and a removal is one undo step however many parts and relations go with it.
 */
import type { ArchLanguage } from '../../core/architecture';
import {
  commitArchPatch,
  toArchResult,
  planAddArchElement,
  planUpdateArchElement,
  planMoveArchElement,
  planRemoveArchElement,
  planAddArchRelation,
  planUpdateArchRelation,
  planRemoveArchRelation,
  planAddArchScenario,
  planUpdateArchScenario,
  planRemoveArchScenario,
  planAddArchStep,
  planUpdateArchStep,
  planMoveArchStep,
  planRemoveArchStep,
  type ArchElementInput,
  type ArchElementPatch,
  type ArchOpResult,
  type ArchRelationInput,
  type ArchRelationPatch,
  type ArchScenarioInput,
  type ArchScenarioPatch,
  type ArchStepInput,
  type ArchStepPatch,
  type Planned,
} from '../architectureModelOps';
import { newId, touch, type OpsContext } from './context';

export function architectureOps({ commit, read }: OpsContext) {
  const run = <X extends object>(label: string, planned: Planned<X>): ArchOpResult<X> => {
    if (planned.ok) commit(label, (model) => commitArchPatch(model, planned.patch));
    return toArchResult(planned);
  };
  const elementName = (id: string) => read()?.archElements?.[id]?.name ?? id;

  return {
    setArchLanguage: (language: ArchLanguage): void => {
      commit('Change Diagram Language', (model) => {
        model.archLanguage = language;
        touch(model);
      });
    },

    addArchElement: (data: ArchElementInput): ArchOpResult<{ id: string }> =>
      run(`Create ${data.name}`, planAddArchElement(read(), newId(), data)),
    updateArchElement: (id: string, patch: ArchElementPatch): ArchOpResult =>
      run(`Update ${elementName(id)}`, planUpdateArchElement(read(), id, patch)),
    moveArchElement: (id: string, parentId: string | null): ArchOpResult =>
      run(`Move ${elementName(id)}`, planMoveArchElement(read(), id, parentId)),
    removeArchElement: (
      id: string,
    ): ArchOpResult<{ removedElementIds: string[]; removedRelationIds: string[]; removedStepCount: number }> =>
      run(`Delete ${elementName(id)}`, planRemoveArchElement(read(), id)),

    addArchRelation: (data: ArchRelationInput): ArchOpResult<{ id: string }> =>
      run(`Relate: ${data.label}`, planAddArchRelation(read(), newId(), data)),
    updateArchRelation: (id: string, patch: ArchRelationPatch): ArchOpResult =>
      run('Edit Relation', planUpdateArchRelation(read(), id, patch)),
    removeArchRelation: (id: string): ArchOpResult =>
      run('Delete Relation', planRemoveArchRelation(read(), id)),

    addArchScenario: (data: ArchScenarioInput): ArchOpResult<{ id: string }> =>
      run(`Create ${data.name}`, planAddArchScenario(read(), newId(), data)),
    updateArchScenario: (id: string, patch: ArchScenarioPatch): ArchOpResult =>
      run('Edit Scenario', planUpdateArchScenario(read(), id, patch)),
    removeArchScenario: (id: string): ArchOpResult =>
      run('Delete Scenario', planRemoveArchScenario(read(), id)),

    addArchStep: (scenarioId: string, data: ArchStepInput, at?: number): ArchOpResult<{ id: string }> =>
      run(`Step: ${data.label}`, planAddArchStep(read(), scenarioId, newId(), data, at)),
    updateArchStep: (scenarioId: string, stepId: string, patch: ArchStepPatch): ArchOpResult =>
      run('Edit Step', planUpdateArchStep(read(), scenarioId, stepId, patch)),
    moveArchStep: (scenarioId: string, stepId: string, to: number): ArchOpResult =>
      run('Move Step', planMoveArchStep(read(), scenarioId, stepId, to)),
    removeArchStep: (scenarioId: string, stepIds: string | readonly string[]): ArchOpResult =>
      run('Delete Step', planRemoveArchStep(read(), scenarioId, stepIds)),
  };
}
