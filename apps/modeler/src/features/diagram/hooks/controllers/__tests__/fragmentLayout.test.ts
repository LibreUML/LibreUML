import { describe, expect, it } from 'vitest';
import type { FragmentKind, IRInteractionFragment, IRMessage } from '../../../../../core/domain/vfs/vfs.types';
import { layoutFragments } from '../fragmentLayout';
import { computeSlotLayoutFor, messageYForIndex, ACTIVATION_W } from '../sequenceLayout';
import { fragmentTabText, fragmentTabWidth } from '../../../../../canvas/shapes/fragmentTab';

const centres = new Map([['a', 70], ['b', 300]]);
const fragment = (id: string, operands: string[][], extra: Partial<IRInteractionFragment> = {}): IRInteractionFragment => ({
  id, kind: 'FRAGMENT', name: id, fragmentKind: 'ALT', coveredLifelineIds: ['a', 'b'],
  operands: operands.map((messageIds, i) => ({ id: `${id}${i}`, guard: 'g', messageIds, fragmentIds: [] })), ...extra,
});

function lay(count: number, fragments: IRInteractionFragment[]) {
  const messages = Array.from({ length: count }, (_, i) => ({ id: `m${i + 1}`, sequenceNumber: i + 1 }) as IRMessage);
  const index = new Map(messages.map((m, i) => [m.id, i + 1]));
  const slots = computeSlotLayoutFor(messages, fragments);
  const boxes = layoutFragments(fragments, centres, index, slots);
  return { box: (id: string) => boxes.get(id)!, y: (n: number) => messageYForIndex(n, slots) };
}

/** Height a message's own text takes above its line. */
const LABEL = 16;

describe('the boxes of the combined fragments', () => {
  it.each<FragmentKind>(['ALT', 'LOOP', 'CRITICAL'])('the tab and the guard of %s clear the bar of the first lifeline', (fragmentKind) => {
    const { box } = lay(1, [fragment('f', [['m1']], { fragmentKind })]);
    const bar = { left: 70 - ACTIVATION_W / 2, right: 70 + ACTIVATION_W / 2 };
    expect(box('f').left + fragmentTabWidth(fragmentTabText(fragmentKind))).toBeLessThan(bar.left);
    expect(box('f').left + box('f').guardX).toBeGreaterThan(bar.right);
  });

  it('separates the operands above the message each begins with', () => {
    const { box, y } = lay(4, [fragment('f', [['m1', 'm2', 'm3'], ['m4']])]);
    const separator = box('f').top + box('f').operandTops[1];
    // A call of a lifeline to itself hangs this far below its line.
    expect(separator).toBeGreaterThan(y(3) + 24);
    expect(separator).toBeLessThan(y(4) - LABEL);
  });

  it('keeps a fragment inside the one around it, said or not', () => {
    for (const parentFragmentId of ['out', undefined]) {
      const { box } = lay(3, [fragment('out', [['m1', 'm2', 'm3']]), fragment('in', [['m1', 'm3']], { parentFragmentId })]);
      const [outer, inner] = [box('out'), box('in')];
      expect(inner.left).toBeGreaterThan(outer.left);
      expect(inner.right).toBeLessThan(outer.right);
      expect(inner.top - outer.top).toBeGreaterThanOrEqual(20);
      expect(inner.bottom).toBeLessThan(outer.bottom);
      expect([outer.depth, inner.depth]).toEqual([0, 1]);
    }
  });

  it('stays clear of the messages before and after it', () => {
    const { box, y } = lay(4, [fragment('out', [['m2', 'm3']]), fragment('in', [['m2']], { parentFragmentId: 'out' })]);
    expect(box('out').top).toBeGreaterThan(y(1) + 10);
    expect(box('out').bottom).toBeLessThan(y(4) - LABEL);
  });

  it('gives an empty operand its own room, first or last', () => {
    const last = lay(2, [fragment('f', [['m1'], []])]);
    expect(last.box('f').top + last.box('f').operandTops[1]).toBeGreaterThan(last.y(1) + 10);
    expect(last.box('f').bottom).toBeLessThan(last.y(2) - LABEL);
    const first = lay(2, [fragment('f', [[], ['m2']])]);
    expect(first.box('f').operandTops[0]).toBe(0);
    expect(first.box('f').operandTops[1]).toBeGreaterThan(20);
    expect(first.box('f').top).toBeGreaterThan(first.y(1) + 10);
  });

  it('draws one with no messages at all, and survives a loop of parents', () => {
    const { box } = lay(0, [fragment('f', [[], []])]);
    expect(box('f').operandTops).toEqual([0, 34]);
    const round = lay(1, [fragment('p', [['m1']], { parentFragmentId: 'q' }), fragment('q', [['m1']], { parentFragmentId: 'p' })]);
    expect(round.box('p')).toBeDefined();
  });
});
