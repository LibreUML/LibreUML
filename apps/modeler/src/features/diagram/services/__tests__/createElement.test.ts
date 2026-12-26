import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { createModelElement, type CreatableKind } from '../createElement';

const FILE = 'f1';

const CASES: [CreatableKind, keyof SemanticModel, string, string][] = [
  ['CLASS', 'classes', 'Class 1', 'Class 2'],
  ['ABSTRACT_CLASS', 'classes', 'Abstract 1', 'Abstract 2'],
  ['INTERFACE', 'interfaces', 'Interface 1', 'Interface 2'],
  ['ENUM', 'enums', 'Enum 1', 'Enum 2'],
  ['ACTOR', 'actors', 'Actor 1', 'Actor 2'],
  ['USE_CASE', 'useCases', 'UseCase 1', 'UseCase 2'],
  ['SYSTEM_BOUNDARY', 'systemBoundaries', 'System 1', 'System 2'],
  ['UC_MODULE', 'ucModules', 'Module 1', 'Module 2'],
  ['DOMAIN_ENTITY', 'domainEntities', 'Entity 1', 'Entity 2'],
  ['ER_ENTITY', 'erEntities', 'Entity 1', 'Entity 2'],
  ['ER_RELATIONSHIP', 'erRelationships', 'Relationship 1', 'Relationship 2'],
];

describe.each([
  ['project', false],
  ['standalone file', true],
])('createModelElement on a %s', (_name, standalone) => {
  const scope = standalone ? FILE : 'global';
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  const ops = () => (standalone ? standaloneModelOps(FILE) : useModelStore.getState());

  beforeEach(() => {
    useModelStore.getState().initModel('dm');
    useVFSStore.getState().loadProject({
      id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
      nodes: {
        [FILE]: {
          id: FILE, name: 'd.luml', type: 'FILE', parentId: null, diagramType: 'CLASS_DIAGRAM',
          extension: '.luml', isExternal: false, standalone,
          content: { diagramId: FILE, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
        },
      },
      createdAt: 1, updatedAt: 1,
    } as never);
    if (standalone) ensureLocalModel(FILE);
    undoManager.clear();
  });

  it.each(CASES)('numbers each new %s after the last one, one undo step each', (kind, collection, first, second) => {
    const nameOf = (id: string) => (model()[collection] as Record<string, { name: string }>)[id].name;

    expect(nameOf(createModelElement(kind, ops(), model()))).toBe(first);
    expect(nameOf(createModelElement(kind, ops(), model()))).toBe(second);
    expect(undoManager.getUndoStack(scope)).toHaveLength(2);
  });

  it('marks the classifiers of a file brought from outside', () => {
    const id = createModelElement('CLASS', ops(), model(), true);
    expect(model().classes[id].isExternal).toBe(true);
  });
});
