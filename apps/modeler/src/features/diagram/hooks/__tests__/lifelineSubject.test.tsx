/**
 * A lifeline drawn from the palette can be told what it stands for, and can be
 * told otherwise later, without leaving calls pointing at the old subject.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../../../i18n/config';
import i18n from 'i18next';
import LifelinePropertiesModal from '../../components/modals/LifelinePropertiesModal';
import { useModelStore } from '../../../../store/model.store';
import { useUiStore } from '../../../../store/uiStore';
import { useWorkspaceStore } from '../../../../store/workspace.store';
import { unlinkedCalls } from '../../../../store/modelOps/operationLink';
import { removeElement } from '../../../../store/modelOps/removeElement';
import { undoManager } from '../../../../core/undo/instance';
import type { SemanticModel } from '../../../../core/domain/vfs/vfs.types';

const cls = (id: string, name: string, operationIds: string[] = []) =>
  ({ id, kind: 'CLASS', name, attributeIds: [], operationIds });

const load = (lifeline: object) => {
  useModelStore.getState().initModel('global');
  useModelStore.setState((state) => ({
    model: {
      ...state.model!,
      classes: { o: cls('o', 'Order', ['pay']), c: cls('c', 'Cart') },
      interfaces: { i: { id: 'i', kind: 'INTERFACE', name: 'Payable', operationIds: ['pay'] } },
      actors: { a: { id: 'a', kind: 'ACTOR', name: 'Buyer' } },
      objectInstances: { x: { id: 'x', kind: 'OBJECT_INSTANCE', name: 'first', classifierId: 'o', slots: {} } },
      lifelines: { l: { id: 'l', kind: 'LIFELINE', participantKind: 'ANONYMOUS', ...lifeline } },
      messages: { m: { id: 'm', kind: 'MESSAGE', name: 'pay', targetLifelineId: 'l', operationId: 'pay' } },
    } as unknown as SemanticModel,
  }));
  undoManager.clear();
};

const model = () => useModelStore.getState().model!;
const lifeline = () => model().lifelines!.l;
const set = (subject: string | undefined) => useModelStore.getState().setLifelineSubject('l', subject);

beforeEach(async () => {
  await i18n.changeLanguage('en');
  useWorkspaceStore.setState({ openTabs: [], activeTabId: null });
});
afterEach(cleanup);

describe('the subject of a lifeline', () => {
  it.each([['o', 'CLASS', 'Order'], ['x', 'OBJECT', 'first'], ['i', 'INTERFACE', 'Payable'], ['a', 'ACTOR', 'Buyer']])(
    'takes the kind and name of %s in place of a handed-out name',
    (subject, kind, name) => {
      load({ name: 'Lifeline 2', alias: 'Lifeline 2' });
      set(subject);
      expect(lifeline()).toMatchObject({ represents: subject, participantKind: kind, name });
      expect(lifeline().alias).toBeUndefined();
    },
  );

  it('keeps a name its author gave it', () => {
    load({ name: 'current', alias: 'current' });
    set('o');
    expect(lifeline().alias).toBe('current');
  });

  it('drops the calls the new subject cannot take, in one step', () => {
    load({ name: 'Order', represents: 'o', participantKind: 'CLASS' });
    set('c');
    expect(model().messages!.m.operationId).toBeUndefined();
    undoManager.undo();
    expect([lifeline().represents, model().messages!.m.operationId]).toEqual(['o', 'pay']);
    set('i');
    expect(model().messages!.m.operationId).toBe('pay');
  });

  it('takes the calls of the class of its object, and follows it to another', () => {
    load({ name: 'Order', represents: 'o', participantKind: 'CLASS' });
    set('x');
    expect(model().messages!.m.operationId).toBe('pay');
    useModelStore.getState().updateObject('x', { classifierId: 'c' });
    expect(model().messages!.m.operationId).toBeUndefined();
    undoManager.undo();
    expect([model().objectInstances.x.classifierId, model().messages!.m.operationId]).toEqual(['o', 'pay']);
  });

  it('finds the operation a call to an object means', () => {
    load({ name: 'first', represents: 'x', participantKind: 'CLASS' });
    useModelStore.setState((s) => ({ model: { ...s.model!,
      operations: { pay: { id: 'pay', name: 'pay' } },
      messages: { m: { ...s.model!.messages!.m, messageKind: 'SYNC', operationId: undefined } },
    } as unknown as SemanticModel }));
    expect(unlinkedCalls(model(), null)).toEqual([{ messageId: 'm', operationId: 'pay' }]);
  });

  it('keeps its name when the object is deleted', () => {
    load({ name: 'old', represents: 'x', participantKind: 'CLASS' });
    const after = structuredClone(model());
    removeElement(after, 'x');
    expect(after.lifelines!.l.name).toBe('first');
    expect(after.lifelines!.l.represents).toBeUndefined();
  });

  it('keeps the name it was showing when it stops standing for anything', () => {
    load({ name: 'old', represents: 'o', participantKind: 'CLASS' });
    set(undefined);
    expect(lifeline()).toMatchObject({ name: 'Order', participantKind: 'ANONYMOUS' });
    expect(lifeline().represents).toBeUndefined();
  });
});

describe('choosing it in the dialog', () => {
  const open = () => {
    useUiStore.getState().openLifelineProps('l');
    render(<LifelinePropertiesModal />);
    return screen.getByRole('combobox', { name: 'Represents' }) as HTMLSelectElement;
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  it('offers every subject, and a class only for a lifeline with its own name', () => {
    load({ name: 'Lifeline', alias: 'Lifeline' });
    expect([...open().options].map((o) => o.textContent)).toEqual(
      ['Nothing in the model', 'Cart', 'Order', '«interface» Payable', '«actor» Buyer', 'first : Order'],
    );
  });

  it('creates the class and points the lifeline at it in one step', () => {
    load({ name: 'Invoice', alias: 'Invoice' });
    fireEvent.change(open(), { target: { value: '__new__' } });
    save();
    const created = Object.values(model().classes).find((c) => c.name === 'Invoice')!;
    expect(lifeline()).toMatchObject({ represents: created.id, participantKind: 'CLASS' });
    undoManager.undo();
    expect(Object.keys(model().classes)).toEqual(['o', 'c']);
    expect(lifeline().represents).toBeUndefined();
  });
});
