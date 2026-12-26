/**
 * A call shows its operation's name: renaming the operation renames the call,
 * and calls that only name an operation can be pointed at it.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useModelStore } from '../../../../store/model.store';
import { undoManager } from '../../../../core/undo/instance';
import type { IROperation, SemanticModel } from '../../../../core/domain/vfs/vfs.types';

const operation = (id: string, name: string) => ({ id, kind: 'OPERATION', name, parameters: [] }) as unknown as IROperation;
const message = (id: string, name: string, extra: object = {}) =>
  ({ id, kind: 'MESSAGE', name, messageKind: 'SYNC', targetLifelineId: 'l', sourceLifelineId: 's', ...extra });

const model = () => useModelStore.getState().model!;
const ops = () => useModelStore.getState();
const labels = () => Object.values(model().messages!).map((m) => m.name);

beforeEach(() => {
  ops().initModel('global');
  useModelStore.setState((state) => ({
    model: {
      ...state.model!,
      classes: { c: { id: 'c', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: ['pay', 'ship'] } },
      operations: { pay: operation('pay', 'pay'), ship: operation('ship', 'ship') },
      lifelines: { l: { id: 'l', kind: 'LIFELINE', name: 'o', participantKind: 'CLASS', represents: 'c' } },
      messages: {
        a: message('a', 'pay', { operationId: 'pay' }),
        b: message('b', 'pay(total)', { operationId: 'pay' }),
        d: message('d', 'charge the card', { operationId: 'pay' }),
        e: message('e', 'payment', { operationId: 'pay' }),
        f: message('f', 'ship(now)'),
        g: message('g', 'ship', { messageKind: 'REPLY' }),
      },
      activityNodes: { n: { id: 'n', activityId: 'x', name: 'pay', callsOperationId: 'pay' } },
    } as unknown as SemanticModel,
  }));
  undoManager.clear();
});

describe('renaming an operation', () => {
  it('renames the calls that showed its name, and only those, in one step', () => {
    ops().setElementMembers('c', [], [operation('pay', 'settle'), operation('ship', 'ship')]);
    expect(labels()).toEqual(['settle', 'settle(total)', 'charge the card', 'payment', 'ship(now)', 'ship']);
    expect(model().activityNodes.n.name).toBe('settle');
    undoManager.undo();
    expect(labels().slice(0, 2)).toEqual(['pay', 'pay(total)']);
    expect(model().activityNodes.n.name).toBe('pay');
  });
});

describe('linking calls to the operations they name', () => {
  it('points an unlinked call at it, so a later rename reaches it', () => {
    expect(ops().linkCalls(null)).toBe(1);
    expect(model().messages!.f.operationId).toBe('ship');
    expect(model().messages!.g.operationId).toBeUndefined();
    ops().setElementMembers('c', [], [operation('pay', 'pay'), operation('ship', 'send')]);
    expect(model().messages!.f.name).toBe('send(now)');
  });

  it('keeps to the lifelines of the diagram and records nothing when there is nothing to link', () => {
    expect(ops().linkCalls({ diagramId: 'x', nodes: [], edges: [] })).toBe(0);
    expect(undoManager.canUndo()).toBe(false);
  });
});
