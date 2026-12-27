import { describe, expect, it } from 'vitest';
import { readMermaid } from '../source';
import { readClasses } from '../classes';
import { readMember } from '../classMembers';

const read = (text: string) => readClasses(readMermaid(text)[0]);
type Diagram = Awaited<ReturnType<typeof read>>;
const all = (d: Diagram) => [...Object.values(d.model.classes), ...Object.values(d.model.interfaces), ...Object.values(d.model.enums)];
const named = (d: Diagram, name: string) => all(d).find((e) => e.name === name)!;
const relations = (d: Diagram) => Object.values(d.model.relations).map((r) => {
  const name = (id: string) => all(d).find((e) => e.id === id)!.name;
  return [name(r.sourceId), r.kind, name(r.targetId), r.name, r.sourceEnd?.multiplicity, r.targetEnd?.multiplicity];
});

describe('reading a Mermaid class diagram', () => {
  it('reads classes with members, interfaces and enums', async () => {
    const d = await read(`classDiagram
      class Order~T~ {
        <<abstract>>
        -Long id
        +items: List~Item~
        +total(taxes: decimal) Money
        +create(Customer)$ Order
      }
      class Payable { <<interface>> +pay(Money) bool }
      class Status {
        <<enumeration>>
        OPEN
        PAID
      }
      Order : +cancel()`);
    const order = d.model.classes[named(d, 'Order').id];
    expect([order.isAbstract, order.generics]).toEqual([true, '<T>']);
    expect(order.attributeIds.map((id) => d.model.attributes[id]).map((a) => [a.name, a.type, a.visibility])).toEqual([
      ['id', 'Long', 'private'], ['items', 'List<Item>', 'public'],
    ]);
    expect(order.operationIds.map((id) => d.model.operations[id]).map((o) => [o.name, o.parameters, o.returnType, o.isStatic])).toEqual([
      ['total', [{ name: 'taxes', type: 'decimal' }], 'Money', undefined],
      ['create', [{ name: 'customer', type: 'Customer' }], 'Order', true],
      ['cancel', [], 'void', undefined],
    ].map((row) => (row[0] === 'create' ? [row[0], expect.anything(), row[2], row[3]] : row)));
    const payable = d.model.interfaces[named(d, 'Payable').id];
    expect(payable.operationIds.map((id) => d.model.operations[id].name)).toEqual(['pay']);
    expect(d.model.enums[named(d, 'Status').id].literals.map((l) => l.name)).toEqual(['OPEN', 'PAID']);
    expect(d.skipped).toEqual([]);
  });

  it('points every line the way the model does, whichever side the mark is on', async () => {
    const d = await read(`classDiagram
      Animal <|-- Duck
      Fish --|> Animal
      Swims <|.. Duck
      Order *-- "1..n" Line : contains
      Wheel --o Car
      Customer "1" --> "many" Order : places
      A ..> B
      A -- B`);
    expect(relations(d)).toEqual([
      ['Duck', 'GENERALIZATION', 'Animal', undefined, undefined, undefined],
      ['Fish', 'GENERALIZATION', 'Animal', undefined, undefined, undefined],
      ['Duck', 'REALIZATION', 'Swims', undefined, undefined, undefined],
      ['Line', 'COMPOSITION', 'Order', 'contains', '1..*', undefined],
      ['Wheel', 'AGGREGATION', 'Car', undefined, undefined, undefined],
      ['Customer', 'ASSOCIATION', 'Order', 'places', '1', '*'],
      ['A', 'DEPENDENCY', 'B', undefined, undefined, undefined],
      ['A', 'ASSOCIATION', 'B', undefined, undefined, undefined],
    ]);
    const places = Object.values(d.model.relations).find((r) => r.name === 'places')!;
    expect([places.sourceEnd?.isNavigable, places.targetEnd?.isNavigable]).toEqual([undefined, true]);
  });

  it('does not take an o in a name for a diamond', async () => {
    const d = await read('classDiagram\nTodo--Item\nItem--other');
    expect(relations(d).map((r) => r.slice(0, 3))).toEqual([['Todo', 'ASSOCIATION', 'Item'], ['Item', 'ASSOCIATION', 'other']]);
  });

  it('keeps namespaces, labels and notes', async () => {
    const d = await read(`classDiagram
      namespace shop.sales {
        class Order["Sales order"]
      }
      note for Order "Closed at<br>night"
      note "General"`);
    expect(named(d, 'Sales order').packageName).toBe('shop.sales');
    expect(d.view.nodes.filter((n) => !n.elementId).map((n) => [n.noteTitle, n.content])).toEqual([['Sales order', 'Closed at\nnight'], [undefined, 'General']]);
  });

  it('says what it leaves out', async () => {
    const d = await read('classDiagram\nclass A:::red\nstyle A fill:#f9f\nclick A href "x"\nA "lots" --> B\nnonsense here');
    expect(d.skipped.map((s) => [s.line, s.reason])).toEqual([[3, 'styling'], [4, 'interaction'], [5, 'cardinality'], [6, 'unreadable']]);
  });

  it('lays the boxes out without overlaps', async () => {
    const d = await read('classDiagram\nA <|-- B\nA <|-- C\nB --> D\nC --> D\nclass E');
    const spots = d.view.nodes.map((n) => `${n.x},${n.y}`);
    expect(new Set(spots).size).toBe(5);
    const y = (name: string) => d.view.nodes.find((n) => n.elementId === named(d, name).id)!.y;
    expect(y('A')).toBeLessThan(y('B'));
  });
});

describe('a member', () => {
  const known = (n: string) => n === 'Money';
  it.each([
    ['+String name', 'name', 'String'], ['+name String', 'name', 'String'], ['name: String', 'name', 'String'],
    ['price Money', 'price', 'Money'], ['tags: string[]', 'tags', 'string'], ['age', 'age', 'Object'],
  ])('%s', (text, name, type) => expect(readMember(text, known)).toMatchObject({ member: 'attribute', name, type }));
  it.each([
    ['getAge() int', 'getAge', 'int'], ['getAge(): int', 'getAge', 'int'], ['int getAge()', 'getAge', 'int'],
    ['all() List~Map~K, V~~', 'all', 'List<Map<K, V>>'], ['run()*', 'run', 'void'],
  ])('%s', (text, name, returnType) => expect(readMember(text, known)).toMatchObject({ member: 'operation', name, returnType }));
  it('reads a default value', () => expect(readMember('-int size = 0', known)).toMatchObject({ name: 'size', type: 'int', defaultValue: '0', visibility: 'private' }));
});
