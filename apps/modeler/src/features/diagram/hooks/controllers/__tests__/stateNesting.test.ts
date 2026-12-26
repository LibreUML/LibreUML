import { describe, it, expect } from 'vitest';
import { planStateCreation, planStateDrag, planStateReturn, stateAt, stateBoxes, withDescendants } from '../stateNesting';
import type { SemanticModel, ViewNode } from '../../../../../core/domain/vfs/vfs.types';

const vertex = (id: string, vertexType = 'STATE', extra: object = {}) =>
  ({ id, kind: 'STATE_VERTEX', vertexType, stateMachineId: 'm', name: id, ...extra });

const model = (extra: object = {}) => ({
  stateVertices: {
    active: vertex('active'),
    paying: vertex('paying'),
    card: vertex('card'),
    other: vertex('other'),
    start: vertex('start', 'INITIAL'),
  },
  ...extra,
}) as unknown as SemanticModel;

const vn = (id: string, x: number, y: number, extra: Partial<ViewNode> = {}): ViewNode =>
  ({ id: `v-${id}`, elementId: id, x, y, ...extra });

const nested: ViewNode[] = [
  vn('active', 100, 100),
  vn('paying', 20, 60, { parentPackageId: 'v-active' }),
  vn('card', 10, 50, { parentPackageId: 'v-paying' }),
  vn('other', 800, 100),
];

describe('composite state boxes', () => {
  it('is drawn at the size the user gave it, and no smaller than what it holds', () => {
    const sized = (width: number) => stateBoxes([vn('active', 100, 100, { width, height: width }), ...nested.slice(1)], model()).get('v-active')!;
    expect(sized(600)).toMatchObject({ width: 600, height: 600 });
    expect(sized(10).width).toBe(sized(10).minWidth);
    expect(sized(10).width).toBeGreaterThan(10);
  });

  it('grows to hold what is inside, however deep, and places it on the canvas', () => {
    const boxes = stateBoxes(nested, model());
    const [active, paying, card] = ['v-active', 'v-paying', 'v-card'].map((id) => boxes.get(id)!);

    expect(card).toMatchObject({ x: 130, y: 210, depth: 2, holds: false });
    expect(paying.width).toBeGreaterThanOrEqual(10 + card.width + 16);
    expect(paying.height).toBeGreaterThanOrEqual(50 + card.height + 16);
    expect(active.width).toBeGreaterThanOrEqual(20 + paying.width + 16);
    expect(active).toMatchObject({ x: 100, y: 100, depth: 0, holds: true });
    expect(boxes.get('v-other')!.width).toBeLessThan(active.width);
  });

  it('picks the innermost state under a point, never an excluded one or a pseudostate', () => {
    const boxes = stateBoxes([...nested, vn('start', 850, 110)], model());
    expect(stateAt(boxes, { x: 140, y: 220 })!.viewId).toBe('v-card');
    expect(stateAt(boxes, { x: 140, y: 220 }, new Set(['v-card']))!.viewId).toBe('v-paying');
    expect(stateAt(boxes, { x: 855, y: 115 })!.viewId).toBe('v-other');
    expect(stateAt(boxes, { x: 5, y: 5 })).toBeUndefined();
  });

  it('counts everything inside as part of what is moved', () => {
    expect(withDescendants(nested, ['v-active'])).toEqual(new Set(['v-active', 'v-paying', 'v-card']));
  });
});

describe('dragging states in and out', () => {
  const drag = (moves: Record<string, [number, number]>, nodes = nested) =>
    planStateDrag(nodes, model(), new Map(Object.entries(moves).map(([id, [x, y]]) => [`v-${id}`, { x, y }])));

  it('says nothing about a move that changes no holder', () => {
    expect(drag({ other: [900, 300] })).toBeNull();
    expect(drag({ paying: [125, 165] })).toBeNull();
    // Carrying a composite somewhere else takes its insides as they are.
    expect(drag({ active: [400, 400] })).toBeNull();
  });

  it('takes a state dropped on another inside it, relative to it and clear of its name', () => {
    const plan = drag({ other: [110, 101] })!;
    expect(plan.holders).toEqual(new Map([['other', 'active']]));
    expect(plan.places.get('v-other')).toEqual({ x: 10, y: 38, parentPackageId: 'v-active' });
  });

  it('frees a state dragged out, in canvas coordinates', () => {
    const plan = drag({ paying: [900, 500] })!;
    expect(plan.holders).toEqual(new Map([['paying', undefined]]));
    expect(plan.places.get('v-paying')).toEqual({ x: 900, y: 500, parentPackageId: null });
  });

  it('never puts a composite inside itself', () => {
    // Its centre now lies where one of its own children was.
    const plan = drag({ active: [60, 120] });
    expect(plan).toBeNull();
  });

  it('does not take in a state of another machine', () => {
    const two = model();
    two.stateVertices!.other = { ...two.stateVertices!.other, stateMachineId: 'another' };
    expect(planStateDrag(nested, two, new Map([['v-other', { x: 110, y: 101 }]]))).toBeNull();
  });

  it('keeps a child that stays from covering its holder\'s name', () => {
    const plan = drag({ paying: [120, 105] })!;
    expect(plan.holders.size).toBe(0);
    expect(plan.places.get('v-paying')).toEqual({ x: 20, y: 38, parentPackageId: 'v-active' });
  });
});

describe('creating inside a state', () => {
  it('belongs to the state under it, and to none on empty canvas', () => {
    expect(planStateCreation(nested, model(), { x: 832, y: 132 }, { x: 820, y: 120 }))
      .toMatchObject({ parentViewId: 'v-other', parentElementId: 'other', x: 20, y: 38 });
    expect(planStateCreation(nested, model(), { x: 32, y: 32 }, { x: 20, y: 20 })).toBeNull();
  });
});

describe('bringing a vertex back to a diagram', () => {
  const nestedModel = () => {
    const m = model();
    m.stateVertices!.paying = { ...m.stateVertices!.paying, parentStateId: 'active' };
    return m;
  };

  it('puts it inside the state that holds it in the model, wherever it was dropped', () => {
    expect(planStateReturn([nested[0]], nestedModel(), 'paying', { x: 900, y: 20 }))
      .toEqual({ parentViewId: 'v-active', x: 800, y: 38 });
  });

  it('leaves it where it was dropped when that state is not drawn', () => {
    expect(planStateReturn([nested[3]], nestedModel(), 'paying', { x: 10, y: 10 })).toBeNull();
    expect(planStateReturn(nested, nestedModel(), 'other', { x: 10, y: 10 })).toBeNull();
  });
});
