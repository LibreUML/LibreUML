import { describe, expect, it } from 'vitest';
import { archFrame, archTitle } from '../archFrame';

describe('archFrame', () => {
  it('surrounds every part, with room for its label underneath', () => {
    const frame = archFrame([
      { x: 100, y: 50, width: 200, height: 100 },
      { x: 40, y: 300, width: 100, height: 80 },
    ])!;
    expect(frame).toEqual({ x: 12, y: 22, width: 316, height: 402 });
  });

  it('is absent while nothing is inside', () => {
    expect(archFrame([])).toBeNull();
  });
});

describe('archTitle', () => {
  it('names the level and what was opened', () => {
    expect(archTitle('CONTEXT', undefined)).toBe('System Landscape diagram');
    expect(archTitle(undefined, undefined)).toBe('System Landscape diagram');
    expect(archTitle('SYSTEM_CONTEXT', 'Tarro')).toBe('System Context diagram: Tarro');
    expect(archTitle('CONTAINER', 'Tarro')).toBe('Container diagram: Tarro');
    expect(archTitle('COMPONENT', 'App')).toBe('Component diagram: App');
  });
});
