import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthResponse, User } from '../types/api';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  setAuth: (payload: AuthResponse) => void;
  setUser: (user: User) => void;
  clearAuth: () => void;
}

/**
 * Persisted to localStorage so sessions survive reloads.
 * Trade-off: tokens in localStorage are readable by any script on the page, so keep XSS
 * defenses tight (no dangerouslySetInnerHTML with user content, strict CSP in production).
 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      setAuth: ({ accessToken, refreshToken, user }) => set({ accessToken, refreshToken, user }),
      setUser: (user) => set({ user }),
      clearAuth: () => set({ accessToken: null, refreshToken: null, user: null }),
    }),
    { name: 'terraform-nodejs-aws-auth', version: 1 },
  ),
);

export const useIsAuthenticated = () => useAuthStore((s) => s.accessToken !== null);
