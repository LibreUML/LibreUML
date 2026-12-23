/**
 * ArchitectureImpact — the number and the list, with certain and possible kept
 * apart, over the sample repository.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ArchitectureImpact from '../ArchitectureImpact';
import { expensesModel } from '../../../../../core/architecture/__tests__/fixtures';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { total?: number }) => (o?.total === undefined ? k : `${k}:${o.total}`),
  }),
}));

describe('ArchitectureImpact', () => {
  it('counts and lists who is reached, with the relation that carries it', () => {
    render(<ArchitectureImpact model={expensesModel()} elementId="db" />);

    expect(screen.getByText('architecture.impact.affected:4')).toBeTruthy();
    const items = [...screen.getByTestId('arch-impact-affected').children].map((li) => li.textContent);
    expect(items[0]).toBe('App móvil — Lee y escribe → Base local');
    expect(items).toHaveLength(4);
    expect(screen.queryByTestId('arch-impact-possibly')).toBeNull();
    expect(screen.queryByText('architecture.impact.none')).toBeNull();
  });

  it('says nothing uses it, and still shows who might', () => {
    render(<ArchitectureImpact model={expensesModel()} elementId="ui" />);

    expect(screen.getByText('architecture.impact.none')).toBeTruthy();
    expect(screen.queryByTestId('arch-impact-affected')).toBeNull();
    expect(screen.getByText('architecture.impact.possibly:1')).toBeTruthy();
    expect(screen.getByTestId('arch-impact-possibly').textContent).toContain('Usuario');
  });
});
