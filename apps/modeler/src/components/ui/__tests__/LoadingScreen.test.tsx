// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import LoadingScreen from '../LoadingScreen';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('LoadingScreen', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('says it is loading, and explains the wait only when it gets long', () => {
    vi.useFakeTimers();
    render(<LoadingScreen />);
    expect(screen.getByRole('status').textContent).toContain('loadingScreen.title');
    expect(screen.queryByText('loadingScreen.slow')).toBeNull();
    act(() => { vi.advanceTimersByTime(6000); });
    expect(screen.queryByText('loadingScreen.slow')).not.toBeNull();
  });
});
