import axios, { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, getErrorMessage } from './apiClient';
import { useAuthStore } from '../store/authStore';

function response(config: InternalAxiosRequestConfig, status: number, data: unknown) {
  const res = { data, status, statusText: String(status), headers: {}, config };
  if (status >= 400) {
    throw new AxiosError('Request failed', String(status), config, null, res);
  }
  return res;
}

const refreshed = (n: number) =>
  ({ data: { success: true, data: { accessToken: `access-${n}`, refreshToken: `refresh-${n}` } } }) as never;

describe('apiClient', () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    useAuthStore.setState({ accessToken: 'expired', refreshToken: 'refresh-0', user: null });
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it('attaches the bearer token to requests', async () => {
    let seen: string | undefined;
    apiClient.defaults.adapter = (async (config) => {
      seen = AxiosHeaders.from(config.headers).get('Authorization') as string;
      return response(config, 200, {});
    }) as AxiosAdapter;

    await apiClient.get('/users/me');
    expect(seen).toBe('Bearer expired');
  });

  it('refreshes once for concurrent 401s and retries each request with the new token', async () => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue(refreshed(1));
    apiClient.defaults.adapter = (async (config) => {
      const token = AxiosHeaders.from(config.headers).get('Authorization');
      return token === 'Bearer access-1' ? response(config, 200, { ok: config.url }) : response(config, 401, {});
    }) as AxiosAdapter;

    const results = await Promise.all([apiClient.get('/a'), apiClient.get('/b'), apiClient.get('/c')]);

    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/refresh$/), { refreshToken: 'refresh-0' });
    expect(results.map((r) => r.data.ok)).toEqual(['/a', '/b', '/c']);
    expect(useAuthStore.getState().refreshToken).toBe('refresh-1');
  });

  it('signs the user out when the refresh fails', async () => {
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('refresh rejected'));
    apiClient.defaults.adapter = (async (config) => response(config, 401, {})) as AxiosAdapter;

    await expect(apiClient.get('/a')).rejects.toThrow('refresh rejected');
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('does not try to refresh on auth endpoints', async () => {
    const post = vi.spyOn(axios, 'post');
    apiClient.defaults.adapter = (async (config) => response(config, 401, {})) as AxiosAdapter;

    await expect(apiClient.post('/auth/login', {})).rejects.toBeInstanceOf(AxiosError);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('getErrorMessage', () => {
  const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;

  it('uses the API error message when present', () => {
    const err = new AxiosError('x', '400', config, null, {
      data: { message: 'Email already in use' },
      status: 409,
      statusText: '',
      headers: {},
      config,
    });
    expect(getErrorMessage(err)).toBe('Email already in use');
  });

  it('reports network failures', () => {
    expect(getErrorMessage(new AxiosError('Network Error', 'ERR_NETWORK', config))).toBe('Cannot reach the server.');
  });

  it('falls back for unknown values', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage('???', 'fallback')).toBe('fallback');
  });
});
