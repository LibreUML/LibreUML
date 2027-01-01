/** A system boundary frames: it offers no connection marks, and only a note may be linked to it. */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useConnectionDraw } from '../useConnectionDraw';

const boundary = { x: 100, y: 0, width: 400, height: 300 };
const bounds = new Map([
  ['box', boundary],
  ['actor', { x: 0, y: 0, width: 50, height: 80 }],
  ['note', { x: 600, y: 0, width: 100, height: 60 }],
]);
const nodes = [
  { id: 'box', data: { __brand: 'systemBoundary', name: 'S' } },
  { id: 'actor', data: { __brand: 'actor', name: 'A' } },
  { id: 'note', data: { content: 'n' } },
];

function setup() {
  let pointer = { x: 0, y: 0 };
  const stage = { getRelativePointerPosition: () => pointer, draggable: vi.fn() };
  const onConnect = vi.fn();
  const onDropEmpty = vi.fn();
  // Held across renders, as the canvas holds them.
  const stageRef = { current: stage } as never;
  const boundsMapRef = { current: bounds };
  const view = renderHook(() =>
    useConnectionDraw({
      stageRef,
      boundsMapRef,
      nodes: nodes as never,
      activeTabId: 'f',
      onConnect,
      onDropEmpty,
    }),
  );
  const fire = (name: 'onMouseDown' | 'onMouseMove' | 'onMouseUp', x: number, y: number) => {
    pointer = { x, y };
    act(() => view.result.current.stageHandlers[name]({ evt: { button: 0 } } as never));
  };
  const drag = (from: [number, number], to: [number, number]) => {
    fire('onMouseDown', ...from);
    fire('onMouseMove', ...to);
    fire('onMouseUp', ...to);
  };
  return { view, fire, drag, onConnect, onDropEmpty };
}

describe('system boundary connections', () => {
  it('shows no marks on hover, and says it is hovered', () => {
    const { view, fire } = setup();
    fire('onMouseMove', 300, 150);
    expect(view.result.current.hoveredNodeAnchors).toEqual([]);
    expect(view.result.current.hoveredBoundaryId).toBe('box');
  });

  it('starts no line from its border', () => {
    const { view, fire } = setup();
    fire('onMouseDown', 100, 150);
    expect(view.result.current.isConnecting).toBe(false);
  });

  it('takes a line from a note', () => {
    const { drag, onConnect } = setup();
    drag([600, 30], [300, 150]);
    expect(onConnect.mock.calls[0]?.slice(0, 2)).toEqual(['note', 'box']);
  });

  it('counts as empty canvas for anything else', () => {
    const { drag, onConnect, onDropEmpty } = setup();
    drag([50, 40], [300, 150]);
    expect(onConnect).not.toHaveBeenCalled();
    expect(onDropEmpty).toHaveBeenCalledWith('actor', { x: 300, y: 150 });
  });
});
