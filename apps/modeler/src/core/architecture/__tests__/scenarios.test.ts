import { describe, expect, it } from 'vitest';
import {
  addScenario, addStep, creatableTypes, isSubstantiated, moveStep, parentForNew, problemsInScope,
  project, removeElement, removeScenario, removeStep, scenarioProblems, stepsLostBy, updateScenario, updateStep, validateModel,
} from '..';
import type { ArchResult, ArchitectureModel } from '..';

const element = (id: string, type: string, parentId?: string) => ({ id, viewpoint: 'C4', type, name: id, ...(parentId ? { parentId } : {}) });
const relation = (id: string, sourceId: string, targetId: string) => ({ id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: 'Asks' });

/** A person, a shop with an app and a database, a bank; person → app → db and app → bank. */
const shop = (): ArchitectureModel => ({
  elements: Object.fromEntries(
    [element('buyer', 'PERSON'), element('shop', 'SYSTEM'), element('app', 'CONTAINER', 'shop'), element('db', 'CONTAINER', 'shop'),
      element('checkout', 'COMPONENT', 'app'), element('bank', 'SYSTEM')].map((e) => [e.id, e]),
  ),
  relations: Object.fromEntries([relation('r1', 'buyer', 'app'), relation('r2', 'app', 'db'), relation('r3', 'checkout', 'bank')].map((r) => [r.id, r])),
});

const must = <T extends ArchResult>(result: T): ArchitectureModel => {
  if (!result.ok) throw new Error(result.error.code);
  return result.model;
};
const step = (id: string, sourceId: string, targetId: string, label = id) => ({ id, sourceId, targetId, label });

function story(...steps: ReturnType<typeof step>[]): ArchitectureModel {
  let model = must(addScenario(shop(), { id: 'sc', viewpoint: 'C4', name: 'Buy' }));
  for (const s of steps) model = must(addStep(model, 'sc', s));
  return model;
}
const order = (model: ArchitectureModel) => model.scenarios!.sc.steps.map((s) => s.id);
const basic = () => story(step('s1', 'buyer', 'app'), step('s2', 'app', 'db'), step('s3', 'db', 'app'));

describe('scenario operations', () => {
  it('numbers by position: steps can be inserted, moved and removed', () => {
    let model = basic();
    model = must(addStep(model, 'sc', step('s0', 'buyer', 'app'), 0));
    expect(order(model)).toEqual(['s0', 's1', 's2', 's3']);
    model = must(moveStep(model, 'sc', 's3', 1));
    expect(order(model)).toEqual(['s0', 's3', 's1', 's2']);
    model = must(moveStep(model, 'sc', 's0', 99));
    expect(order(model)).toEqual(['s3', 's1', 's2', 's0']);
    model = must(moveStep(model, 'sc', 's0', -1));
    expect(order(model)).toEqual(['s0', 's3', 's1', 's2']);
    model = must(removeStep(model, 'sc', 's1'));
    expect(order(model)).toEqual(['s0', 's3', 's2']);
  });

  it('edits a scenario and a step, dropping what is set to nothing', () => {
    let model = must(updateScenario(basic(), 'sc', { name: 'Pay', description: 'Card', traces: ['u'] }));
    model = must(updateScenario(model, 'sc', { description: undefined }));
    expect(model.scenarios!.sc).toMatchObject({ name: 'Pay', traces: ['u'] });
    expect(model.scenarios!.sc).not.toHaveProperty('description');
    model = must(updateStep(model, 'sc', 's1', { label: 'Orders', technology: 'HTTPS', sourceId: 'bank' }));
    expect(model.scenarios!.sc.steps[0]).toEqual({ id: 's1', sourceId: 'bank', targetId: 'app', label: 'Orders', technology: 'HTTPS' });
    expect(must(removeScenario(model, 'sc')).scenarios).toEqual({});
  });

  it('refuses what would leave the story unreadable, and changes nothing', () => {
    const model = basic();
    const code = (r: ArchResult) => (r.ok ? 'ok' : r.error.code);
    expect(code(addStep(model, 'sc', step('x', 'app', 'ghost')))).toBe('ENDPOINT_NOT_FOUND');
    expect(code(addStep(model, 'sc', step('x', 'app', 'app')))).toBe('SELF_RELATION');
    expect(code(addStep(model, 'sc', step('s1', 'app', 'db')))).toBe('DUPLICATE_ID');
    expect(code(addStep(model, 'nope', step('x', 'app', 'db')))).toBe('NOT_FOUND');
    expect(code(updateStep(model, 'sc', 's1', { targetId: 'buyer' }))).toBe('SELF_RELATION');
    expect(code(moveStep(model, 'sc', 'x', 0))).toBe('NOT_FOUND');
    expect(code(removeStep(model, 'sc', 'x'))).toBe('NOT_FOUND');
    expect(code(addScenario(model, { id: 'sc', viewpoint: 'C4', name: 'Again' }))).toBe('DUPLICATE_ID');
    expect(code(addScenario(model, { id: 'n', viewpoint: 'X', name: 'N' }))).toBe('UNKNOWN_VIEWPOINT');
    expect(order(model)).toEqual(['s1', 's2', 's3']);
  });

  it('loses the steps of a removed element and of its parts, in the same operation', () => {
    const model = story(step('s1', 'buyer', 'app'), step('s2', 'checkout', 'bank'), step('s3', 'buyer', 'bank'));
    expect(stepsLostBy(model, 'app')).toBe(2);
    const out = removeElement(model, 'app');
    expect(out.ok && out.removedStepCount).toBe(2);
    expect(order(must(out))).toEqual(['s3']);
    expect(stepsLostBy(model, 'db')).toBe(0);
  });

  it('keeps the scenarios through unrelated removals', () => {
    const model = basic();
    expect(must(removeElement(model, 'bank')).scenarios).toBe(model.scenarios);
  });

  it('stays small: twenty steps under five kilobytes', () => {
    const id = () => crypto.randomUUID();
    const steps = Array.from({ length: 20 }, () => ({ id: id(), sourceId: id(), targetId: id(), label: 'Asks for the order' }));
    expect(JSON.stringify({ id: id(), viewpoint: 'C4', name: 'A scenario', steps }).length).toBeLessThan(5000);
  });
});

