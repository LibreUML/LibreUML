import { describe, it, expect } from 'vitest';
import { findRootExecutions } from '../sequenceRootExecutions';
import { buildSequenceDiagramNodes } from '../sequenceDiagramNodes';
import { isActivationViewModel } from '../../../../../adapters/view-models/node.view-model';
import { useModelStore } from '../../../../../store/model.store';
import type { DiagramView, IRMessage } from '../../../../../core/domain/vfs/vfs.types';
import type { NodeBuilderContext } from '../sharedNodeBuilders';

const message = (from: string, to: string, over: Partial<IRMessage> = {}) =>
  ({ messageKind: 'SYNC', sourceLifelineId: from, targetLifelineId: to, ...over }) as IRMessage;

describe('findRootExecutions', () => {
  it('runs from the first call to the last message the sender takes part in', () => {
    expect(findRootExecutions([
      message('a', 'b'),
      message('b', 'a', { messageKind: 'REPLY' }),
      message('a', 'c'),
    ])).toEqual([{ lifelineId: 'a', firstSlot: 1, lastSlot: 3 }]);
  });

  it('leaves out a lifeline that was called before it called anyone', () => {
    expect(findRootExecutions([message('a', 'b'), message('b', 'c')]).map((r) => r.lifelineId)).toEqual(['a']);
  });

  it('counts a second initiator that nobody had called', () => {
    expect(findRootExecutions([message('a', 'b'), message('c', 'b')]).map((r) => r.lifelineId)).toEqual(['a', 'c']);
  });

  it('gives no bar for a reply, a found message or one coming from a gate', () => {
    expect(findRootExecutions([
      message('a', 'b', { messageKind: 'REPLY' }),
      message('c', 'd', { isFound: true }),
      message('e', 'f', { sourceGateId: 'g' }),
    ])).toEqual([]);
  });
});

describe('the initiator on the diagram', () => {
  it('has a bar that encloses its calls and nests what calls back into it', () => {
    const s = () => useModelStore.getState();
    s().resetModel();
    s().initModel('root-bar');
    const ui = s().createLifeline({ name: 'UI', participantKind: 'ANONYMOUS' });
    const api = s().createLifeline({ name: 'API', participantKind: 'ANONYMOUS' });
    const call = s().createMessage({ name: 'pay', messageKind: 'SYNC', sourceLifelineId: ui, targetLifelineId: api, sequenceNumber: 1 });
    const back = s().createMessage({ name: 'confirm', messageKind: 'SYNC', sourceLifelineId: api, targetLifelineId: ui, sequenceNumber: 2 });
    s().createMessage({ name: 'ok', messageKind: 'REPLY', sourceLifelineId: ui, targetLifelineId: api, sequenceNumber: 3, inReplyTo: back });
    s().createMessage({ name: 'done', messageKind: 'REPLY', sourceLifelineId: api, targetLifelineId: ui, sequenceNumber: 4, inReplyTo: call });

    const view: DiagramView = {
      diagramId: 'd1',
      nodes: [
        { id: 'v1', elementId: ui, x: 50, y: 0 },
        { id: 'v2', elementId: api, x: 300, y: 0 },
      ],
      edges: [],
    };
    const ctx: NodeBuilderContext = { diagramView: view, model: s().model!, isStandalone: false, activeTabId: null, handleNoteUpdate: () => {} };
    const nodes = buildSequenceDiagramNodes(ctx);
    const messages = nodes.filter((n) => n.type === 'umlMessage');
    const bars = nodes.filter((n) => isActivationViewModel(n.data));
    const data = (id: string) => {
      const vm = bars.find((n) => n.id === id)!.data;
      if (!isActivationViewModel(vm)) throw new Error('not a bar');
      return vm;
    };

    const root = bars.find((n) => n.id === `act-root-${ui}`)!;
    expect(bars[0]).toBe(root);
    expect(root.position.y).toBe(messages[0].position.y);
    expect(root.position.y + data(root.id).height).toBeGreaterThanOrEqual(messages[3].position.y);
    expect(data(root.id)).toMatchObject({ derived: true, isOpen: false, nestingDepth: 0 });

    const callback = bars.find((n) => n.data !== root.data && n.position.x === root.position.x)!;
    expect(data(callback.id).nestingDepth).toBe(1);
  });
});
