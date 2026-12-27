/** Ways of writing things that no sample file has. */
import { describe, expect, it } from 'vitest';
import { domainAttributeText } from '../../../../core/domain/vfs/typeReferences';
import { XMI_SAMPLES } from '../../../__tests__/xmiSamples';
import { readXmi } from '../readXmi';

const el = (tag: string, type: string, id: string, attributes = '', content = '') =>
  `<${tag} xmi:type="uml:${type}" xmi:id="${id}" ${attributes}>${content}</${tag}>`;
const element = (type: string, id: string, attributes = '', content = '') => el('packagedElement', type, id, attributes, content);
const read = (...content: string[]) => readXmi(`<uml:Model xmlns:uml="u" xmlns:xmi="x" name="m">${content.join('')}</uml:Model>`, '').model;

describe('classes', () => {
  it('an end that belongs to a class can be reached from it, and both ways is no direction', () => {
    const file = (other: string) => read(
      element('Class', 'a', 'name="A"', el('ownedAttribute', 'Property', 'e1', 'name="b" type="b" association="as"')),
      element('Class', 'b', 'name="B"', other === 'inB' ? el('ownedAttribute', 'Property', 'e2', 'type="a" association="as"') : ''),
      element('Association', 'as', 'memberEnd="e1 e2"', other === 'inB' ? '' : el('ownedEnd', 'Property', 'e2', 'type="a"')),
    ).relations.as;
    expect(file('apart')).toMatchObject({ sourceId: 'b', targetId: 'a', sourceEnd: { role: 'b', isNavigable: true } });
    expect(file('apart').targetEnd).toBeUndefined();
    expect(file('inB').sourceEnd).not.toHaveProperty('isNavigable');
    expect(file('inB').targetEnd).toBeUndefined();
  });

  it('does not repeat that the operations of an interface are abstract', () => {
    const operation = (id: string) => el('ownedOperation', 'Operation', id, 'name="run" isAbstract="true"');
    const model = read(element('Interface', 'i', 'name="I"', operation('o1')), element('Class', 'c', 'name="C"', operation('o2')));
    expect(model.operations.o1).not.toHaveProperty('isAbstract');
    expect(model.operations.o2.isAbstract).toBe(true);
  });

  it('leaves out an association of three ends', () => {
    const { model, unread } = readXmi(`<uml:Model xmlns:uml="u" xmlns:xmi="x">${element('Class', 'a', 'name="A"')}${element('Association', 'as', '',
      ['1', '2', '3'].map((n) => el('ownedEnd', 'Property', `e${n}`, 'type="a"')).join(''))}</uml:Model>`, '');
    expect(model.relations).toEqual({});
    expect(unread.get('Association')).toBe(1);
  });
});

it('a dependency between two objects is a link', () => {
  const model = read(
    element('InstanceSpecification', 'a', 'name="a"'), element('InstanceSpecification', 'b', 'name="b"'),
    element('Dependency', 'd', 'client="a" supplier="b"'),
  );
  expect(model.relations.d).toMatchObject({ kind: 'ASSOCIATION', sourceId: 'a', targetId: 'b' });
});

it('the attributes of a concept come back with their type, one or many', () => {
  const { model } = readXmi(XMI_SAMPLES.domain(), '');
  expect(Object.values(model.domainAttributes!).map(domainAttributeText)).toEqual(['date', 'lines: Line[]', 'total: Money']);
});

describe('interactions', () => {
  const lifelines = ['l1', 'l2'].map((id) => el('lifeline', 'Lifeline', id, `name="${id}"`)).join('');
  const at = (id: string, lifeline: string) => el('fragment', 'MessageOccurrenceSpecification', id, `covered="${lifeline}"`);
  const message = (id: string, sort = 'asynchCall') => el('message', 'Message', id, `name="${id}" messageSort="${sort}" sendEvent="${id}s" receiveEvent="${id}r"`);
  const bar = (id: string, start: string, finish: string) => el('fragment', 'BehaviorExecutionSpecification', id, `covered="l2" start="${start}" finish="${finish}"`);

  it('an execution that starts during another is inside it', () => {
    const model = read(element('Interaction', 'i', '', [
      lifelines, at('m1s', 'l1'), at('m1r', 'l2'), bar('outer', 'm1r', 'm3s'), at('m2s', 'l2'), at('m2r', 'l2'), bar('inner', 'm2r', 'm2r'),
      at('m3s', 'l2'), at('m3r', 'l1'), message('m1', 'synchCall'), message('m2', 'synchCall'), message('m3', 'reply'),
    ].join('')));
    expect(model.activations).toMatchObject({ outer: { startMessageId: 'm1', endMessageId: 'm3' }, inner: { startMessageId: 'm2', parentActivationId: 'outer' } });
    expect(model.activations!.outer).not.toHaveProperty('parentActivationId');
    expect(model.messages!.m3.inReplyTo).toBe('m1');
  });

  it('a par on one lifeline with one end in each part is a coregion', () => {
    const operand = (id: string, inside: string) => el('operand', 'InteractionOperand', id, '', inside);
    const file = (...operands: string[]) => read(element('Interaction', 'i', '', [
      lifelines, at('m1s', 'l1'), at('m2s', 'l1'),
      el('fragment', 'CombinedFragment', 'co', 'covered="l2" interactionOperator="par"', operands.join('')),
      message('m1'), message('m2'),
    ].join('')));
    const model = file(operand('o1', at('m1r', 'l2')), operand('o2', at('m2r', 'l2')));
    expect(model.coregions).toMatchObject({ co: { lifelineId: 'l2', fromSequence: 1, toSequence: 2 } });
    expect(model.interactionFragments ?? {}).toEqual({});
    // Two in one part have an order between them.
    expect(file(operand('o1', at('m1r', 'l2') + at('m2r', 'l2')), operand('o2', '')).coregions ?? {}).toEqual({});
  });

  it('a message with an end missing was found or lost', () => {
    const model = read(element('Interaction', 'i', '', [lifelines, at('m1r', 'l2'), at('m2s', 'l1'), message('m1'), message('m2')].join('')));
    expect(model.messages).toMatchObject({ m1: { isFound: true, targetLifelineId: 'l2' }, m2: { isLost: true, sourceLifelineId: 'l1' } });
  });
});
