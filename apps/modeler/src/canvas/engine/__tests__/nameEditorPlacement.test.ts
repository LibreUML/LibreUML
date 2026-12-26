import { describe, expect, it } from 'vitest';
import type { AnyNodeViewModel } from '../../../adapters/view-models/node.view-model';
import { nameEditorPlacement } from '../nameEditorPlacement';

const vm = (__brand: string, extra: object = {}) => ({ __brand, ...extra }) as unknown as AnyNodeViewModel;
const at = { x: 100, y: 200 };

describe('nameEditorPlacement', () => {
  it.each([
    ['an actor, under the figure', vm('actor'), 110, { x: 100, y: 284 }],
    ['a use case, in the middle of the ellipse', vm('useCase'), 60, { x: 116, y: 223.5 }],
    ['a lifeline, in the head and not down the line', vm('lifeline', { headHeight: 40 }), 360, { x: 104, y: 213.5 }],
    ['a partition, at its header and not down the lane', vm('activityPartition'), 600, { x: 100, y: 200 }],
    ['a message pointing right', vm('message', { length: 80, isSelfMessage: false }), 20, { x: 100, y: 182 }],
    ['a message pointing left', vm('message', { length: -80, isSelfMessage: false }), 20, { x: 20, y: 182 }],
    ['a self message, beside its loop', vm('message', { length: 0, isSelfMessage: true }), 30, { x: 144, y: 206 }],
    ['a module, in the tab above it', vm('ucModule'), 200, { x: 104, y: 188, screenDy: -12 }],
    ['a class, on its name line', vm('class'), 100, { x: 110, y: 215 }],
  ])('places the editor of %s', (_case, viewModel, height, expected) => {
    expect(nameEditorPlacement(viewModel, at, height)).toEqual(expected);
  });
});
