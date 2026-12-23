/**
 * The editor gestures of a dynamic diagram against the real stores, on a file of
 * the project and on a standalone one: each writes one undo step.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useProjectProblems } from '../useProjectProblems';
import {
  addScenarioStep,
  createStepRelation,
  deleteArchLine,
  drawStep,
  editScenarioStep,
  makeDynamicView,
  moveScenarioStep,
  openScenarioDiagram,
  removeScenarioStep,
  scenarioContext,
} from '../controllers/architectureScenarios';
import {
  archDeletionImpact,
  archEdgeLabel,
  quickLinkArch,
  reconcileArchitectureView,
  requestDeleteArchElement,
  separateOpposingLabels,
} from '../controllers/architectureDiagram';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useUiStore } from '../../../../store/uiStore';
import { useToastStore } from '../../../../store/toast.store';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, parentId?: string) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}) });

const model = () =>
  ({
    classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {},
    archElements: {
      user: element('user', 'PERSON', 'User'),
      shop: element('shop', 'SYSTEM', 'Shop'),
      bank: element('bank', 'SYSTEM', 'Bank'),
    },
    archRelations: {
      buys: { id: 'buys', viewpoint: 'C4', type: 'USES', sourceId: 'user', targetId: 'shop', label: 'Buys from' },
    },
    archScenarios: { buy: { id: 'buy', viewpoint: 'C4', name: 'Buy', steps: [] } },
    updatedAt: 1,
  }) as unknown as SemanticModel;

const file = (id: string, standalone: boolean, content: Partial<DiagramView>) =>
  ({
    id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM',
    isExternal: false, standalone, createdAt: 1, updatedAt: 1,
    content: { diagramId: id, nodes: [], edges: [], archViewpoint: 'C4', archLevel: 'DYNAMIC', ...content },
    ...(standalone ? { localModel: model() } : {}),
  }) as unknown as VFSFile;

const view = (id = 'f') => (useVFSStore.getState().project!.nodes[id] as VFSFile).content as DiagramView;
const load = (standalone: boolean, content: Partial<DiagramView> = { archScenarioId: 'buy' }) => {
  undoManager.clear();
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'dm', createdAt: 1, updatedAt: 1,
    nodes: { f: file('f', standalone, content) },
  } as never);
  useModelStore.getState().loadModel(standalone ? ({ ...model(), archElements: {}, archRelations: {}, archScenarios: {} } as SemanticModel) : model());
  useWorkspaceStore.getState().openTab('f');
  useUiStore.getState().closeModals();
  useUiStore.getState().setArchStepPrompt(null);
  useUiStore.getState().clearArchStepLine();
  useToastStore.setState({ message: null } as never);
};

describe.each([
  ['project-backed', false],
  ['standalone', true],
] as const)('gestures on a dynamic diagram (%s)', (_label, standalone) => {
  const current = () =>
    standalone ? (useVFSStore.getState().project!.nodes.f as VFSFile).localModel! : useModelStore.getState().model!;
  const told = () => current().archScenarios!.buy.steps.map((s) => `${s.sourceId}>${s.targetId}:${s.label}`);
  const stepId = (i: number) => current().archScenarios!.buy.steps[i].id;
  const relations = () => Object.values(current().archRelations ?? {}).map((r) => r.label).sort();
  const undo = () => undoManager.undo('f');
  const add = (sourceId: string, targetId: string, label: string) => addScenarioStep('f', { sourceId, targetId, label });
  const two = () => { add('user', 'shop', 'Orders'); add('shop', 'bank', 'Charges'); };

  beforeEach(() => load(standalone));

  it('a drawn line is the next step, one undo takes it, and its text is asked for', () => {
    const id = drawStep('f', 'user', 'shop');
    expect(told()).toEqual(['user>shop:']);
    expect(useUiStore.getState().archStepPrompt).toBe(id);
    undo();
    expect(told()).toEqual([]);
  });

  it('a refused step writes nothing, says why and asks for nothing', () => {
    expect(drawStep('f', 'user', 'nobody')).toBeNull();
    expect(told()).toEqual([]);
    expect(useUiStore.getState().archStepPrompt).toBeNull();
  });

  it('edits the text once, and writing what is there leaves no undo step', () => {
    add('user', 'shop', 'Orders');
    expect(editScenarioStep('f', stepId(0), { label: 'Orders' })).toBe(false);
    expect(editScenarioStep('f', stepId(0), { label: 'Pays' })).toBe(true);
    undo();
    expect(told()).toEqual(['user>shop:Orders']);
    undo();
    expect(told()).toEqual([]);
  });

  it('moves a step within the list only', () => {
    two();
    expect(moveScenarioStep('f', stepId(0), -1)).toBe(false);
    expect(moveScenarioStep('f', stepId(1), 2)).toBe(false);
    expect(moveScenarioStep('f', stepId(0), 0)).toBe(false);
    expect(moveScenarioStep('f', 'nothing', 1)).toBe(false);
    expect(moveScenarioStep('f', stepId(1), 0)).toBe(true);
    expect(told()).toEqual(['shop>bank:Charges', 'user>shop:Orders']);
    undo();
    expect(told()).toEqual(['user>shop:Orders', 'shop>bank:Charges']);
  });

  it('removes one step', () => {
    two();
    removeScenarioStep('f', stepId(0));
    expect(told()).toEqual(['shop>bank:Charges']);
  });

  it('deleting a line takes every step that way, and only those, as one undo step', () => {
    add('user', 'shop', 'Orders');
    add('shop', 'user', 'Confirms');
    add('user', 'shop', 'Pays');
    deleteArchLine('f', 'step:user>shop');
    expect(told()).toEqual(['shop>user:Confirms']);
    expect(relations()).toEqual(['Buys from']);
    undo();
    expect(told()).toEqual(['user>shop:Orders', 'shop>user:Confirms', 'user>shop:Pays']);
  });

  it('deleting a relationship line deletes the relationship; a summary line is refused', () => {
    deleteArchLine('f', 'agg:user>shop');
    expect(relations()).toEqual(['Buys from']);
    deleteArchLine('f', 'rel:buys');
    expect(relations()).toEqual([]);
    undo();
    expect(relations()).toEqual(['Buys from']);
  });

  it('creates the relationship a step lacks, saying what the step says', () => {
    add('shop', 'bank', 'Charges');
    editScenarioStep('f', stepId(0), { technology: 'HTTPS' });
    expect(createStepRelation('f', stepId(0))).toBe(true);
    expect(relations()).toEqual(['Buys from', 'Charges']);
    expect(Object.values(current().archRelations!).find((r) => r.label === 'Charges')).toMatchObject({
      sourceId: 'shop', targetId: 'bank', technology: 'HTTPS',
    });
    expect(createStepRelation('f', 'nothing')).toBe(false);
  });

  it('the quick linker makes the element and the next step, not a relationship', () => {
    load(standalone, { archScenarioId: 'buy', nodes: [{ id: 'vn-shop', elementId: 'shop', x: 0, y: 0 }] });
    const id = quickLinkArch('f', 'vn-shop', 'arch_external_system', 'Mailer', { x: 10, y: 10 });
    expect(Object.values(current().archElements!).map((e) => e.name)).toContain('Mailer');
    expect(current().archScenarios!.buy.steps).toMatchObject([{ id, sourceId: 'shop' }]);
    expect(relations()).toEqual(['Buys from']);
    expect(useUiStore.getState().archStepPrompt).toBe(id);
    expect(useUiStore.getState().activeModal).toBeNull();
    undo();
    expect(told()).toEqual([]);
    expect(Object.values(current().archElements!).map((e) => e.name)).not.toContain('Mailer');
  });

  it('deleting an element that only takes part in a scenario asks first, counting its steps', () => {
    two();
    expect(archDeletionImpact('f', 'bank')).toMatchObject({ steps: 1, parts: 0, relations: 0 });
    requestDeleteArchElement('f', 'bank');
    expect(useUiStore.getState().activeModal).toBe('arch-delete-confirm');
    expect(Object.keys(current().archElements!)).toContain('bank');
  });

  it('a step nothing backs can be gone to and fixed from the problems', () => {
    add('shop', 'bank', 'Charges');
    const { result, rerender } = renderHook(() => useProjectProblems());
    const row = result.current.problems.find((p) => p.fix && p.id.includes('STEP_WITHOUT_RELATION'))!;
    expect(row.diagramId).toBe('f');
    row.open!();
    expect(useUiStore.getState().archStepFocus).toBe(stepId(0));
    row.fix!.run();
    expect(relations()).toEqual(['Buys from', 'Charges']);
    rerender();
    expect(result.current.problems.filter((p) => p.id.includes('STEP_WITHOUT_RELATION'))).toEqual([]);
  });

  it('labels each step on the line, with its technology', () => {
    add('user', 'shop', 'Orders');
    add('user', 'shop', 'Pays');
    editScenarioStep('f', stepId(1), { technology: 'HTTPS' });
    load(standalone, view());
    add('user', 'shop', 'Orders');
    editScenarioStep('f', stepId(0), { technology: 'HTTPS' });
    add('user', 'shop', 'Pays');
    const next = reconcileArchitectureView(view(), current())!;
    expect(next.edges.map((e) => e.relationId)).toEqual(['step:user>shop']);
    expect(archEdgeLabel(current(), ['1. Orders', '2. Pays'], [stepId(0), stepId(1)], 'buy')).toBe('1. Orders [HTTPS]\n2. Pays');
  });
});

describe('the diagram of a scenario', () => {
  const nodes = () => Object.values(useVFSStore.getState().project!.nodes) as VFSFile[];

  it('a new file tells a new scenario named like it, or an existing one', () => {
    load(false, {});
    makeDynamicView('f', 'Return a book');
    const made = view().archScenarioId!;
    expect(view().archLevel).toBe('DYNAMIC');
    expect(useModelStore.getState().model!.archScenarios![made].name).toBe('Return a book');

    load(false, {});
    makeDynamicView('f', 'Anything', 'buy');
    expect(view().archScenarioId).toBe('buy');
    expect(Object.keys(useModelStore.getState().model!.archScenarios!)).toEqual(['buy']);
  });

  it('opens the one that tells it, and creates one only when there is none', () => {
    load(false);
    openScenarioDiagram('buy');
    expect(nodes()).toHaveLength(1);

    load(false, {});
    openScenarioDiagram('buy');
    const created = nodes().find((n) => n.id !== 'f')!;
    expect((created.content as DiagramView).archScenarioId).toBe('buy');
    expect(useWorkspaceStore.getState().activeTabId).toBe(created.id);
    expect(scenarioContext(created.id)?.scenario.name).toBe('Buy');
  });

  it('creates nothing for a scenario that is not there, or from a standalone file', () => {
    load(false, {});
    openScenarioDiagram('nothing');
    expect(nodes()).toHaveLength(1);
    load(true, {});
    openScenarioDiagram('buy');
    expect(nodes()).toHaveLength(1);
  });
});

describe('labels of lines going opposite ways', () => {
  const edge = (source: string, target: string, label: string) => ({ source, target, data: { label } as { label: string; labelShift?: number } });

  it('are moved apart, further when either has several rows', () => {
    const [a, b] = separateOpposingLabels([edge('a', 'b', 'x'), edge('b', 'a', 'y')]);
    expect([a.data.labelShift, b.data.labelShift]).toEqual([-18, 18]);
    const [c, d] = separateOpposingLabels([edge('a', 'b', '1\n2\n3\n4'), edge('b', 'a', 'y')]);
    expect([c.data.labelShift, d.data.labelShift]).toEqual([-32, 32]);
  });

  it('stay put when nothing comes back', () => {
    expect(separateOpposingLabels([edge('a', 'b', 'x')])[0].data.labelShift).toBeUndefined();
  });
});
