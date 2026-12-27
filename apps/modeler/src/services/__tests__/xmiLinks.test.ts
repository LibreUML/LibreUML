/**
 * The links between elements travel in XMI: each export carries what it points
 * at, and the actor's class comes back on import.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { buildUseCaseDiagramXmi } from '../useCaseXmiExporter';
import { buildDomainModelXmi } from '../domainModelXmiExporter';
import { buildSequenceDiagramXmi } from '../sequenceDiagramXmiExporter';
import { buildActivityDiagramXmi } from '../activityDiagramXmiExporter';
import { injectXmiIntoVFS } from '../openFile/xmiInjection';
import { useModelStore } from '../../store/model.store';
import { useVFSStore } from '../../store/project-vfs.store';
import type { DiagramView, SemanticModel } from '../../core/domain/vfs/vfs.types';

const model = {
  id: 'm', name: 'M', version: '1', createdAt: 0, updatedAt: 0,
  packages: {}, interfaces: {}, enums: {}, dataTypes: {}, relations: {},
  classes: {
    c: { id: 'c', kind: 'CLASS', name: 'Customer', attributeIds: ['n'], operationIds: ['pay'] },
    o: { id: 'o', kind: 'CLASS', name: 'Order', attributeIds: [], operationIds: [] },
    x: { id: 'x', kind: 'CLASS', name: 'Unrelated', attributeIds: [], operationIds: [] },
  },
  attributes: { n: { id: 'n', kind: 'ATTRIBUTE', name: 'email', type: 'String', visibility: 'private' } },
  operations: { pay: { id: 'pay', kind: 'OPERATION', name: 'pay', parameters: [], visibility: 'public' } },
  actors: {
    a: { id: 'a', kind: 'ACTOR', name: 'Customer', classId: 'c' },
    b: { id: 'b', kind: 'ACTOR', name: 'Bank', classId: 'gone' },
  },
  useCases: { u: { id: 'u', kind: 'USECASE', name: 'Buy' } },
  domainEntities: { e: { id: 'e', kind: 'DOMAIN_ENTITY', name: 'Order', attributeIds: [], classId: 'o' } },
  lifelines: {
    l1: { id: 'l1', kind: 'LIFELINE', name: 'Customer', participantKind: 'CLASS', represents: 'c' },
    l2: { id: 'l2', kind: 'LIFELINE', name: 'Customer', alias: 'me', participantKind: 'ACTOR', represents: 'a' },
    l3: { id: 'l3', kind: 'LIFELINE', name: 'loose', participantKind: 'ANONYMOUS', represents: 'gone' },
  },
  messages: {
    s: { id: 's', kind: 'MESSAGE', name: 'pay', messageKind: 'SYNC', sourceLifelineId: 'l2', targetLifelineId: 'l1', operationId: 'pay', sequenceNumber: 1 },
  },
  activities: { act: { id: 'act', kind: 'ACTIVITY', name: 'Checkout', realizesUseCaseId: 'u' } },
  activityNodes: {
    k: { id: 'k', kind: 'ACTIVITY_NODE', name: 'pay', activityId: 'act', activityType: 'CALL_OPERATION', callsOperationId: 'pay' },
    ob: { id: 'ob', kind: 'ACTIVITY_NODE', name: 'order', activityId: 'act', activityType: 'OBJECT_NODE', classifierId: 'o' },
  },
  activityPartitions: {
    p: { id: 'p', kind: 'ACTIVITY_PARTITION', name: 'Buyer', activityId: 'act', index: 0, representsId: 'a' },
  },
  objectInstances: {}, components: {}, nodes: {}, artifacts: {},
} as unknown as SemanticModel;

const view = (...ids: string[]): DiagramView =>
  ({ diagramId: 'd', edges: [], nodes: ids.map((id) => ({ id: `vn-${id}`, elementId: id, x: 0, y: 0 })) });

const parse = (xmi: string) => {
  const doc = new DOMParser().parseFromString(xmi, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  return Array.from(doc.getElementsByTagName('*'));
};

/** References in the document that no xmi:id in it answers to. */
const dangling = (xmi: string) => {
  const all = parse(xmi);
  const ids = new Set(all.map((el) => el.getAttribute('xmi:id')).filter(Boolean));
  const refs = ['client', 'supplier', 'signature', 'represents', 'operation', 'type'];
  return all.flatMap((el) => refs
    .filter((name) => name !== 'type' || el.getAttribute('type') !== null)
    .flatMap((name) => el.getAttribute(name) ?? [])
    .filter((ref) => !ids.has(ref)));
};

