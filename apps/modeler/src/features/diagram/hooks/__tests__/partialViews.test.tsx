/** Views that are only about some of the elements of their level. */
import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import '../../../../i18n/config';
import i18n from 'i18next';
import {
  createArchElement, deleteArchElement, hideFromDiagram, missingAround, openArchitectureLevel, openPartOfView, placeArchElement,
  reconcileArchitectureView, relatedOnLevel, widenView,
} from '../controllers/architectureDiagram';
import { archPath, archTree, drawnOnWholeLevel } from '../controllers/architectureViews';
import { architectureMenuOptions } from '../architectureMenus';
import { useArchViewNames } from '../useArchViewNames';
import { useProjectProblems } from '../useProjectProblems';
import { buildArchitectureReport } from '../../actions/downloadArchitectureReport';
import { extractDiagramModel } from '../../../../utils/extractDiagramModel';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { undoManager } from '../../../../core/undo/instance';
import type { DiagramView, SemanticModel, VFSFile } from '../../../../core/domain/vfs/vfs.types';

const element = (id: string, type: string, name: string, parentId?: string) =>
  ({ id, viewpoint: 'C4', type, name, ...(parentId ? { parentId } : {}) });
const uses = (id: string, sourceId: string, targetId: string) => ({ id, viewpoint: 'C4', type: 'USES', sourceId, targetId, label: id });

const model = () => ({
  classes: {}, interfaces: {}, enums: {}, packages: {}, relations: {}, attributes: {}, operations: {},
  archElements: Object.fromEntries([
    element('user', 'PERSON', 'User'), element('clerk', 'PERSON', 'Clerk'), element('bank', 'SYSTEM', 'Bank'), element('shop', 'SYSTEM', 'Shop'),
    element('web', 'CONTAINER', 'Web', 'shop'), element('api', 'CONTAINER', 'API', 'shop'),
    element('pay', 'CONTAINER', 'Payments', 'shop'), element('db', 'CONTAINER', 'Database', 'shop'),
    element('prod', 'ENVIRONMENT', 'Production'), element('host', 'DEPLOYMENT_NODE', 'Host', 'prod'),
    element('jvm', 'DEPLOYMENT_NODE', 'JVM', 'host'), element('tomcat', 'DEPLOYMENT_NODE', 'Tomcat', 'jvm'), element('disk', 'INFRA_NODE', 'Disk', 'host'),
  ].map((e) => [e.id, e])),
  archRelations: Object.fromEntries([
    uses('r1', 'user', 'web'), uses('r2', 'web', 'api'), uses('r3', 'api', 'pay'), uses('r4', 'pay', 'bank'),
    uses('r5', 'api', 'db'), uses('r6', 'clerk', 'db'),
  ].map((r) => [r.id, r])),
  updatedAt: 1,
}) as unknown as SemanticModel;

const file = (id: string, content: Partial<DiagramView>, standalone = false) => ({
  id, type: 'FILE', name: id, parentId: null, extension: '.luml', diagramType: 'ARCHITECTURE_DIAGRAM', isExternal: false, standalone,
  createdAt: 1, updatedAt: 1, ...(standalone ? { localModel: model() } : {}),
  content: { diagramId: id, nodes: [], edges: [], archViewpoint: 'C4', ...content },
}) as unknown as VFSFile;

const node = (id: string) => useVFSStore.getState().project!.nodes[id] as VFSFile;
const view = (id: string) => node(id).content as DiagramView;
const drawn = (id: string) => view(id).nodes.map((n) => n.elementId).sort();
const current = () => useModelStore.getState().model!;
/** What the open canvas does after the model changes. */
const settle = (id: string) => {
  const next = reconcileArchitectureView(view(id), current());
  if (next) useVFSStore.getState().updateFileContent(id, next);
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
  const files = [
    file('all', { archLevel: 'CONTAINER', archScopeId: 'shop' }), file('land', { archLevel: 'CONTEXT' }),
    file('ctx', { archLevel: 'SYSTEM_CONTEXT', archScopeId: 'shop' }), file('dep', { archLevel: 'DEPLOYMENT', archScopeId: 'prod' }),
    file('alone', { archLevel: 'CONTAINER', archScopeId: 'shop' }, true),
  ];
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1', domainModelId: 'm', createdAt: 1, updatedAt: 1, nodes: Object.fromEntries(files.map((f) => [f.id, f])),
  } as never);
  useModelStore.getState().loadModel(model());
  files.forEach((f) => settle(f.id));
  useWorkspaceStore.setState({ openTabs: ['all'], activeTabId: 'all' } as never);
});

