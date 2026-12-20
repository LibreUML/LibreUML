import { describe, it, expect, vi } from 'vitest';

vi.mock('react-konva');
vi.mock('../measureText', () => ({ measureTextWidth: (t: string) => t.length * 7 }));
vi.mock('../../tokens/colors', () => ({
  resolveErColors: () => ({
    bg: '#fff', headerBg: '#eee', border: '#000', text: '#000', textMuted: '#666',
    relBg: '#fff', relBorder: '#000', attrBg: '#fff', attrBorder: '#000',
  }),
}));

import { render } from '@testing-library/react';
import ErEntityShape, { computeErEntityLayout, getErEntityShapeSize } from '../ErEntityShape';
import ErRelationshipShape, { computeErRelationshipLayout } from '../ErRelationshipShape';
import ErAttributeShape, { computeErAttributeLayout } from '../ErAttributeShape';
import { erRowLabel } from '../erShared';
import { getShapeSize } from '../../ShapeRouter';
import type {
  ErAttributeViewModel, ErEntityViewModel, ErRelationshipViewModel, ErRowVM,
} from '../../../adapters/view-models/node.view-model';

const row = (over: Partial<ErRowVM> = {}): ErRowVM => ({
  id: 'r', label: 'name', isKey: false, isPartialKey: false, isMultivalued: false, isDerived: false, depth: 0, ...over,
});
const entity = (over: Partial<ErEntityViewModel> = {}): ErEntityViewModel => ({
  __brand: 'erEntity', id: 'v', domainId: 'e', name: 'Student', notation: 'CROWS_FOOT',
  isWeak: false, rows: [], ...over,
});
const rel = (over: Partial<ErRelationshipViewModel> = {}): ErRelationshipViewModel => ({
  __brand: 'erRelationship', id: 'v', domainId: 'r', name: 'enrolls', notation: 'CHEN',
  isIdentifying: false, rows: [], participantCount: 2, ...over,
});
const attr = (over: Partial<ErAttributeViewModel> = {}): ErAttributeViewModel => ({
  __brand: 'erAttribute', id: 'v', domainId: 'a', name: 'id',
  isKey: false, isPartialKey: false, isMultivalued: false, isDerived: false, ...over,
});

describe('erRowLabel', () => {
  it('marks multivalued {x}, derived /x and appends the type', () => {
    expect(erRowLabel({ label: 'tel', isMultivalued: true, isDerived: false })).toBe('{tel}');
    expect(erRowLabel({ label: 'age', isMultivalued: false, isDerived: true, dataType: 'INT' })).toBe('/age: INT');
  });
});

describe('ErEntityShape layout', () => {
  it('crow\'s foot grows with the number of rows', () => {
    const a = computeErEntityLayout(entity({ rows: [row()] }));
    const b = computeErEntityLayout(entity({ rows: [row(), row({ id: 'r2' }), row({ id: 'r3' })] }));
    expect(b.height - a.height).toBeCloseTo(2 * a.rowH);
    expect(a.headerH).toBe(28);
  });

  it('crow\'s foot widens for long names and indented rows', () => {
    const narrow = computeErEntityLayout(entity());
    const wide = computeErEntityLayout(entity({ name: 'A very long entity name indeed', rows: [row({ depth: 2 })] }));
    expect(wide.width).toBeGreaterThan(narrow.width);
    expect(narrow.width).toBeGreaterThanOrEqual(160);
  });

  it('Chen is a fixed-height rectangle that only grows in width', () => {
    const small = computeErEntityLayout(entity({ notation: 'CHEN' }));
    const long = computeErEntityLayout(entity({ notation: 'CHEN', name: 'Extremely long entity name here' }));
    expect(small).toMatchObject({ width: 140, height: 56 });
    expect(long.width).toBeGreaterThan(140);
    expect(long.height).toBe(56);
  });

  it('is reachable through the shared getShapeSize router', () => {
    const vm = entity({ rows: [row()] });
    expect(getShapeSize(vm)).toEqual(getErEntityShapeSize(vm));
  });

  it('renders without throwing in both notations, weak and strong', () => {
    for (const notation of ['CHEN', 'CROWS_FOOT'] as const) {
      for (const isWeak of [false, true]) {
        expect(() => render(
          <ErEntityShape viewModel={entity({ notation, isWeak, rows: [row({ isKey: true })] })} x={0} y={0} selected />,
        )).not.toThrow();
      }
    }
  });
});

describe('ErRelationshipShape layout', () => {
  it('Chen diamond has a minimum size and grows with the name', () => {
    expect(computeErRelationshipLayout(rel())).toMatchObject({ width: 130, height: 72 });
    expect(computeErRelationshipLayout(rel({ name: 'is responsible for' })).width).toBeGreaterThan(130);
  });

  it('crow\'s foot is a pill without attributes and a compact table with them', () => {
    const pill = computeErRelationshipLayout(rel({ notation: 'CROWS_FOOT' }));
    const table = computeErRelationshipLayout(rel({ notation: 'CROWS_FOOT', rows: [row(), row({ id: 'r2' })] }));
    expect(pill.height).toBe(26);
    expect(table.height).toBeGreaterThan(pill.height);
  });

  it("crow's foot: only a binary relationship is a bare label, and connecting its second end never moves it", () => {
    const widths = [0, 1, 2, 3].map(
      (participantCount) => computeErRelationshipLayout(rel({ notation: 'CROWS_FOOT', participantCount })),
    );
    expect(widths.map((l) => l.inline)).toEqual([false, false, true, false]);
    expect(new Set(widths.map((l) => l.width)).size).toBe(1);
    expect(computeErRelationshipLayout(rel({ notation: 'CROWS_FOOT', name: '', participantCount: 2 })).width).toBeGreaterThanOrEqual(56);
  });

  it('renders identifying and plain relationships', () => {
    for (const isIdentifying of [false, true]) {
      expect(() => render(<ErRelationshipShape viewModel={rel({ isIdentifying })} x={0} y={0} />)).not.toThrow();
    }
  });
});

describe('ErAttributeShape layout', () => {
  it('has a minimum oval and grows with the name', () => {
    expect(computeErAttributeLayout(attr())).toMatchObject({ width: 112, height: 40 });
    expect(computeErAttributeLayout(attr({ name: 'a_really_long_attribute_name' })).width).toBeGreaterThan(112);
  });

  it('renders key, partial key, multivalued and derived variants', () => {
    for (const over of [{ isKey: true }, { isPartialKey: true }, { isMultivalued: true }, { isDerived: true }]) {
      expect(() => render(<ErAttributeShape viewModel={attr(over)} x={0} y={0} />)).not.toThrow();
    }
  });
});
