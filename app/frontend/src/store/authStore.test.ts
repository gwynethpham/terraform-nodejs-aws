import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from './authStore';
import type { AuthResponse, User } from '../types/api';

const user = { id: 'u1', email: 'jane@example.com', displayName: 'Jane', role: 'user', isActive: true } as User;
const auth = { accessToken: 'access', refreshToken: 'refresh', expiresIn: 900, user } as AuthResponse;

describe('useAuthStore', () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
    localStorage.clear();
  });

  it('stores tokens and user on setAuth', () => {
    useAuthStore.getState().setAuth(auth);
    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'access', refreshToken: 'refresh', user });
  });

  it('persists the session to localStorage', () => {
    useAuthStore.getState().setAuth(auth);
    const persisted = JSON.parse(localStorage.getItem('terraform-nodejs-aws-auth') ?? '{}');
    expect(persisted.state.accessToken).toBe('access');
  });

  it('updates only the user on setUser', () => {
    useAuthStore.getState().setAuth(auth);
    useAuthStore.getState().setUser({ ...user, displayName: 'Janet' });
    expect(useAuthStore.getState().accessToken).toBe('access');
    expect(useAuthStore.getState().user?.displayName).toBe('Janet');
  });

  it('wipes everything on clearAuth', () => {
    useAuthStore.getState().setAuth(auth);
    useAuthStore.getState().clearAuth();
    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, refreshToken: null, user: null });
  });
});
