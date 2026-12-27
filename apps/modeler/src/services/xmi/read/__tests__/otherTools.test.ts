/** Files as other tools, and older versions of this one, write them. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IRRelation, SemanticModel } from '../../../../core/domain/vfs/vfs.types';
import { XMI_SAMPLES } from '../../../__tests__/xmiSamples';
import { readXmi } from '../readXmi';

const read = (name: string) => readXmi(readFileSync(join(__dirname, '../../__tests__/files', name), 'utf8'), '');

type Named = { id: string; name: string };
const names = (all: Record<string, Named> | undefined) => Object.values(all ?? {}).map((e) => e.name).sort();
const byName = <T extends Named>(all: Record<string, T> | undefined, name: string) => Object.values(all ?? {}).find((e) => e.name === name)!;
/** `COMPOSITION OrderLine>Order`, for every line. */
function lines(model: SemanticModel): string[] {
  const called = (id: string) => {
    for (const all of Object.values(model)) if (all && typeof all === 'object' && id in all) return (all as Record<string, Named>)[id].name || id;
    return `?${id}`;
  };
  return Object.values(model.relations).map((r: IRRelation) => `${r.kind} ${called(r.sourceId)}>${called(r.targetId)}`).sort();
}
const kinds = (name: string) => read(name).diagrams.map((d) => d.type);

describe('Enterprise Architect', () => {
  const { model, unread, diagrams } = read('enterprise-architect.xmi');

  it('reads the classes, with types that are references inside the member', () => {
    const order = byName(model.classes, 'Order');
    expect(order).toMatchObject({ packageName: 'Shop', stereotypes: ['entity'] });
    // The end of the association is not an attribute.
    expect(order.attributeIds.map((id) => model.attributes[id])).toEqual([
      expect.objectContaining({ name: 'total', type: 'double', visibility: 'private' }),
    ]);
    expect(model.attributes.EAID_total.multiplicity).toBeUndefined();
    expect(model.operations.EAID_pay).toMatchObject({ returnType: 'boolean', parameters: [{ name: 'amount', type: 'double' }] });
  });

  it('puts the diamond on the whole', () => {
    expect(lines(model)).toContain('COMPOSITION OrderLine>Order');
    expect(model.relations.EAID_A1).toMatchObject({ name: 'has', sourceEnd: { role: 'lines', multiplicity: '1..*', isNavigable: true } });
  });

  it('reads the interaction, with the operation a message calls', () => {
    expect(model.messages!.EAID_M1).toMatchObject({ messageKind: 'SYNC', sequenceNumber: 1, sourceLifelineId: 'EAID_LL1', targetLifelineId: 'EAID_LL2', operationId: 'EAID_pay' });
    expect(model.messages!.EAID_M2).toMatchObject({ messageKind: 'REPLY', inReplyTo: 'EAID_M1', fragmentId: 'EAID_CF' });
    expect(model.interactionFragments!.EAID_CF).toMatchObject({ fragmentKind: 'OPT', operands: [{ guard: 'paid', messageIds: ['EAID_M2'] }] });
    expect(model.lifelines!.EAID_LL1).toMatchObject({ participantKind: 'ACTOR', represents: 'EAID_buyer' });
    // It does not say whom the fragment covers: those who take part.
    expect([...model.interactionFragments!.EAID_CF.coveredLifelineIds].sort()).toEqual(['EAID_LL1', 'EAID_LL2']);
  });

  it('reads the literals of an enumeration, which it writes as attributes', () => {
    const { model, unread } = readXmi(`<xmi:XMI xmi:version="2.1" xmlns:uml="http://schema.omg.org/spec/UML/2.1" xmlns:xmi="http://schema.omg.org/spec/XMI/2.1">
      <xmi:Documentation exporter="Enterprise Architect" exporterVersion="6.5"/>
      <uml:Model xmi:type="uml:Model" name="EA_Model">
        <packagedElement xmi:type="uml:Enumeration" xmi:id="EAID_E" name="HistoryKind">
          <ownedAttribute xmi:type="uml:Property" xmi:id="EAID_1" name="KEEP_LAST"><type xmi:idref="EAJava_int"/></ownedAttribute>
          <ownedAttribute xmi:type="uml:Property" xmi:id="EAID_2" name="KEEP_ALL"><type xmi:idref="EAJava_int"/></ownedAttribute>
        </packagedElement>
      </uml:Model>
    </xmi:XMI>`, '');
    expect(model.enums.EAID_E.literals).toEqual([{ name: 'KEEP_LAST' }, { name: 'KEEP_ALL' }]);
    expect([...unread]).toEqual([]);
  });

  it('leaves out its own type library and says what it could not read', () => {
    expect(names(model.packages)).toEqual(['Shop']);
    expect(Object.fromEntries(unread)).toEqual({ InformationFlow: 1 });
  });

  it('makes a diagram for each thing it describes', () => {
    expect(diagrams.map((d) => d.type)).toEqual(['SEQUENCE_DIAGRAM', 'USE_CASE_DIAGRAM', 'CLASS_DIAGRAM']);
    expect(diagrams[0].name).toBe('Pay an order');
    // One package around every case only holds the file: it is not a module.
    expect(model.ucModules).toBeUndefined();
  });
});

