import { describe, expect, it } from 'vitest';
import { repositoryTree, usageByElement } from '../usage';
import type { RepositoryNode } from '../usage';
import { expensesModel } from './fixtures';
import type { ArchitectureModel } from '../types';

function flatten(nodes: RepositoryNode[]): RepositoryNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}

const diagrams = [
  { id: 'ctx', name: 'Contexto', elementIds: ['user', 'expenses', 'notif'] },
  { id: 'cont', name: 'Gastos · Contenedores', elementIds: ['user', 'app', 'db', 'app'] },
];

describe('usageByElement', () => {
  it('lists the diagrams that draw each element, once each, and [] for the unused', () => {
    const usage = usageByElement(expensesModel(), diagrams);
    expect(usage.user.map((d) => d.id)).toEqual(['ctx', 'cont']);
    // `app` is placed twice in one diagram: still one entry.
    expect(usage.app.map((d) => d.id)).toEqual(['cont']);
    expect(usage.ledger).toEqual([]);
  });

  it('ignores a placed element the repository no longer has', () => {
    const usage = usageByElement(expensesModel(), [{ id: 'x', name: 'X', elementIds: ['gone'] }]);
    expect(usage.gone).toBeUndefined();
  });
});

describe('repositoryTree', () => {
  it('nests parts under their parent, roots and siblings by name', () => {
    const tree = repositoryTree(expensesModel(), diagrams);
    expect(tree.map((n) => n.element.id)).toEqual(['backup', 'expenses', 'notif', 'user']);
    const expenses = tree.find((n) => n.element.id === 'expenses')!;
    expect(expenses.children.map((n) => n.element.id)).toEqual(['app', 'db']);
    const app = expenses.children.find((n) => n.element.id === 'app')!;
    expect(app.children.map((n) => n.element.id)).toEqual(['ledger', 'ui']);
  });

  it('counts the relations at each element and where it is drawn', () => {
    const tree = repositoryTree(expensesModel(), diagrams);
    const expenses = tree.find((n) => n.element.id === 'expenses')!;
    const app = expenses.children.find((n) => n.element.id === 'app')!;
    // r1 in, r2 out, r3 out, r4 out.
    expect(app.relationCount).toBe(4);
    expect(app.usedIn.map((d) => d.name)).toEqual(['Gastos · Contenedores']);
    expect(expenses.relationCount).toBe(0);
    expect(expenses.usedIn.map((d) => d.id)).toEqual(['ctx']);
  });

  it('does not double count a relation from an element to itself', () => {
    const m = expensesModel();
    m.relations.self = { id: 'self', viewpoint: 'C4', type: 'USES', sourceId: 'db', targetId: 'db', label: 'x' };
    const db = flatten(repositoryTree(m)).find((n) => n.element.id === 'db')!;
    // r2 in, r6 in, self once.
    expect(db.relationCount).toBe(3);
  });

  it('shows an orphan as a root and survives a parent cycle', () => {
    const m: ArchitectureModel = expensesModel();
    m.elements.orphan = { id: 'orphan', viewpoint: 'C4', type: 'CONTAINER', name: 'Orphan', parentId: 'missing' };
    m.elements.a = { id: 'a', viewpoint: 'C4', type: 'SYSTEM', name: 'A', parentId: 'b' };
    m.elements.b = { id: 'b', viewpoint: 'C4', type: 'SYSTEM', name: 'B', parentId: 'a' };
    const ids = flatten(repositoryTree(m)).map((n) => n.element.id);
    expect(ids).toContain('orphan');
    // Every element is reachable exactly once, cycle included.
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(Object.keys(m.elements).length);
  });
});
