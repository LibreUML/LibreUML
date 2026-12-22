import { describe, expect, it } from 'vitest';
import { repositoryTree, usageByElement } from '../usage';
import type { RepositoryNode } from '../usage';
import { tarroModel } from './fixtures';
import type { ArchitectureModel } from '../types';

function flatten(nodes: RepositoryNode[]): RepositoryNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children)]);
}

const diagrams = [
  { id: 'ctx', name: 'Contexto', elementIds: ['user', 'tarro', 'notif'] },
  { id: 'cont', name: 'Tarro · Contenedores', elementIds: ['user', 'app', 'db', 'app'] },
];

describe('usageByElement', () => {
  it('lists the diagrams that draw each element, once each, and [] for the unused', () => {
    const usage = usageByElement(tarroModel(), diagrams);
    expect(usage.user.map((d) => d.id)).toEqual(['ctx', 'cont']);
    // `app` is placed twice in one diagram: still one entry.
    expect(usage.app.map((d) => d.id)).toEqual(['cont']);
    expect(usage.ledger).toEqual([]);
  });

  it('ignores a placed element the repository no longer has', () => {
    const usage = usageByElement(tarroModel(), [{ id: 'x', name: 'X', elementIds: ['gone'] }]);
    expect(usage.gone).toBeUndefined();
  });
});

describe('repositoryTree', () => {
  it('nests parts under their parent, roots and siblings by name', () => {
    const tree = repositoryTree(tarroModel(), diagrams);
    expect(tree.map((n) => n.element.id)).toEqual(['backup', 'notif', 'tarro', 'user']);
    const tarro = tree.find((n) => n.element.id === 'tarro')!;
    expect(tarro.children.map((n) => n.element.id)).toEqual(['app', 'db']);
    const app = tarro.children.find((n) => n.element.id === 'app')!;
    expect(app.children.map((n) => n.element.id)).toEqual(['ledger', 'ui']);
  });

  it('counts the relations at each element and where it is drawn', () => {
    const tree = repositoryTree(tarroModel(), diagrams);
    const tarro = tree.find((n) => n.element.id === 'tarro')!;
    const app = tarro.children.find((n) => n.element.id === 'app')!;
    // r1 in, r2 out, r3 out, r4 out.
    expect(app.relationCount).toBe(4);
    expect(app.usedIn.map((d) => d.name)).toEqual(['Tarro · Contenedores']);
    expect(tarro.relationCount).toBe(0);
    expect(tarro.usedIn.map((d) => d.id)).toEqual(['ctx']);
  });

  it('does not double count a relation from an element to itself', () => {
    const m = tarroModel();
    m.relations.self = { id: 'self', viewpoint: 'C4', type: 'USES', sourceId: 'db', targetId: 'db', label: 'x' };
    const db = flatten(repositoryTree(m)).find((n) => n.element.id === 'db')!;
    // r2 in, r6 in, self once.
    expect(db.relationCount).toBe(3);
  });

  it('shows an orphan as a root and survives a parent cycle', () => {
    const m: ArchitectureModel = tarroModel();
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
