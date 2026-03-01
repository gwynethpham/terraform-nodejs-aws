import { apiClient } from './apiClient';
import { useAuthStore } from '../store/authStore';
import type { ApiEnvelope, AuthResponse, LoginRequest, RegisterRequest, User } from '../types/api';

export const authService = {
  async register(body: RegisterRequest): Promise<AuthResponse> {
    const { data } = await apiClient.post<ApiEnvelope<AuthResponse>>('/auth/register', body);
    return data.data;
  },

  async login(body: LoginRequest): Promise<AuthResponse> {
    const { data } = await apiClient.post<ApiEnvelope<AuthResponse>>('/auth/login', body);
    return data.data;
  },

  async getMe(): Promise<User> {
    const { data } = await apiClient.get<ApiEnvelope<User>>('/auth/me');
    return data.data;
  },

  /** Signs out this browser's session only (other devices stay signed in). */
  async logout(): Promise<void> {
    const refreshToken = useAuthStore.getState().refreshToken;
    await apiClient.post('/auth/logout', refreshToken ? { refreshToken } : {});
  },

  async deleteAccount(): Promise<void> {
    await apiClient.delete('/auth/account');
  },
};
