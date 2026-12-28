// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BackToLocalButton from '../BackToLocalButton';
import { useAuthStore } from '../../store/auth.store';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('BackToLocalButton', () => {
  afterEach(cleanup);

  it('leaves a server page for the editor, working locally', () => {
    useAuthStore.setState({ isLocalMode: false });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<BackToLocalButton />} />
          <Route path="/" element={<p>the editor</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'auth.backToLocal' }));
    expect(screen.getByText('the editor')).toBeTruthy();
    expect(useAuthStore.getState().isLocalMode).toBe(true);
  });
});
