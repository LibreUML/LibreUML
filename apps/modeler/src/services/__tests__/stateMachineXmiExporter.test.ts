import { describe, it, expect } from 'vitest';
import { buildStateMachineXmi } from '../stateMachineXmiExporter';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

const vertex = (id: string, vertexType: string, extra: object = {}) =>
  ({ id, kind: 'STATE_VERTEX', vertexType, stateMachineId: 'm', name: vertexType === 'STATE' ? id : '', ...extra });
const transition = (id: string, sourceId: string, targetId: string, extra: object = {}) =>
  ({ id, kind: 'TRANSITION', sourceId, targetId, ...extra });

const model = (contextClassifierId?: string) => ({
  id: 'model',
  classes: { order: { id: 'order', kind: 'CLASS', name: 'Order' } },
  stateMachines: { m: { id: 'm', kind: 'STATE_MACHINE', name: 'Order life', contextClassifierId } },
  stateVertices: {
    start: vertex('start', 'INITIAL'),
    active: vertex('active', 'STATE', { entry: 'lock()', doActivity: 'poll()', exit: 'free()' }),
    paying: vertex('paying', 'STATE', { parentStateId: 'active' }),
    paid: vertex('paid', 'STATE', { parentStateId: 'active' }),
    history: vertex('history', 'DEEP_HISTORY', { parentStateId: 'active' }),
    end: vertex('end', 'FINAL'),
  },
  relations: {
    t1: transition('t1', 'start', 'active'),
    t2: transition('t2', 'paying', 'paid', { trigger: 'pay', guard: 'total > 0 && "ok"', effect: 'log()' }),
    t3: transition('t3', 'paid', 'end', { trigger: 'pay' }),
  },
}) as unknown as SemanticModel;

const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  const byId = (id: string) =>
    Array.from(doc.getElementsByTagName('*')).find((el) => el.getAttribute('xmi:id') === id)!;
  return { doc, byId };
};

/** The id of the region an element sits in. */
const regionOf = (el: Element) => el.parentElement!.getAttribute('xmi:id');

describe('state machine XMI', () => {
  it('nests states in regions and gives each transition to the innermost region holding both ends', () => {
    const { byId } = parse(buildStateMachineXmi(model(), null, 'Order'));

    expect(byId('m').getAttribute('xmi:type')).toBe('uml:StateMachine');
    expect(regionOf(byId('active'))).toBe('m_region');
    expect(regionOf(byId('paying'))).toBe('active_region');
    expect(regionOf(byId('t1'))).toBe('m_region');
    expect(regionOf(byId('t2'))).toBe('active_region');
    expect(regionOf(byId('t3'))).toBe('m_region');
  });

  it('writes the kinds, behaviours, guard and effect of UML', () => {
    const { byId } = parse(buildStateMachineXmi(model(), null, 'Order'));

    expect(byId('start').getAttribute('kind')).toBe('initial');
    expect(byId('history').getAttribute('kind')).toBe('deepHistory');
    expect(byId('end').getAttribute('xmi:type')).toBe('uml:FinalState');
    expect(byId('active_entry').textContent?.trim()).toBe('lock()');
    expect(byId('active_do').textContent?.trim()).toBe('poll()');
    expect(byId('active_exit').textContent?.trim()).toBe('free()');
    expect(byId('t2').getAttribute('guard')).toBe('t2_guard');
    expect(byId('t2_guard').textContent?.trim()).toBe('total > 0 && "ok"');
    expect(byId('t2_effect').textContent?.trim()).toBe('log()');
  });

  it('shares one signal event among the transitions that wait for the same name', () => {
    const { doc, byId } = parse(buildStateMachineXmi(model(), null, 'Order'));

    const events = [byId('t2_trigger'), byId('t3_trigger')].map((t) => t.getAttribute('event'));
    expect(new Set(events).size).toBe(1);
    expect(byId(byId(events[0]!).getAttribute('signal')!).getAttribute('name')).toBe('pay');
    expect(Array.from(doc.getElementsByTagName('packagedElement')).filter((e) => e.getAttribute('xmi:type') === 'uml:Signal'))
      .toHaveLength(1);
  });

  it('puts the machine inside the class whose life cycle it is', () => {
    const active = model('order');
    active.classes.order.isActive = true;
    expect(parse(buildStateMachineXmi(active, null, 'Order')).byId('order').getAttribute('classifierBehavior')).toBe('m');

    const { byId } = parse(buildStateMachineXmi(model('order'), null, 'Order'));
    // Only an active class can have one.
    expect(byId('order').getAttribute('classifierBehavior')).toBeNull();
    expect(byId('m').tagName).toBe('ownedBehavior');
    expect(byId('m').parentElement).toBe(byId('order'));
  });

  it('takes what a drawn composite holds, and refers to nothing left out', () => {
    const view = { nodes: [{ id: 'vn', elementId: 'active' }], edges: [] } as unknown as DiagramView;
    const { byId } = parse(buildStateMachineXmi(model(), view, 'Order'));

    expect(byId('paying')).toBeDefined();
    expect(byId('t2')).toBeDefined();
    expect(byId('end')).toBeUndefined();
    expect(byId('t3')).toBeUndefined();
  });
});
