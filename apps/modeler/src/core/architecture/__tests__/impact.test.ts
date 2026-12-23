import { describe, expect, it } from 'vitest';
import { impactOf } from '../impact';
import { addElement, addRelation } from '../repository';
import { must, expensesModel } from './fixtures';
import type { ImpactEntry } from '../impact';

const brief = (entries: ImpactEntry[]) => entries.map((e) => `${e.element.id}@${e.distance}`);

describe('impactOf', () => {
  it('follows who uses the element, nearest first', () => {
    const report = impactOf(expensesModel(), 'db');
    // By distance, then name: App móvil, Libro de movimientos; Pantallas, Usuario.
    expect(brief(report.affected)).toEqual(['app@1', 'ledger@1', 'ui@2', 'user@2']);
    expect(report.affected[0].via.id).toBe('r2');
    expect(report.possibly).toEqual([]);
  });

  it('does not follow relations the other way', () => {
    // The app uses notifications, not the reverse.
    expect(brief(impactOf(expensesModel(), 'notif').affected)).toEqual(['app@1', 'user@2']);
    expect(brief(impactOf(expensesModel(), 'user').affected)).toEqual([]);
  });

  it('changes the parts along with the element, and never lists the parts themselves', () => {
    expect(brief(impactOf(expensesModel(), 'app').affected)).toEqual(['user@1']);
    expect(brief(impactOf(expensesModel(), 'expenses').affected)).toEqual(['user@1']);
  });

  it('keeps users of a containing element apart, as possibly affected', () => {
    const report = impactOf(expensesModel(), 'ui');
    expect(report.affected).toEqual([]);
    expect(brief(report.possibly)).toEqual(['user@1']);
    expect(report.possibly[0].via.targetId).toBe('app');
  });

  it('counts the users of the containers of affected parts as possible too', () => {
    // backup -> ledger makes a part of `app` affected, so whoever uses `app` may be.
    const m = must(
      addRelation(expensesModel(), {
        id: 'r7', viewpoint: 'C4', type: 'USES', sourceId: 'notif', targetId: 'expenses', label: 'Abre',
      }),
    ).model;
    const report = impactOf(m, 'ledger');
    expect(brief(report.affected)).toEqual(['ui@1']);
    expect(brief(report.possibly)).toEqual(['notif@1', 'user@1']);
  });

  it('looks at the containers of an affected element, not only of the changed one', () => {
    // `app` uses notifications; backup uses the system that holds `app`.
    const m = must(
      addRelation(expensesModel(), {
        id: 'r8', viewpoint: 'C4', type: 'USES', sourceId: 'backup', targetId: 'expenses', label: 'Lee',
      }),
    ).model;
    expect(brief(impactOf(m, 'notif').possibly)).toEqual(['backup@1']);
  });

  it('never calls the system holding the changed element possibly affected', () => {
    // Another system whose part uses the database, and which the sample system itself calls.
    let m = expensesModel();
    m = must(addElement(m, { id: 'other', viewpoint: 'C4', type: 'SYSTEM', name: 'Otro' })).model;
    m = must(addElement(m, { id: 'job', viewpoint: 'C4', type: 'CONTAINER', name: 'Tarea', parentId: 'other' })).model;
    for (const [id, sourceId, targetId] of [['a', 'job', 'db'], ['b', 'expenses', 'other']]) {
      m = must(addRelation(m, { id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: 'x' })).model;
    }
    const report = impactOf(m, 'db');
    expect(report.affected.map((e) => e.element.id)).toContain('job');
    expect(report.possibly.map((e) => e.element.id)).not.toContain('expenses');
  });

  it('ends on a cycle and on an unknown element', () => {
    const m = must(
      addRelation(expensesModel(), {
        id: 'back', viewpoint: 'C4', type: 'USES', sourceId: 'db', targetId: 'app', label: 'Avisa a',
      }),
    ).model;
    expect(brief(impactOf(m, 'db').affected)).toEqual(['app@1', 'ledger@1', 'ui@2', 'user@2']);
    expect(impactOf(m, 'nope')).toEqual({ affected: [], possibly: [] });
  });
});