describe('a dynamic view', () => {
  const view = (model: ArchitectureModel, options: object = {}) => {
    const out = project(model, 'C4', 'DYNAMIC', null, undefined, { scenarioId: 'sc', ...options });
    if (!out.ok) throw new Error(out.reason);
    return out.projection;
  };

  it('draws who takes part, one line each way, saying its numbered steps', () => {
    const model = story(step('a', 'buyer', 'app', 'Orders'), step('b', 'app', 'db', 'Saves'), step('c', 'db', 'app', ''), step('d', 'buyer', 'app', 'Pays'));
    const p = view(model);
    expect(p.members.map((e) => e.id)).toEqual(['buyer', 'app', 'db']);
    expect(p.relations.map((r) => [r.key, r.labels, r.relationIds])).toEqual([
      ['step:buyer>app', ['1. Orders', '4. Pays'], ['a', 'd']],
      ['step:app>db', ['2. Saves'], ['b']],
      ['step:db>app', ['3.'], ['c']],
    ]);
  });

  it('keeps who was placed by hand and leaves out who was taken off, with their lines', () => {
    const model = basic();
    expect(view(model, { pinned: ['bank', 'ghost'] }).members.map((e) => e.id)).toEqual(['buyer', 'app', 'db', 'bank']);
    const without = view(model, { hidden: ['db'] });
    expect(without.members.map((e) => e.id)).toEqual(['buyer', 'app']);
    expect(without.relations.map((r) => r.key)).toEqual(['step:buyer>app']);
  });

  it('says so when its scenario is not there', () => {
    expect(project(shop(), 'C4', 'DYNAMIC', null, undefined, { scenarioId: 'gone' })).toEqual({ ok: false, reason: 'SCENARIO_NOT_FOUND' });
    expect(project(shop(), 'C4', 'DYNAMIC', null)).toEqual({ ok: false, reason: 'SCENARIO_NOT_FOUND' });
  });

  it('creates only people and systems, and shows parts that exist', () => {
    expect(creatableTypes('C4', 'DYNAMIC')).toEqual(['PERSON', 'SYSTEM']);
    expect(parentForNew('C4', 'DYNAMIC', null, 'SYSTEM')).toBeNull();
    expect(parentForNew('C4', 'DYNAMIC', null, 'CONTAINER')).toBeUndefined();
    expect(creatableTypes('C4', 'CONTAINER')).toContain('CONTAINER');
  });
});

describe('scenario problems', () => {
  const codes = (model: ArchitectureModel) => scenarioProblems(model).map((p) => `${p.code}:${p.stepId}`);

  it('asks for a relation between the ends or their parts, either way round', () => {
    const model = shop();
    expect(isSubstantiated(model, { sourceId: 'app', targetId: 'bank' })).toBe(true); // through `checkout`
    expect(isSubstantiated(model, { sourceId: 'bank', targetId: 'app' })).toBe(true); // the answer
    expect(isSubstantiated(model, { sourceId: 'shop', targetId: 'bank' })).toBe(true);
    expect(isSubstantiated(model, { sourceId: 'db', targetId: 'bank' })).toBe(false);
    expect(codes(story(step('s', 'db', 'bank')))).toEqual(['STEP_WITHOUT_RELATION:s']);
    expect(codes(basic())).toEqual([]);
  });

  it('reports a silent step, a damaged one and a repeated identity, without hanging', () => {
    const model = basic();
    model.scenarios!.sc.steps = [step('s1', 'buyer', 'app', ' '), step('s1', 'buyer', 'app'), step('s2', 'app', 'ghost')];
    expect(codes(model)).toEqual(['STEP_LABEL_MISSING:s1', 'STEP_ID_DUPLICATE:s1', 'STEP_ENDPOINT_MISSING:s2']);
    expect(scenarioProblems(model)[2].params).toEqual({ scenario: 'Buy', number: '3' });
  });

  it('warns when something and what holds it both act', () => {
    const model = story(step('a', 'buyer', 'app'), step('b', 'checkout', 'bank'));
    expect(codes(model)).toEqual(['SCENARIO_LINEAGE:checkout']);
  });

  it('is part of validating the model, and shows only on the diagram that tells that story', () => {
    const model = story(step('s', 'db', 'bank'));
    const problems = validateModel(model).filter((p) => p.code === 'STEP_WITHOUT_RELATION');
    expect(problems).toHaveLength(1);
    expect(problemsInScope(model, problems, new Set(['db', 'bank']), 'sc')).toEqual(problems);
    expect(problemsInScope(model, problems, new Set(['db', 'bank']))).toEqual([]);
  });
});
