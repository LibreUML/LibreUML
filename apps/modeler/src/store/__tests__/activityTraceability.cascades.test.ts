/**
 * The pure functions behind the activity traces (ADR-0010): their labels, the
 * parameters a pin may name, and what goes with a deleted node. What happens to
 * the traces on delete is covered in `removeElement.test.ts`.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveObjectNodeClassifierLabel,
  getPinParameterCandidates,
  resolvePinParameterLabel,
  applyDeleteActivityNode,
  PIN_RETURN_VALUE,
} from '../activityModelOps';
import type { SemanticModel, IRActivityNode } from '../../core/domain/vfs/vfs.types';

function emptyModel(): SemanticModel {
  return {
    packages: {},
    classes: {},
    interfaces: {},
    enums: {},
    dataTypes: {},
    attributes: {},
    operations: {},
    actors: {},
    useCases: {},
    activities: {},
    activityNodes: {},
    activityPartitions: {},
    objectInstances: {},
    components: {},
    nodes: {},
    artifacts: {},
    relations: {},
    domainModelId: 'dm-1',
    updatedAt: Date.now(),
  } as unknown as SemanticModel;
}

describe('resolveObjectNodeClassifierLabel', () => {
  it('resolves a class', () => {
    const model = emptyModel();
    model.classes['c1'] = { id: 'c1', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: [] } as never;
    expect(resolveObjectNodeClassifierLabel(model, 'c1')).toBe('Order');
  });

  it('resolves an interface, enum or data type', () => {
    const model = emptyModel();
    model.interfaces['i1'] = { id: 'i1', kind: 'INTERFACE', name: 'Payable', operationIds: [] } as never;
    model.enums['e1'] = { id: 'e1', kind: 'ENUM', name: 'Status', values: [] } as never;
    model.dataTypes['d1'] = { id: 'd1', kind: 'DATA_TYPE', name: 'Money' } as never;

    expect(resolveObjectNodeClassifierLabel(model, 'i1')).toBe('Payable');
    expect(resolveObjectNodeClassifierLabel(model, 'e1')).toBe('Status');
    expect(resolveObjectNodeClassifierLabel(model, 'd1')).toBe('Money');
  });

  it('returns undefined when the classifier does not resolve', () => {
    const model = emptyModel();
    expect(resolveObjectNodeClassifierLabel(model, 'ghost')).toBeUndefined();
  });
});

// A6.2/v1.1 — pins traced to a parameter of their owner action's linked
// operation (ADR-0010). By name, not id: `IRParameter` carries no id.
describe('getPinParameterCandidates', () => {
  function modelWithOwner(): { model: SemanticModel } {
    const model = emptyModel();
    model.operations!['op1'] = {
      id: 'op1',
      kind: 'OPERATION',
      name: 'pay',
      returnType: 'Receipt',
      parameters: [
        { name: 'amount', type: 'number', direction: 'in' },
        { name: 'account', type: 'Account' },
        { name: 'log', type: 'Logger', direction: 'out' },
        { name: 'ledger', type: 'Ledger', direction: 'inout' },
        { name: 'legacy', type: 'string', direction: 'return' },
      ],
    };
    model.activityNodes['action1'] = {
      id: 'action1', kind: 'ACTIVITY_NODE', activityType: 'CALL_OPERATION',
      activityId: 'a1', name: 'Pay', callsOperationId: 'op1',
    };
    return { model };
  }

  it('lists in/inout parameters (and the undefined-direction default) for an input pin', () => {
    const { model } = modelWithOwner();
    const values = getPinParameterCandidates(model, 'action1', 'INPUT_PIN').map((c) => c.value);
    expect(values).toEqual(['amount', 'account', 'ledger']);
  });

  it('lists out/inout parameters plus a synthetic return entry for an output pin', () => {
    const { model } = modelWithOwner();
    const values = getPinParameterCandidates(model, 'action1', 'OUTPUT_PIN').map((c) => c.value);
    expect(values).toEqual(['log', 'ledger', PIN_RETURN_VALUE]);
  });

  it('omits the return entry when the operation has no return type', () => {
    const { model } = modelWithOwner();
    model.operations!['op1'].returnType = undefined;
    const values = getPinParameterCandidates(model, 'action1', 'OUTPUT_PIN').map((c) => c.value);
    expect(values).not.toContain(PIN_RETURN_VALUE);
  });

  it('returns nothing when the owner has no linked operation', () => {
    const model = emptyModel();
    model.activityNodes['action1'] = {
      id: 'action1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Pay',
    };
    expect(getPinParameterCandidates(model, 'action1', 'INPUT_PIN')).toEqual([]);
  });

  it('returns nothing when there is no owner at all', () => {
    const model = emptyModel();
    expect(getPinParameterCandidates(model, undefined, 'INPUT_PIN')).toEqual([]);
  });
});

describe('resolvePinParameterLabel', () => {
  function modelWithOwner(): SemanticModel {
    const model = emptyModel();
    model.operations!['op1'] = {
      id: 'op1', kind: 'OPERATION', name: 'pay', returnType: 'Receipt',
      parameters: [{ name: 'amount', type: 'number', direction: 'in' }],
    };
    model.activityNodes['action1'] = {
      id: 'action1', kind: 'ACTIVITY_NODE', activityType: 'CALL_OPERATION',
      activityId: 'a1', name: 'Pay', callsOperationId: 'op1',
    };
    return model;
  }

  it('resolves a linked parameter to "name: type"', () => {
    const model = modelWithOwner();
    const pin: IRActivityNode = {
      id: 'p1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1', parameterName: 'amount',
    };
    expect(resolvePinParameterLabel(model, pin)).toBe('amount: number');
  });

  it('resolves the return sentinel against the operation\'s return type', () => {
    const model = modelWithOwner();
    const pin: IRActivityNode = {
      id: 'p1', kind: 'ACTIVITY_NODE', activityType: 'OUTPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1', parameterName: PIN_RETURN_VALUE,
    };
    expect(resolvePinParameterLabel(model, pin)).toBe('(return): Receipt');
  });

  it('stops resolving once the parameter it traced is gone — self-healing, not cascaded', () => {
    const model = modelWithOwner();
    model.operations!['op1'].parameters = [];
    const pin: IRActivityNode = {
      id: 'p1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1', parameterName: 'amount',
    };
    expect(resolvePinParameterLabel(model, pin)).toBeUndefined();
  });

  it('returns undefined when the pin has no trace set', () => {
    const model = modelWithOwner();
    const pin: IRActivityNode = {
      id: 'p1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1',
    };
    expect(resolvePinParameterLabel(model, pin)).toBeUndefined();
  });
});

describe('applyDeleteActivityNode — pin cascade (A6.2)', () => {
  it('deletes every pin owned by the action being deleted', () => {
    const model = emptyModel();
    model.activityNodes['action1'] = {
      id: 'action1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Pay',
    };
    model.activityNodes['pin1'] = {
      id: 'pin1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1',
    };
    model.activityNodes['pin2'] = {
      id: 'pin2', kind: 'ACTIVITY_NODE', activityType: 'OUTPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1',
    };
    model.activityNodes['other'] = {
      id: 'other', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Ship',
    };

    applyDeleteActivityNode(model, 'action1');

    expect(model.activityNodes['action1']).toBeUndefined();
    expect(model.activityNodes['pin1']).toBeUndefined();
    expect(model.activityNodes['pin2']).toBeUndefined();
    expect(model.activityNodes['other']).toBeDefined();
  });

  it('deleting a pin directly does not touch its owner or siblings', () => {
    const model = emptyModel();
    model.activityNodes['action1'] = {
      id: 'action1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Pay',
    };
    model.activityNodes['pin1'] = {
      id: 'pin1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_PIN', activityId: 'a1',
      name: '', ownerActionId: 'action1',
    };

    applyDeleteActivityNode(model, 'pin1');

    expect(model.activityNodes['pin1']).toBeUndefined();
    expect(model.activityNodes['action1']).toBeDefined();
  });
});

describe('applyDeleteActivityNode — expansion node cascade (v1.1)', () => {
  it('deletes every expansion node owned by the region being deleted', () => {
    const model = emptyModel();
    model.activityNodes['region1'] = {
      id: 'region1', kind: 'ACTIVITY_NODE', activityType: 'EXPANSION_REGION', activityId: 'a1', name: 'Per item',
    };
    model.activityNodes['ein1'] = {
      id: 'ein1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_EXPANSION_NODE', activityId: 'a1',
      name: '', ownerRegionId: 'region1',
    };
    model.activityNodes['eout1'] = {
      id: 'eout1', kind: 'ACTIVITY_NODE', activityType: 'OUTPUT_EXPANSION_NODE', activityId: 'a1',
      name: '', ownerRegionId: 'region1',
    };
    model.activityNodes['other'] = {
      id: 'other', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Ship',
    };

    applyDeleteActivityNode(model, 'region1');

    expect(model.activityNodes['region1']).toBeUndefined();
    expect(model.activityNodes['ein1']).toBeUndefined();
    expect(model.activityNodes['eout1']).toBeUndefined();
    expect(model.activityNodes['other']).toBeDefined();
  });

  it('deleting an expansion node directly does not touch its region or siblings', () => {
    const model = emptyModel();
    model.activityNodes['region1'] = {
      id: 'region1', kind: 'ACTIVITY_NODE', activityType: 'EXPANSION_REGION', activityId: 'a1', name: 'Per item',
    };
    model.activityNodes['ein1'] = {
      id: 'ein1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_EXPANSION_NODE', activityId: 'a1',
      name: '', ownerRegionId: 'region1',
    };

    applyDeleteActivityNode(model, 'ein1');

    expect(model.activityNodes['ein1']).toBeUndefined();
    expect(model.activityNodes['region1']).toBeDefined();
  });

  it('ungroups contained members AND deletes owned expansion nodes at once — the two mechanisms coexist', () => {
    const model = emptyModel();
    model.activityNodes['region1'] = {
      id: 'region1', kind: 'ACTIVITY_NODE', activityType: 'EXPANSION_REGION', activityId: 'a1', name: 'Per item',
    };
    model.activityNodes['ein1'] = {
      id: 'ein1', kind: 'ACTIVITY_NODE', activityType: 'INPUT_EXPANSION_NODE', activityId: 'a1',
      name: '', ownerRegionId: 'region1',
    };
    model.activityNodes['member1'] = {
      id: 'member1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1',
      name: 'Process item', containerId: 'region1',
    };

    applyDeleteActivityNode(model, 'region1');

    expect(model.activityNodes['region1']).toBeUndefined();
    // Owned (boundary square): deleted with the region.
    expect(model.activityNodes['ein1']).toBeUndefined();
    // Contained (merely grouped): survives, ungrouped.
    expect(model.activityNodes['member1']).toBeDefined();
    expect(model.activityNodes['member1'].containerId).toBeUndefined();
  });
});

describe('applyDeleteActivityNode — structured node ungroups its children (v1.1)', () => {
  it('clears containerId on every member instead of deleting them', () => {
    const model = emptyModel();
    model.activityNodes['loop1'] = {
      id: 'loop1', kind: 'ACTIVITY_NODE', activityType: 'LOOP_NODE', activityId: 'a1', name: 'Retry',
    };
    model.activityNodes['member1'] = {
      id: 'member1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1',
      name: 'Step', containerId: 'loop1',
    };
    model.activityNodes['member2'] = {
      id: 'member2', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1',
      name: 'Step 2', containerId: 'loop1',
    };
    model.activityNodes['unrelated'] = {
      id: 'unrelated', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1', name: 'Ship',
    };

    applyDeleteActivityNode(model, 'loop1');

    expect(model.activityNodes['loop1']).toBeUndefined();
    expect(model.activityNodes['member1']).toBeDefined();
    expect(model.activityNodes['member1'].containerId).toBeUndefined();
    expect(model.activityNodes['member2'].containerId).toBeUndefined();
    expect(model.activityNodes['unrelated'].containerId).toBeUndefined();
  });

  it('deleting a member directly does not touch its container or siblings', () => {
    const model = emptyModel();
    model.activityNodes['loop1'] = {
      id: 'loop1', kind: 'ACTIVITY_NODE', activityType: 'LOOP_NODE', activityId: 'a1', name: 'Retry',
    };
    model.activityNodes['member1'] = {
      id: 'member1', kind: 'ACTIVITY_NODE', activityType: 'ACTION', activityId: 'a1',
      name: 'Step', containerId: 'loop1',
    };

    applyDeleteActivityNode(model, 'member1');

    expect(model.activityNodes['member1']).toBeUndefined();
    expect(model.activityNodes['loop1']).toBeDefined();
  });
});
