/**
 * An actor and the class that stands for it: linked, never merged. Matching
 * names travel over the link, deleting the class undoes it, and namesakes that
 * nobody linked are reported.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import '../../../../i18n/config';
import i18n from 'i18next';
import InlineActorPanel from '../../../../canvas/overlays/InlineActorPanel';
import ActorPropsModal from '../../components/modals/ActorPropsModal';
import { useProjectProblems } from '../useProjectProblems';
import { useModelStore } from '../../../../store/model.store';
import { useVFSStore } from '../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { useUiStore } from '../../../../store/uiStore';
import { undoManager } from '../../../../core/undo/instance';
import { mergeStandaloneModel } from '../../../../utils/mergeStandaloneModel';
import type { SemanticModel } from '../../../../core/domain/vfs/vfs.types';

const actor = (id: string, name: string, classId?: string) => ({ id, kind: 'ACTOR', name, ...(classId ? { classId } : {}) });
const cls = (id: string, name: string) => ({ id, kind: 'CLASS', name, attributeIds: [], operationIds: [] });

const load = (actors: object[], classes: object[] = []) => {
  useVFSStore.getState().loadProject({
    id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'global', createdAt: 1, updatedAt: 1, nodes: {},
  });
  useModelStore.getState().initModel('global');
  useModelStore.setState((s) => ({
    model: {
      ...s.model!,
      actors: Object.fromEntries((actors as { id: string }[]).map((a) => [a.id, a])),
      classes: Object.fromEntries((classes as { id: string }[]).map((c) => [c.id, c])),
    } as unknown as SemanticModel,
  }));
  undoManager.clear();
};

const model = () => useModelStore.getState().model!;
const names = () => [...Object.values(model().actors), ...Object.values(model().classes)].map((e) => e.name);
const ops = () => useModelStore.getState();

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useWorkspaceStore.setState({ openTabs: [], activeTabId: null });
});
afterEach(cleanup);

describe('the link between an actor and its class', () => {
  it('creates the class, named and linked, in one step', () => {
    load([actor('a', 'Customer')]);
    const id = ops().createClassForActor('a')!;
    expect(model().classes[id].name).toBe('Customer');
    expect(model().actors.a.classId).toBe(id);
    undoManager.undo();
    expect(model().classes).toEqual({});
    expect(model().actors.a.classId).toBeUndefined();
  });

  it.each([
    ['the actor', () => ops().updateActor('a', { name: 'Buyer' })],
    ['the class', () => ops().updateClass('c', { name: 'Buyer' })],
  ])('keeps matching names matching when %s is renamed', (_from, rename) => {
    load([actor('a', 'Customer', 'c'), actor('b', 'Customer', 'c'), actor('w', 'Web visitor', 'c')], [cls('c', 'Customer')]);
    rename();
    expect(names()).toEqual(['Buyer', 'Buyer', 'Web visitor', 'Buyer']);
    undoManager.undo();
    expect(names()).toEqual(['Customer', 'Customer', 'Web visitor', 'Customer']);
  });

  it('leaves names that differ on purpose alone', () => {
    load([actor('a', 'Web visitor', 'c')], [cls('c', 'Customer')]);
    ops().updateActor('a', { name: 'Guest' });
    expect(names()).toEqual(['Guest', 'Customer']);
    ops().updateClass('c', { name: 'Account' });
    expect(names()).toEqual(['Guest', 'Account']);
  });

  it('does not rename a class by linking and renaming at once', () => {
    load([actor('a', 'Customer')], [cls('c', 'Customer')]);
    ops().updateActor('a', { name: 'Buyer', classId: 'c' });
    expect(names()).toEqual(['Buyer', 'Customer']);
  });

  it('goes when the class is deleted', () => {
    load([actor('a', 'Customer', 'c')], [cls('c', 'Customer')]);
    ops().deleteClass('c');
    expect(model().actors.a).toEqual(actor('a', 'Customer'));
  });

  it('survives joining a standalone file to the project', () => {
    load([actor('a', 'Customer', 'c')], [cls('c', 'Customer')]);
    let n = 0;
    const { elements, idMap } = mergeStandaloneModel(model(), null, () => `new-${n++}`);
    expect(Object.values(elements.actors!)[0].classId).toBe(idMap.get('c'));
  });
});

describe('choosing the class', () => {
  const picker = () => screen.getByRole('combobox', { name: 'Represented by class' }) as HTMLSelectElement;
  const offered = () => [...picker().options].map((o) => o.textContent);

  it('from the actor panel creates, links and unlinks', () => {
    load([actor('a', 'Customer')], [cls('o', 'Order')]);
    render(<InlineActorPanel elementId="a" onAdvanced={vi.fn()} onClose={vi.fn()} />);
    expect(offered()).toEqual(['None', 'Order', '+ Create class “Customer”']);

    fireEvent.change(picker(), { target: { value: '__new__' } });
    const created = Object.values(model().classes).find((c) => c.name === 'Customer')!;
    expect(model().actors.a.classId).toBe(created.id);
    // There is a class by that name now: offering a second one would split it again.
    expect(offered()).toEqual(['None', 'Customer', 'Order']);

    fireEvent.change(picker(), { target: { value: '' } });
    expect(model().actors.a.classId).toBeUndefined();
  });

  it('from the actor dialog applies on save, as one step', () => {
    load([actor('a', 'Customer')]);
    useUiStore.getState().openActorProps('a');
    render(<ActorPropsModal />);
    fireEvent.change(picker(), { target: { value: '__new__' } });
    expect(model().classes).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(names()).toEqual(['Customer', 'Customer']);
    undoManager.undo();
    expect(model().classes).toEqual({});
  });
});

describe('the Problems panel', () => {
  const namesakes = () => renderHook(() => useProjectProblems()).result.current.problems.filter((p) => p.id.startsWith('namesake:'));

  it('reports an actor and a class with one name, and links them from there', () => {
    load([actor('a', 'customer ')], [cls('c', 'Customer')]);
    const [problem] = namesakes();
    expect(problem.severity).toBe('warning');
    problem.fix!.run();
    expect(model().actors.a.classId).toBe('c');
    expect(namesakes()).toEqual([]);
  });

  it('says nothing about different names or an actor already linked', () => {
    load([actor('a', 'Customer', 'o'), actor('b', 'Visitor')], [cls('c', 'Customer'), cls('o', 'Order')]);
    expect(namesakes()).toEqual([]);
  });
});
