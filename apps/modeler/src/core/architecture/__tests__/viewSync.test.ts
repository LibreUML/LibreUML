import { describe, expect, it } from 'vitest';
import { project } from '../projection';
import { planViewSync } from '../viewSync';
import { expensesModel } from './fixtures';

const context = () => {
  const r = project(expensesModel(), 'C4', 'CONTEXT', null);
  if (!r.ok) throw new Error(r.reason);
  return r.projection;
};

describe('planViewSync', () => {
  it('places everything on an empty diagram, people above, the system in the middle, the outside below', () => {
    const plan = planViewSync(context(), []);
    const at = (id: string) => plan.add.find((a) => a.elementId === id)!;
    expect(plan.add).toHaveLength(4);
    expect(at('user').y).toBe(0);
    expect(at('expenses').y).toBe(210);
    expect(at('notif').y).toBe(420);
    expect(at('backup').y).toBe(420);
    expect(at('notif').x).not.toBe(at('backup').x);
    expect(plan.removeElementIds).toEqual([]);
  });

  it('adds only what is missing, after what is already in the row', () => {
    const plan = planViewSync(context(), [
      { elementId: 'expenses', x: 500, y: 210 },
      { elementId: 'user', x: 500, y: 0 },
    ]);
    expect(plan.add.map((a) => a.elementId).sort()).toEqual(['backup', 'notif']);
    // Nothing was placed in the bottom row, so it starts at 0; the occupied rows are untouched.
    expect(plan.add.every((a) => a.y === 420)).toBe(true);
  });

  it('does not land a new element on one the user arranged', () => {
    const plan = planViewSync(context(), [
      { elementId: 'user', x: 100, y: 0 },
      { elementId: 'expenses', x: 700, y: 210 },
      { elementId: 'notif', x: 50, y: 420 },
    ]);
    const backup = plan.add.find((a) => a.elementId === 'backup')!;
    expect(backup.x).toBeGreaterThanOrEqual(50 + 300);
  });

  it('removes the nodes of elements the projection no longer shows', () => {
    const plan = planViewSync(context(), [
      { elementId: 'user', x: 0, y: 0 },
      { elementId: 'ghost', x: 0, y: 0 },
      { elementId: 'app', x: 0, y: 0 },
    ]);
    expect(plan.removeElementIds).toEqual(['app', 'ghost']);
  });

  it('is a no-op when everything is placed', () => {
    const p = context();
    const placed = [...p.members, ...p.neighbours].map((e, i) => ({ elementId: e.id, x: i * 300, y: 0 }));
    expect(planViewSync(p, placed, p.relations.map((r) => r.key))).toEqual({
      add: [], removeElementIds: [], addEdgeKeys: [], removeEdgeKeys: [],
    });
  });

  it('is deterministic', () => {
    expect(planViewSync(context(), [])).toEqual(planViewSync(context(), []));
  });

  it('adds the edges the projection shows and drops the ones it does not', () => {
    const p = context();
    const keys = p.relations.map((r) => r.key);
    const plan = planViewSync(p, [], ['rel:old', keys[0]]);
    expect(plan.addEdgeKeys).toEqual(keys.slice(1));
    expect(plan.removeEdgeKeys).toEqual(['rel:old']);
  });
});