describe('a view about part of a level', () => {
  it('shows the chosen, whoever outside talks to them and the lines between', () => {
    const before = view('all');
    const id = openPartOfView('all', ['api', 'pay'])!;
    expect(drawn(id)).toEqual(['api', 'bank', 'pay']);
    expect(view(id).edges.map((e) => e.relationId).sort()).toEqual(['rel:r3', 'rel:r4']);
    expect(useWorkspaceStore.getState().activeTabId).toBe(id);
    expect(view('all')).toBe(before);
    // Each box is where it was.
    const at = (of: DiagramView, e: string) => of.nodes.find((n) => n.elementId === e)!;
    expect([at(view(id), 'pay').x, at(view(id), 'pay').y]).toEqual([at(before, 'pay').x, at(before, 'pay').y]);
    expect(at(view(id), 'pay').id).not.toBe(at(before, 'pay').id);
  });

  it('does not take in what is added to the level elsewhere, only what is added to it', () => {
    const id = openPartOfView('all', ['api', 'pay'])!;
    expect(createArchElement('all', 'arch_container', 'Mail', { x: 0, y: 0 })).not.toBeNull();
    settle(id);
    expect(drawn(id)).toEqual(['api', 'bank', 'pay']);
    const queue = createArchElement(id, 'arch_container', 'Queue', { x: 0, y: 0 })!;
    settle(id);
    settle('all');
    expect(drawn(id)).toContain(queue);
    expect(drawn('all')).toContain(queue);
    expect(placeArchElement(id, 'db', { x: 10, y: 10 })).toBe('placed');
    // The clerk talks to the database.
    settle(id);
    expect(drawn(id)).toEqual(expect.arrayContaining(['clerk', 'db']));
  });

  it('an outsider leaves with the line that brought it', () => {
    const id = openPartOfView('all', ['api', 'pay'])!;
    useModelStore.setState((s) => {
      const { r4: _gone, ...archRelations } = s.model!.archRelations!;
      void _gone;
      return { model: { ...s.model!, archRelations } };
    });
    settle(id);
    expect(drawn(id)).toEqual(['api', 'pay']);
  });

  it('can be widened with what connects to a box, in one step', () => {
    const id = openPartOfView('all', ['api'])!;
    expect(drawn(id)).toEqual(['api']);
    expect(missingAround(id, 'api').sort()).toEqual(['db', 'pay', 'web']);
    widenView(id, missingAround(id, 'api'));
    expect(drawn(id)).toEqual(['api', 'bank', 'clerk', 'db', 'pay', 'user', 'web']);
    undoManager.undo(id);
    expect(drawn(id)).toEqual(['api']);
    expect(missingAround('all', 'api')).toEqual([]);
  });

  it('brings back something that had been taken off it', () => {
    const id = openPartOfView('all', ['api', 'pay'])!;
    hideFromDiagram(id, [view(id).nodes.find((n) => n.elementId === 'pay')!.id]);
    expect(drawn(id)).toEqual(['api', 'bank']);
    widenView(id, ['pay']);
    expect(drawn(id)).toEqual(['api', 'bank', 'pay']);
    expect(view(id).archHidden).toEqual({});
  });

  it('works on the landscape, around one system and on a deployment', () => {
    expect(drawn(openPartOfView('land', ['shop', 'bank'])!)).toEqual(['bank', 'shop']);
    // The system it is about stays; of what is around it, only the chosen.
    expect(drawn('ctx')).toEqual(['bank', 'clerk', 'shop', 'user']);
    expect(drawn(openPartOfView('ctx', ['bank'])!)).toEqual(['bank', 'shop']);
    expect(drawn(openPartOfView('ctx', ['shop', 'clerk'])!)).toEqual(['clerk', 'shop']);
    // What holds it and what it holds come with it.
    expect(drawn('dep')).toEqual(['disk', 'host', 'jvm', 'tomcat']);
    expect(drawn(openPartOfView('dep', ['jvm'])!)).toEqual(['host', 'jvm', 'tomcat']);
  });

  it('loses what is deleted from the model', () => {
    const id = openPartOfView('all', ['api', 'pay'])!;
    deleteArchElement(id, 'pay');
    settle(id);
    expect(drawn(id)).toEqual(['api']);
    expect(view(id).archOnly).toEqual(['api']);
  });

  it('is not offered on a file with a model of its own', () => {
    expect(openPartOfView('alone', ['api'])).toBeNull();
  });
});

