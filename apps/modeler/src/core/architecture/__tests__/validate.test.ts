import { describe, expect, it } from 'vitest';
import { canRelate } from '../queries';
import { addRelation } from '../repository';
import { problemsInScope, validateModel } from '../validate';
import { C4_VIEWPOINT } from '../viewpoints/c4';
import type { ArchitectureModel, ProblemCode } from '../types';
import { must, expensesModel } from './fixtures';

const codes = (m: ArchitectureModel) => validateModel(m).map((p) => p.code);

/** A copy of the sample with one thing broken by hand, as an import or old file could. */
function broken(edit: (m: ArchitectureModel) => void): ArchitectureModel {
  const m = structuredClone(expensesModel());
  edit(m);
  return m;
}

/** The sample with every arrow that reaches the app also saying which component it is for. */
function refinedExpenses(): ArchitectureModel {
  let m = expensesModel();
  for (const [id, sourceId, targetId] of [['f1', 'user', 'ui'], ['f3', 'ledger', 'notif'], ['f4', 'ledger', 'backup']]) {
    m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: 'Detalla' })).model;
  }
  return m;
}

const unrefined = (m: ArchitectureModel) =>
  validateModel(m)
    .filter((p) => p.code === 'RELATION_NOT_REFINED')
    .map((p) => p.subjectId);

describe('validateModel', () => {
  it('has nothing to say about a sound model', () => {
    expect(validateModel(refinedExpenses())).toEqual([]);
  });

  it('warns about an arrow that an opened element would not show', () => {
    // The app has components; these three arrows do not say which one.
    expect(unrefined(expensesModel())).toEqual(['r1', 'r3', 'r4']);
    const message = validateModel(expensesModel()).find((p) => p.subjectId === 'r1')!.message;
    expect(message).toBe('"Usuario" → "App móvil" does not show inside "App móvil": say which of its parts is involved.');
  });

  it('is satisfied only by a finer relation in the same direction', () => {
    const reversed = must(
      addRelation(expensesModel(), { id: 'back', viewpoint: 'C4', type: 'USES', sourceId: 'ui', targetId: 'user', label: 'Responde' }),
    ).model;
    expect(unrefined(reversed)).toContain('r1');
    const forward = must(
      addRelation(expensesModel(), { id: 'fine', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'ui', label: 'Toca' }),
    ).model;
    expect(unrefined(forward)).toEqual(['r3', 'r4']);
  });

  it('says nothing about an arrow between elements that have no parts', () => {
    const m = must(
      addRelation(expensesModel(), { id: 'leaf', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'notif', label: 'Lee' }),
    ).model;
    expect(unrefined(m)).not.toContain('leaf');
  });

  it.each<[string, (m: ArchitectureModel) => void, ProblemCode, 'error' | 'warning']>([
    ['a parent that vanished', (m) => { m.elements.app.parentId = 'ghost'; }, 'PARENT_MISSING', 'error'],
    ['a part inside the wrong type', (m) => { m.elements.app.parentId = 'user'; }, 'PARENT_TYPE_NOT_ALLOWED', 'error'],
    ['a container with no parent', (m) => { delete m.elements.app.parentId; }, 'PARENT_TYPE_NOT_ALLOWED', 'error'],
    ['a loop of parents', (m) => { m.elements.expenses.parentId = 'app'; }, 'PARENT_CYCLE', 'error'],
    ['an unknown element type', (m) => { m.elements.app.type = 'WIDGET'; }, 'UNKNOWN_ELEMENT_TYPE', 'error'],
    ['an unknown viewpoint', (m) => { m.elements.app.viewpoint = 'NOPE'; }, 'UNKNOWN_VIEWPOINT', 'error'],
    ['an external type that cannot be', (m) => { m.elements.db.external = true; }, 'EXTERNAL_NOT_ALLOWED', 'error'],
    ['an external system with parts', (m) => { m.elements.notif.external = true; m.elements.app.parentId = 'notif'; }, 'EXTERNAL_HAS_CHILDREN', 'warning'],
    ['a relation to nothing', (m) => { m.relations.r1.targetId = 'ghost'; }, 'RELATION_ENDPOINT_MISSING', 'error'],
    ['a relation to itself', (m) => { m.relations.r1.targetId = 'user'; }, 'RELATION_SELF', 'error'],
    ['an unknown relation type', (m) => { m.relations.r1.type = 'EATS'; }, 'UNKNOWN_RELATION_TYPE', 'error'],
    ['an arrow between a thing and its own part', (m) => { m.relations.r1.sourceId = 'expenses'; m.relations.r1.targetId = 'app'; }, 'RELATION_HIERARCHICAL', 'warning'],
    ['a relation with no verb', (m) => { m.relations.r1.label = '  '; }, 'RELATION_LABEL_MISSING', 'warning'],
  ])('reports %s', (_label, edit, code, severity) => {
    const found = validateModel(broken(edit)).filter((p) => p.code === code);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].severity).toBe(severity);
  });

  it('reports the same arrow drawn twice', () => {
    const m = must(addRelation(expensesModel(), { id: 'dup', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'app', label: 'registra movimientos' })).model;
    const dup = validateModel(m).filter((p) => p.code === 'RELATION_DUPLICATE');
    expect(dup.map((p) => p.subjectId)).toEqual(['dup']);
  });

  it('does not call two unlabeled relations a duplicate', () => {
    let m = expensesModel();
    m = must(addRelation(m, { id: 'a', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'notif', label: '' })).model;
    m = must(addRelation(m, { id: 'b', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'notif', label: '' })).model;
    expect(codes(m)).not.toContain('RELATION_DUPLICATE');
  });

  it('lists errors before warnings', () => {
    const m = broken((x) => { x.relations.r1.label = ''; x.elements.app.parentId = 'ghost'; });
    const severities = validateModel(m).map((p) => p.severity);
    expect(severities).toEqual([...severities].sort((a, b) => (a === 'error' ? -1 : 1) - (b === 'error' ? -1 : 1)));
    expect(severities[0]).toBe('error');
  });

  it('survives a loop of parents without hanging', () => {
    const m = broken((x) => { x.elements.expenses.parentId = 'app'; });
    expect(() => validateModel(m)).not.toThrow();
  });
});

describe('canRelate', () => {
  const m = expensesModel();
  it('is the viewpoint\'s verdict on a pair, for the editor to use while drawing', () => {
    expect(canRelate(C4_VIEWPOINT, 'USES', m.elements.user, m.elements.app)).toBe(true);
    expect(canRelate(C4_VIEWPOINT, 'EATS', m.elements.user, m.elements.app)).toBe(false);
  });
});

describe('problemsInScope', () => {
  it('keeps only what concerns the elements a diagram draws, including lifted relations', () => {
    const m = expensesModel();
    const withBlank = must(addRelation(m, { id: 'blank', viewpoint: 'C4', type: 'USES', sourceId: 'ui', targetId: 'db', label: '' })).model;
    const problems = validateModel(withBlank);
    expect(problems.map((p) => p.subjectId)).toContain('blank');
    // A context diagram draws the system; the blank relation sits inside it (ui, db are within expenses).
    expect(problemsInScope(withBlank, problems, new Set(['expenses'])).map((p) => p.subjectId)).toContain('blank');
    // A diagram that draws only the user and an external does not show it.
    expect(problemsInScope(withBlank, problems, new Set(['user', 'notif'])).map((p) => p.subjectId)).not.toContain('blank');
  });
});