describe('Papyrus', () => {
  const { model, unread, diagrams } = read('papyrus.uml');

  it('reads types that live in another file', () => {
    expect(model.attributes._total.type).toBe('double');
    expect(model.attributes._status).toMatchObject({ type: 'State', typeRefs: { State: '_state' } });
  });

  it('tells the documentation of a class from a note', () => {
    expect(model.classes._order.documentation).toBe('What a customer buys');
    expect(diagrams.flatMap((d) => d.notes)).toEqual([{ text: 'Paid within a day', about: ['_order'] }]);
    expect(diagrams.find((d) => d.notes.length > 0)!.type).toBe('CLASS_DIAGRAM');
  });

  it('reads a state machine inside its class, and states inside states', () => {
    expect(model.stateMachines!._life).toMatchObject({ contextClassifierId: '_order' });
    expect(model.stateVertices).toMatchObject({
      _start: { vertexType: 'INITIAL' }, _open: { entry: 'reserve stock' }, _picking: { parentStateId: '_open' }, _done: { vertexType: 'FINAL' },
    });
    expect(model.relations._t2).toMatchObject({ kind: 'TRANSITION', trigger: 'pay' });
  });

  it('reads an activity without the defaults Papyrus writes', () => {
    expect(model.relations._f1).not.toHaveProperty('guard');
    expect(model.relations._f1).not.toHaveProperty('weight');
    expect(model.relations._f3).toMatchObject({ guard: 'lines > 0' });
    expect(model.activityNodes).toMatchObject({
      _fill: { partitionId: '_lane' }, _go: { activityType: 'ACTION' }, _pin: { activityType: 'INPUT_PIN', ownerActionId: '_go' },
    });
  });

  it('reads components, nodes, artifacts and objects', () => {
    expect(model.components._cart.parentComponentId).toBe('_web');
    expect(model.nodes._docker).toMatchObject({ nodeType: 'EXECUTION_ENVIRONMENT', parentNodeId: '_server' });
    expect(model.artifacts._war.parentNodeId).toBe('_server');
    expect(lines(model)).toContain('MANIFESTATION shop.war>Web');
    expect(model.objectInstances._o1).toMatchObject({ classifierId: '_order', slots: { _total: '9.5' } });
  });

  it('reads all of it', () => {
    expect(Object.fromEntries(unread)).toEqual({});
  });
});

describe('StarUML', () => {
  const { model, unread } = read('staruml.xmi');

  it('reads members written as members of whatever holds them', () => {
    expect(lines(model)).toEqual(['AGGREGATION Dog>Kennel', 'GENERALIZATION Dog>Animal']);
    expect(model.attributes.AAAAn.type).toBe('String');
    expect(model.classes.AAAAa.isAbstract).toBe(true);
    expect(model.packages).toEqual({});
    expect(Object.fromEntries(unread)).toEqual({});
  });
});

describe('a file of LibreUML from before', () => {
  it('is one diagram of its kind', () => {
    expect(['class', 'useCase', 'domain', 'object', 'component', 'deployment', 'sequence', 'activity', 'stateMachine'].map((n) => kinds(`v1/${n}.xmi`))).toEqual([
      ['CLASS_DIAGRAM'], ['USE_CASE_DIAGRAM'], ['DOMAIN_MODEL_DIAGRAM'], ['OBJECT_DIAGRAM'], ['COMPONENT_DIAGRAM'], ['DEPLOYMENT_DIAGRAM'],
      ['SEQUENCE_DIAGRAM'], ['ACTIVITY_DIAGRAM'], ['STATE_MACHINE_DIAGRAM'],
    ]);
  });

  it.each(['class', 'useCase', 'domain', 'object', 'component', 'deployment', 'sequence', 'stateMachine'])('%s: draws the same as the file of today', (name) => {
    const [old, now] = [read(`v1/${name}.xmi`), readXmi(XMI_SAMPLES[name](), '')];
    expect([...old.diagrams[0].elementIds].sort()).toEqual([...now.diagrams[0].elementIds].sort());
    // Between classes it wrote no usages: they are not in the file.
    expect(lines(old.model)).toEqual(lines(now.model).filter((l) => l !== 'USAGE Customer>Payable'));
  });

  it('does not take for roles the names it made up, and keeps the type parameters', () => {
    const { model } = read('v1/class.xmi');
    expect(model.relations.rHas).toMatchObject({ kind: 'COMPOSITION', sourceId: 'line', targetId: 'order' });
    expect(model.relations.rHas.sourceEnd).not.toHaveProperty('role');
    expect(model.classes.customer.generics).toBe('<T>');
  });

  it('activity: only loses the pins, which did not say whose they were', () => {
    const [old, now] = [read('v1/activity.xmi'), readXmi(XMI_SAMPLES.activity(), '')];
    const missing = now.diagrams[0].elementIds.filter((id) => !old.diagrams[0].elementIds.includes(id));
    expect(missing.map((id) => now.model.activityNodes[id]?.activityType).sort()).toEqual(['INPUT_PIN', 'OUTPUT_PIN']);
  });
});

it('says what is wrong with a file that is not XML', () => {
  expect(() => readXmi('not a model')).toThrow(/XMI parse error/);
});
