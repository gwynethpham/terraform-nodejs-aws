import axios, { AxiosError, InternalAxiosRequestConfig, isAxiosError } from 'axios';
import { useAuthStore } from '../store/authStore';
import type { ApiEnvelope, ApiError, AuthResponse } from '../types/api';

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || '/api';
export const API_BASE_URL = /^https?:\/\/[^/]+$/i.test(configuredApiBaseUrl)
  ? `${configuredApiBaseUrl}/api`
  : configuredApiBaseUrl;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const NO_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh'];

/**
 * One in-flight refresh shared by every request that hit a 401 at the same time.
 * The backend rotates refresh tokens and treats reuse as theft, so two parallel
 * refreshes with the same token would sign the user out.
 */
let refreshPromise: Promise<string> | null = null;

function refreshAccessToken(): Promise<string> {
  refreshPromise ??= (async () => {
    const refreshToken = useAuthStore.getState().refreshToken;
    if (!refreshToken) throw new Error('No refresh token');
    // Plain axios (not apiClient) so this call skips the interceptors.
    const { data } = await axios.post<ApiEnvelope<AuthResponse>>(`${API_BASE_URL}/auth/refresh`, { refreshToken });
    useAuthStore.getState().setAuth(data.data);
    return data.data.accessToken;
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isAuthPath = NO_REFRESH_PATHS.some((p) => original?.url?.includes(p));

    if (error.response?.status !== 401 || !original || original._retry || isAuthPath) {
      return Promise.reject(error);
    }

    original._retry = true;
    try {
      const token = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${token}`;
      return apiClient(original);
    } catch (refreshError) {
      useAuthStore.getState().clearAuth();
      return Promise.reject(refreshError);
    }
  },
);

/** Extracts a human-readable message from an API/network error. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError<ApiError>(error)) {
    return error.response?.data?.message ?? (error.response ? fallback : 'Cannot reach the server.');
  }
  return error instanceof Error ? error.message : fallback;
}
