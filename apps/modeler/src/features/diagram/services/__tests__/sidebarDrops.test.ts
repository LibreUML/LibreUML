import { beforeEach, describe, expect, it } from 'vitest';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { standaloneModelOps, ensureLocalModel, getLocalModel } from '../../../../store/standaloneModelOps';
import { dropPackage } from '../packageDrop';
import { dropAsLifeline } from '../lifelineDrop';

const FILE = 'f1';
const view = () =>
  (useVFSStore.getState().project!.nodes[FILE] as VFSFile).content as DiagramView;

function seed(standalone: boolean, diagramType = 'PACKAGE_DIAGRAM') {
  useModelStore.getState().initModel('dm');
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'T', version: '1.0.0', domainModelId: 'dm',
    nodes: {
      [FILE]: {
        id: FILE, name: 'd.luml', type: 'FILE', parentId: null, diagramType,
        extension: '.luml', isExternal: false, standalone,
        content: { diagramId: FILE, nodes: [], edges: [] }, createdAt: 1, updatedAt: 1,
      },
    },
    createdAt: 1, updatedAt: 1,
  } as never);
  if (standalone) ensureLocalModel(FILE);
  const ops = standalone ? standaloneModelOps(FILE) : useModelStore.getState();
  const model = (): SemanticModel => (standalone ? getLocalModel(FILE)! : useModelStore.getState().model!);
  return { ops, model };
}

const drop = (packageFullPath: string) =>
  dropPackage({ activeTabId: FILE, packageFullPath, position: { x: 10, y: 20 } });

describe.each([
  ['project', false],
  ['standalone file', true],
])('dragging from the explorer on a %s', (_name, standalone) => {
  beforeEach(() => undoManager.clear());

  it('places an empty package and takes it off the plain name list', () => {
    const { ops, model } = seed(standalone);
    ops.addPackageName('empty');

    expect(drop('empty')).toEqual({ kind: 'placed' });
    expect(view().nodes).toHaveLength(1);
    expect(model().packageNames).not.toContain('empty');
    expect(drop('empty')).toEqual({ kind: 'already-drawn' });
  });

  it('asks before placing a package that has contents', () => {
    const { ops } = seed(standalone);
    ops.createClass({ name: 'A', packageName: 'shop', attributeIds: [], operationIds: [] });

    expect(drop('shop')).toMatchObject({
      kind: 'ask',
      question: { packageFullPath: 'shop', classCount: 1, subPackageCount: 0, isStandaloneFile: standalone },
    });
    expect(view().nodes).toEqual([]);
  });

  it('nests a sub-package inside its parent when that one is drawn', () => {
    const { ops } = seed(standalone);
    drop('shop');
    ops.addPackageName('shop.sales');
    drop('shop.sales');

    const [parent, child] = view().nodes;
    expect(child.parentPackageId).toBe(parent.id);
  });

  it('turns a class into a lifeline once', () => {
    const { ops, model } = seed(standalone, 'SEQUENCE_DIAGRAM');
    const id = ops.createClass({ name: 'Order', attributeIds: [], operationIds: [] });
    const input = { activeTabId: FILE, elementId: id, canvasX: 300 };

    expect(dropAsLifeline(input)).toBe('created');
    const [lifeline] = Object.values(model().lifelines ?? {});
    expect(lifeline).toMatchObject({ name: 'Order', participantKind: 'CLASS', represents: id });
    expect(view().nodes[0]).toMatchObject({ elementId: lifeline.id, x: 230, y: 0 });

    expect(dropAsLifeline(input)).toEqual({ duplicate: 'Order' });
    expect(view().nodes).toHaveLength(1);
  });

  it('turns an object into a lifeline that stands for it', () => {
    const { ops, model } = seed(standalone, 'SEQUENCE_DIAGRAM');
    const classId = ops.createClass({ name: 'Order', attributeIds: [], operationIds: [] });
    const elementId = ops.createObject({ name: 'first', classifierId: classId });

    expect(dropAsLifeline({ activeTabId: FILE, elementId, canvasX: 0 })).toBe('created');
    expect(Object.values(model().lifelines ?? {})[0]).toMatchObject({ name: 'first', represents: elementId });
    expect(dropAsLifeline({ activeTabId: FILE, elementId, canvasX: 0 })).toEqual({ duplicate: 'first : Order' });
  });

  it('leaves what no lifeline stands for to someone else', () => {
    const { ops, model } = seed(standalone, 'SEQUENCE_DIAGRAM');
    const elementId = ops.createEnum({ name: 'Colour', literals: [] });
    expect(dropAsLifeline({ activeTabId: FILE, elementId, canvasX: 0 })).toBeNull();
    expect(model().lifelines ?? {}).toEqual({});
  });

  it('ignores a class dropped outside a sequence diagram', () => {
    const { ops, model } = seed(standalone);
    const id = ops.createClass({ name: 'Order', attributeIds: [], operationIds: [] });

    expect(dropAsLifeline({ activeTabId: FILE, elementId: id, canvasX: 0 })).toBeNull();
    expect(model().lifelines ?? {}).toEqual({});
  });
});
