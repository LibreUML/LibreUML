import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErTourCard from '../ErTourCard';
import { detectErTourSteps, readErTour } from '../erTour';
import { useUiStore } from '../../../../../store/uiStore';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const view = (erNotation?: 'CROWS_FOOT') =>
  ({ diagramId: 'f', erNotation, edges: [], nodes: ['A', 'B', 'R'].map((id) => ({ id: `v${id}`, elementId: id, x: 0, y: 0 })) }) as never;

const model = {
  erEntities: { A: { id: 'A', attributeIds: ['k'] }, B: { id: 'B', attributeIds: [] } },
  erAttributes: { k: { id: 'k', isKey: true } },
  relations: {
    p: { id: 'p', kind: 'ER_PARTICIPATION', sourceId: 'R', targetId: 'A' },
    q: { id: 'q', kind: 'ER_PARTICIPATION', sourceId: 'R', targetId: 'B' },
  },
} as never;

beforeEach(() => {
  // The test environment has no localStorage of its own.
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  useUiStore.setState({ isGetStartedOpen: false, activeModal: null });
});
afterEach(cleanup);

describe('ER onboarding guide', () => {
  it('detects what the diagram already shows', () => {
    const session = { activeModal: null, startNotation: 'CHEN' as const, hasUndone: false };
    expect(detectErTourSteps(model, view(), session)).toEqual(['entities', 'key', 'relate']);
    expect(detectErTourSteps(model, view('CROWS_FOOT'), { ...session, activeModal: 'export-modal', hasUndone: true })).toEqual(
      ['entities', 'key', 'relate', 'fix', 'notation', 'export'],
    );
  });

  it('opens by itself, keeps ticked steps, and stays closed once closed', () => {
    const { rerender, unmount } = render(<ErTourCard view={view()} localModel={model} />);
    expect(screen.getByTestId('er-tour-notation').textContent).toBe('er.notation.chen');
    rerender(<ErTourCard view={view('CROWS_FOOT')} localModel={model} />);
    expect(screen.getByTestId('er-tour-notation').textContent).toBe('er.notation.crowsFoot');
    expect(screen.getByTestId('er-tour').textContent).toContain('er.tour.symbols.crows.entity');
    expect(screen.getByTestId('er-tour').textContent).toContain('4/7');

    rerender(<ErTourCard view={view()} localModel={model} />);
    expect(screen.getByTestId('er-tour').textContent).toContain('4/7'); // going back to Chen keeps the tick

    fireEvent.click(screen.getByLabelText('er.tour.minimize'));
    expect(screen.getByTestId('er-tour').querySelector('ol')).toBeNull();
    fireEvent.click(screen.getByLabelText('er.tour.expand'));

    fireEvent.click(screen.getByLabelText('er.tour.close'));
    expect(screen.queryByTestId('er-tour')).toBeNull();
    expect(readErTour().dismissed).toBe(true);
    unmount();

    render(<ErTourCard view={view()} localModel={model} />);
    expect(screen.queryByTestId('er-tour')).toBeNull();
    act(() => useUiStore.getState().openGetStarted()); // the activity bar button
    expect(screen.getByTestId('er-tour')).toBeTruthy();
  });

  it('leaving the file hides the guide without dismissing it', () => {
    render(<ErTourCard view={view()} localModel={model} />).unmount();
    expect(useUiStore.getState().isGetStartedOpen).toBe(false);
    expect(readErTour().dismissed).toBe(false);
  });
});
