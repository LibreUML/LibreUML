import { create } from 'zustand';
import { getMe, login as apiLogin, logout as apiLogout } from '../../../api/auth.api';
import type { UserResponse } from '../../../api/types';
import { track, identify, resetIdentity } from '../../telemetry/posthog.client';

/** The last thing the reader chose was to work without an account. */
const LOCAL_MODE_KEY = 'libreuml-local-mode';

const rememberedLocalMode = (): boolean => {
  try {
    return localStorage.getItem(LOCAL_MODE_KEY) === '1';
  } catch {
    return false; // storage blocked: ask again, as before
  }
};

const rememberLocalMode = (on: boolean): void => {
  try {
    if (on) localStorage.setItem(LOCAL_MODE_KEY, '1');
    else localStorage.removeItem(LOCAL_MODE_KEY);
  } catch {
    // Not being remembered is the only cost.
  }
};

interface AuthStoreState {
  user: UserResponse | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isLocalMode: boolean;
  error: string | null;

  checkSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
  enterLocalMode: () => void;
}

export const useAuthStore = create<AuthStoreState>()((set) => ({
  // Start in loading state so ProtectedRoute shows a spinner until the
  // initial checkSession() call resolves on mount (success or 401).
  user: null,
  isAuthenticated: false,
  isLoading: true,
  isLocalMode: rememberedLocalMode(),
  error: null,

  checkSession: async () => {
    set({ isLoading: true, error: null });
    try {
      const user = await getMe();
      rememberLocalMode(false);
      set({ user, isAuthenticated: true, isLoading: false, isLocalMode: false });
    } catch {
      // 401 = no active session — expected, not an error state
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      await apiLogin({ email, password });
      const user = await getMe();
      rememberLocalMode(false);
      set({ user, isAuthenticated: true, isLoading: false, isLocalMode: false });
      identify(user.id);
      track('login_success', { method: 'email' });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Login failed. Please try again.';
      set({ error: message, isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    set({ isLoading: true });
    // Best-effort server invalidation — if the network call fails, local state
    // is still cleared. The user is signed out locally regardless.
    try {
      await apiLogout();
    } catch {
      // intentionally swallowed
    }
    rememberLocalMode(false);
    set({ user: null, isAuthenticated: false, isLoading: false, error: null, isLocalMode: false });
    resetIdentity();
  },

  clearError: () => set({ error: null }),

  enterLocalMode: () => {
    rememberLocalMode(true);
    set({ isLocalMode: true });
  },
}));

// Subscribe to the session-expired event fired by client.ts on refresh failure
window.addEventListener('auth:session-expired', () => {
  useAuthStore.setState({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    error: null,
  });
});
