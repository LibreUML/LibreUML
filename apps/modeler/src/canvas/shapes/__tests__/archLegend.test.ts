import { describe, expect, it } from 'vitest';
import { archLegendRows } from '../archLegend';

const element = (elementType: string, external = false) => ({ elementType, external });

describe('archLegendRows', () => {
  it('lists only what the diagram draws, once each, in a fixed order', () => {
    const rows = archLegendRows(
      [element('SYSTEM', true), element('PERSON'), element('SYSTEM'), element('SYSTEM')],
      [{ dashed: false }, { dashed: false }],
    );
    expect(rows.map((r) => r.label)).toEqual(['Person', 'Software System', 'External system', 'Relationship']);
    expect(rows[2].fill).toBe('#999999');
  });

  it('explains a dashed line only when there is one', () => {
    expect(archLegendRows([element('CONTAINER')], [{ dashed: true }]).map((r) => [r.label, r.dashed])).toEqual([
      ['Container (runs or stores something)', undefined],
      ['Summarises inner relationships', true],
    ]);
  });

  it('is empty for an empty diagram', () => {
    expect(archLegendRows([], [])).toEqual([]);
  });
});
