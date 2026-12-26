import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import ProtectedRoute from '../ProtectedRoute';
import { useAuthStore } from '../../store/auth.store';

const open = (state: { isLoading: boolean; isLocalMode: boolean; isAuthenticated: boolean }) => {
  useAuthStore.setState(state);
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/login" element={<p>sign in</p>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<p>the editor</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

afterEach(cleanup);

describe('the way into the editor', () => {
  it('opens at once for someone working locally, while the session is still being checked', () => {
    open({ isLoading: true, isLocalMode: true, isAuthenticated: false });
    expect(screen.getByText('the editor')).toBeTruthy();
  });

  it('waits for the check before deciding about anyone else', () => {
    open({ isLoading: true, isLocalMode: false, isAuthenticated: false });
    expect(screen.queryByText('the editor')).toBeNull();
    expect(screen.queryByText('sign in')).toBeNull();
  });

  it('asks to sign in when there is no session and no local choice', () => {
    open({ isLoading: false, isLocalMode: false, isAuthenticated: false });
    expect(screen.getByText('sign in')).toBeTruthy();
  });
});
