import { describe, expect, it } from 'vitest';
import { archFrame, archTitle } from '../archFrame';
import { archTag } from '../ArchElementShape';
import { archLegendRows } from '../archLegend';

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
    expect(archTitle('SYSTEM_CONTEXT', 'Gastos')).toBe('System Context diagram: Gastos');
    expect(archTitle('CONTAINER', 'Gastos')).toBe('Container diagram: Gastos');
    expect(archTitle('CONTAINER', 'Gastos', 'es', true)).toMatch(/: Gastos \(vista parcial\)$/);
    expect(archTitle('COMPONENT', 'App')).toBe('Component diagram: App');
  });
});

describe('the drawing in Spanish', () => {
  it('titles, tags and keys the diagram without English words', () => {
    expect(archTitle('SYSTEM_CONTEXT', 'Gastos', 'es')).toBe('Diagrama de contexto del sistema: Gastos');
    expect(archTag({ elementType: 'CONTAINER', external: false, technology: 'Kotlin', lifecycle: 'PROPOSED', language: 'es' }))
      .toBe('[Contenedor: Kotlin] (propuesto)');
    expect(archTag({ elementType: 'SYSTEM', external: true, language: 'es' })).toBe('[Sistema de software] (externo)');
    expect(archLegendRows([{ elementType: 'PERSON', external: true }], [{ dashed: false }, { dashed: true }], 'es').map((r) => r.label))
      .toEqual(['Persona externa', 'Relación', 'Resume relaciones internas']);
  });
});