const element = (xmi: string, xmiId: string) => parse(xmi).find((el) => el.getAttribute('xmi:id') === xmiId);
const named = (xmi: string, type: string) =>
  parse(xmi).filter((el) => el.getAttribute('xmi:type') === type).map((el) => el.getAttribute('name'));

describe('what each export points at is in the file', () => {
  it('sequence: a lifeline for an object is a part typed by its class', () => {
    const withObject = {
      ...model,
      objectInstances: { ana: { id: 'ana', kind: 'OBJECT_INSTANCE', name: 'ana', classifierId: 'c', slots: {} } },
      lifelines: { l1: { id: 'l1', kind: 'LIFELINE', name: 'ana', participantKind: 'CLASS', represents: 'ana' } },
      messages: {},
    } as unknown as SemanticModel;
    const xmi = buildSequenceDiagramXmi(withObject, view('l1'), 'Seq');
    expect(dangling(xmi)).toEqual([]);
    const part = element(xmi, element(xmi, 'l1')!.getAttribute('represents')!)!;
    expect([part.getAttribute('name'), element(xmi, part.getAttribute('type')!)!.getAttribute('name')]).toEqual(['ana', 'Customer']);
  });

  it('use case: the class behind an actor, traced to it, and nothing else', () => {
    const xmi = buildUseCaseDiagramXmi(model, view('a', 'b', 'u'), 'Cases');
    expect(dangling(xmi)).toEqual([]);
    expect(named(xmi, 'uml:Class')).toEqual(['Customer']);
    expect(element(xmi, 'trace_a')!.getAttribute('client')).toBe('c');
    expect(element(xmi, 'trace_b')).toBeUndefined();
  });

  it('domain model: the implementing class, apart from the concept of its name', () => {
    const xmi = buildDomainModelXmi(model, view('e'), 'Domain');
    expect(dangling(xmi)).toEqual([]);
    expect(element(xmi, 'o')!.parentElement!.getAttribute('name')).toBe('design');
    expect(element(xmi, 'trace_e')!.getAttribute('supplier')).toBe('e');
  });

  it('sequence: the parts the lifelines stand for and the operation a message calls', () => {
    const xmi = buildSequenceDiagramXmi(model, view('l1', 'l2', 'l3'), 'Seq');
    expect(dangling(xmi)).toEqual([]);
    expect(element(xmi, 'part_l1')!.getAttribute('type')).toBe('c');
    expect(element(xmi, 'part_l2')!.getAttribute('type')).toBe('a');
    expect(element(xmi, 'l1')!.getAttribute('represents')).toBe('part_l1');
    expect(element(xmi, 'l3')!.getAttribute('represents')).toBeNull();
    expect(element(xmi, 's')!.getAttribute('signature')).toBe('pay');
    expect(element(xmi, 'PT_String')).toBeTruthy();
  });

  it('activity: object types, the called operation, lanes and the realized use case', () => {
    const xmi = buildActivityDiagramXmi(model, view('k', 'ob', 'p'), 'Act');
    expect(dangling(xmi)).toEqual([]);
    expect(element(xmi, 'k')!.getAttribute('operation')).toBe('pay');
    expect(element(xmi, 'u')!.getAttribute('xmi:type')).toBe('uml:UseCase');
  });
});

describe('importing a use case file', () => {
  const xmi = () => buildUseCaseDiagramXmi(model, view('a', 'u'), 'Cases');
  const imported = () => useModelStore.getState().model!;
  const classes = () => Object.values(imported().classes);
  const actor = () => Object.values(imported().actors!)[0];

  beforeEach(() => {
    useVFSStore.setState({ project: null });
    useModelStore.getState().initModel('global');
  });

  it('brings the actor back with its class and the class with its members', async () => {
    await injectXmiIntoVFS(xmi(), 'Cases', 'standalone');
    const [cls] = classes();
    expect(actor().classId).toBe(cls.id);
    expect(cls.attributeIds.map((id) => imported().attributes[id].name)).toEqual(['email']);
    expect(cls.operationIds.map((id) => imported().operations[id].name)).toEqual(['pay']);
  });

  it('links to the class of that name the model already has', async () => {
    await injectXmiIntoVFS(xmi(), 'Cases', 'standalone');
    await injectXmiIntoVFS(xmi(), 'Again', 'standalone');
    expect(classes()).toHaveLength(1);
    expect(Object.values(imported().actors!).map((a) => a.classId)).toEqual([classes()[0].id, classes()[0].id]);
  });
});