describe('finding it', () => {
  it('the same part asked for twice is one view, and the level itself is another', () => {
    const id = openPartOfView('all', ['api', 'pay']);
    expect(openPartOfView('all', ['pay', 'api'])).toBe(id);
    openArchitectureLevel('shop', 'CONTAINER');
    expect(useWorkspaceStore.getState().activeTabId).toBe('all');
  });

  it('is named after what it shows until someone names it', () => {
    const id = openPartOfView('all', ['api', 'pay', 'db', 'web'])!;
    expect(node(id).name).toBe('Shop · API, Payments +2');
    expect(view(id).archAutoName).toBe(node(id).name);
    const names = renderHook(() => useArchViewNames());
    useModelStore.setState((s) => ({
      model: { ...s.model!, archElements: { ...s.model!.archElements, api: { ...s.model!.archElements!.api, name: 'Core' } } },
    }));
    names.rerender();
    expect(node(id).name).toBe('Shop · Core, Payments +2');
    useVFSStore.getState().updateNode(id, { name: 'Checkout' });
    names.rerender();
    expect(node(id).name).toBe('Checkout');
    const { nodes } = useVFSStore.getState().project!;
    expect(archTree(nodes, current()).systems.find((s) => s.id === 'shop')!.rows.map((r) => r.label)).toContain('Checkout');
  });

  it('never stands for the whole level, not even when it is the only one left', () => {
    const part = openPartOfView('all', ['api', 'pay'])!;
    const land = openPartOfView('land', ['bank'])!;
    const second = openPartOfView('all', ['web'])!;
    useVFSStore.setState((s) => {
      const { all: _all, land: _land, ...nodes } = s.project!.nodes;
      void _all; void _land;
      return { project: { ...s.project!, nodes } };
    });
    const { nodes } = useVFSStore.getState().project!;
    expect(archPath(nodes, current(), second).map((s) => s.fileId)).toEqual(['ctx', undefined, second]);
    expect(archPath(nodes, current(), 'ctx').map((s) => s.fileId)).toEqual(['ctx']);
    expect(drawnOnWholeLevel(nodes, node(second)).size).toBe(0);
    openArchitectureLevel('shop', 'CONTAINER');
    const now = useWorkspaceStore.getState().activeTabId!;
    expect([part, land, second]).not.toContain(now);
    expect(node(now).name).toBe('Shop · Containers');
  });

  it('is under its system in the tree and below its level in the path', () => {
    const id = openPartOfView('all', ['api', 'pay'])!;
    const { nodes } = useVFSStore.getState().project!;
    const shop = archTree(nodes, current()).systems.find((s) => s.id === 'shop')!;
    expect(shop.rows.map((r) => r.label)).toContain('API, Payments');
    const path = archPath(nodes, current(), id);
    expect(path.map((s) => [s.label, s.fileId, s.current])).toEqual([
      ['land', 'land', false], ['Shop · Context', 'ctx', false], ['Containers', 'all', false], ['API, Payments', id, true],
    ]);
    const land = openPartOfView('land', ['bank'])!;
    expect(archPath(useVFSStore.getState().project!.nodes, current(), land).map((s) => s.fileId)).toEqual(['land', land]);
  });

  it('is offered on the menu of a box, with what connects to it', () => {
    const nothing = () => {};
    const options = (fileId: string, elementId: string) => architectureMenuOptions(
      { type: 'node', id: view(fileId).nodes.find((n) => n.elementId === elementId)!.id },
      { t: i18n.t, fileId, position: { x: 0, y: 0 }, onRemoveNode: nothing, onDeleteNodeFromModel: nothing, onDeleteEdge: nothing, onReverseEdge: nothing },
    );
    const label = 'Separate view of Payments and what connects to it';
    options('all', 'pay').find((o) => o.label === label)!.onClick();
    const id = useWorkspaceStore.getState().activeTabId!;
    expect(relatedOnLevel('all', 'pay').sort()).toEqual(['api', 'bank']);
    expect(drawn(id)).toEqual(['api', 'bank', 'pay']);
    expect(options(id, 'api').map((o) => o.label)).toContain('Bring in 2 that connect to it');
    expect(options('all', 'api').some((o) => o.label.startsWith('Bring in'))).toBe(false);
    expect(options('ctx', 'shop').some((o) => o.label.startsWith('Separate view'))).toBe(false);
    // From part of a level one can go to the whole of it.
    const whole = i18n.t('architecture.open.SYSTEM_CONTEXT');
    expect(options('ctx', 'shop').some((o) => o.label === whole)).toBe(false);
    expect(options(openPartOfView('ctx', ['bank'])!, 'shop').some((o) => o.label === whole)).toBe(true);
  });
});

it('its warnings are not counted twice, unless the whole level does not show them', () => {
  const id = openPartOfView('all', ['api', 'pay'])!;
  const of = () => {
    const { result, unmount } = renderHook(() => useProjectProblems());
    const found = result.current.problems.filter((p) => p.diagramId === id && p.id.includes(':arch:'));
    unmount();
    return found.map((p) => p.message).join(' ');
  };
  expect(of()).toBe('');
  hideFromDiagram('all', [view('all').nodes.find((n) => n.elementId === 'pay')!.id]);
  expect(of()).toContain('Payments');
  expect(of()).not.toContain('API,');
});

it('travels: the report draws only its part and a copy keeps what it is for', () => {
  const id = openPartOfView('all', ['api'])!;
  const report = buildArchitectureReport()!.content;
  const section = report.slice(report.indexOf('Shop · API'));
  expect(section.slice(0, section.indexOf('```', section.indexOf('```') + 3))).not.toContain('Payments');
  widenView(id, ['pay']);
  const out = extractDiagramModel({ ...view(id), nodes: [] }, current());
  expect(Object.keys(out.archElements!)).toEqual(expect.arrayContaining(['api', 'pay', 'shop']));
  const alone = extractDiagramModel({ ...view('land'), nodes: [], edges: [], archOnly: ['clerk'] }, current());
  expect(Object.keys(alone.archElements!)).toContain('clerk');
});
