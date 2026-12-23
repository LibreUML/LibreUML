/**
 * Architecture palette tools, across BOTH store surfaces: the project-backed
 * model draft and the standalone local model. Same assertions on each, so a
 * behaviour that holds on only one fails here and not in the app.
 */
import { describe, it, expect } from 'vitest';
import { VFS_DROP_CONFIG } from '../useKonvaDnD';
import type { SemanticModel } from '../../../core/domain/vfs/vfs.types';

const emptyModel = (): SemanticModel => ({
  id: 'm', name: 'M', version: '1.0.0', packages: {}, classes: {}, interfaces: {}, enums: {}, dataTypes: {},
  attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
  components: {}, nodes: {}, artifacts: {}, relations: {}, createdAt: 0, updatedAt: 0,
}) as SemanticModel;

const surfaces = {
  'project model': (tool: 'arch_person' | 'arch_system' | 'arch_external_system', m: SemanticModel, id: string, name: string) =>
    VFS_DROP_CONFIG[tool]!.applyToModelDraft(m, id, name),
  'standalone model': (tool: 'arch_person' | 'arch_system' | 'arch_external_system', m: SemanticModel, id: string, name: string) =>
    VFS_DROP_CONFIG[tool]!.applyToLocalModelDraft(m, id, name),
};

describe.each(Object.entries(surfaces))('architecture drop config (%s)', (_label, apply) => {
  it('drops a person, a system and an external system as C4 elements', () => {
    const m = emptyModel();
    apply('arch_person', m, 'p', 'Usuario');
    apply('arch_system', m, 's', 'Gastos');
    apply('arch_external_system', m, 'x', 'Banco');
    expect(m.archElements!.p).toMatchObject({ viewpoint: 'C4', type: 'PERSON', name: 'Usuario' });
    expect(m.archElements!.s).toMatchObject({ type: 'SYSTEM', name: 'Gastos' });
    expect(m.archElements!.s.external).toBeFalsy();
    expect(m.archElements!.x).toMatchObject({ type: 'SYSTEM', external: true });
  });

  it('numbers default names per kind so two drops never share a name', () => {
    const m = emptyModel();
    const cfg = VFS_DROP_CONFIG.arch_person!;
    const first = cfg.getNextName(m);
    apply('arch_person', m, 'a', first);
    expect(first).toBe('Person 1');
    expect(cfg.getNextName(m)).toBe('Person 2');
  });
});
