import { describe, expect, it } from 'vitest';
import { linkKey, listLinkTargets, targetsByKey } from '../linkTargets';
import type { SemanticModel, VFSFile, VFSFolder } from '../../../core/domain/vfs/vfs.types';

const model = {
  classes: { c1: { id: 'c1', name: 'Order' }, c2: { id: 'c2', name: '  ' } },
  actors: { a1: { id: 'a1', name: 'Customer' } },
  archElements: { s: { id: 's', name: 'Gastos' }, p: { id: 'p', name: 'User' } },
  archRelations: {
    r1: { id: 'r1', sourceId: 'p', targetId: 's', label: ' Uses ' },
    r2: { id: 'r2', sourceId: 'p', targetId: 'gone', label: 'x' },
  },
  relations: { u1: { id: 'u1', sourceId: 'a1', targetId: 'c1' } },
} as unknown as SemanticModel;

const file = (id: string, extra: object) =>
  ({ id, type: 'FILE', name: id, diagramType: 'CLASS_DIAGRAM', standalone: false, ...extra }) as unknown as VFSFile;

const files: Record<string, VFSFile | VFSFolder> = {
  d1: file('d1', {}),
  loose: file('loose', { standalone: true }),
  notes: file('notes', { diagramType: 'UNSPECIFIED' }),
  dir: { id: 'dir', type: 'FOLDER', name: 'dir' } as VFSFolder,
};

describe('listLinkTargets', () => {
  const byKey = targetsByKey(listLinkTargets(model, files));

  it('lists named elements, skipping the nameless', () => {
    expect(byKey.get('element:c1')).toMatchObject({ label: 'Order', type: 'classes' });
    expect(byKey.get('element:s')).toMatchObject({ label: 'Gastos', type: 'archElements' });
    expect(byKey.has('element:c2')).toBe(false);
  });

  it('names relations by their ends, and leaves out dangling ones', () => {
    expect(byKey.get('relation:r1')!.label).toBe('User → Gastos: Uses');
    expect(byKey.get('relation:u1')!.label).toBe('Customer → Order');
    expect(byKey.has('relation:r2')).toBe(false);
  });

  it('offers project diagrams only', () => {
    expect([...byKey.keys()].filter((k) => k.startsWith('diagram:'))).toEqual(['diagram:d1']);
  });

  it('copes with nothing open', () => {
    expect(listLinkTargets(null, undefined)).toEqual([]);
    expect(linkKey({ kind: 'element', id: 'x' })).toBe('element:x');
  });
});
