import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErNotationPill from '../ErNotationPill';
import { useVFSStore } from '../../../../../store/project-vfs.store';
import { useWorkspaceStore } from '../../../../../store/workspace.store';

const setNotation = vi.fn();
const setStyle = vi.fn();
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../hooks/controllers/erCommands', () => ({
  setErNotation: (...a: unknown[]) => setNotation(...a),
  setErChenStyle: (...a: unknown[]) => setStyle(...a),
}));

const load = (content: Record<string, unknown>) =>
  act(() => {
    useVFSStore.setState({
      project: { nodes: { f: { id: 'f', type: 'FILE', diagramType: 'ER_DIAGRAM', content: { nodes: [], edges: [], ...content } } } },
    } as never);
    useWorkspaceStore.setState({ activeTabId: 'f' } as never);
  });

beforeEach(() => {
  setNotation.mockClear();
  setStyle.mockClear();
});
afterEach(cleanup);

describe('ErNotationPill', () => {
  it('Chen offers the cardinality style, with the default marked', () => {
    load({});
    render(<ErNotationPill />);
    const group = screen.getByTestId('er-cardinality-style');
    expect(within(group).getByRole('radio', { name: 'er.cardinalityStyle.minmax' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('er.cardinalityStyle.hint.minmax')).toBeTruthy();

    fireEvent.click(within(group).getByRole('radio', { name: 'er.cardinalityStyle.ratio' }));
    expect(setStyle).toHaveBeenCalledWith('f', 'RATIO');
    fireEvent.click(within(group).getByRole('radio', { name: 'er.cardinalityStyle.minmax' })); // already active
    expect(setStyle).toHaveBeenCalledTimes(1);
  });

  it('shows the stored style and its hint', () => {
    load({ erChenCardinalityStyle: 'RATIO' });
    render(<ErNotationPill />);
    expect(screen.getByText('er.cardinalityStyle.hint.ratio')).toBeTruthy();
  });

  it("crow's foot has no cardinality style", () => {
    load({ erNotation: 'CROWS_FOOT' });
    render(<ErNotationPill />);
    expect(screen.queryByTestId('er-cardinality-style')).toBeNull();
    fireEvent.click(within(screen.getByTestId('er-notation-switch')).getByRole('radio', { name: 'er.notation.chen' }));
    expect(setNotation).toHaveBeenCalledWith('f', 'CHEN');
  });
});
