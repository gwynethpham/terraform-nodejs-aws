import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Key, RefreshCw, Trash2, User as UserIcon } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/auth.service';
import { getErrorMessage } from '../services/apiClient';

const mask = (token: string | null) => (token ? `${token.slice(0, 12)}…${token.slice(-6)}` : '—');

export const DashboardPage = () => {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const setUser = useAuthStore((s) => s.setUser);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUser(await authService.getMe());
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [setUser]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const handleDelete = async () => {
    if (!window.confirm('Delete your account? This cannot be undone.')) return;
    try {
      await authService.deleteAccount();
      clearAuth();
      navigate('/', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="max-w-6xl w-full mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-bold text-2xl">
            {user?.displayName?.[0]?.toUpperCase() ?? 'U'}
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Welcome back, {user?.displayName || 'there'}!</h1>
            <p className="text-sm text-slate-500">{user?.email}</p>
          </div>
        </div>
        <button type="button" onClick={fetchProfile} disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition disabled:opacity-50">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm">{error}</div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl"><UserIcon className="w-5 h-5" /></div>
            <h2 className="font-bold text-slate-900">Identity</h2>
          </div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-500">ID</dt>
              <dd className="font-mono text-xs text-slate-800 truncate max-w-[150px]">{user?.id}</dd>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-500">Role</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="w-3 h-3" />
                {user?.role}
              </dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-500">Member since</dt>
              <dd className="text-slate-800">{user ? new Date(user.createdAt).toLocaleDateString() : '—'}</dd>
            </div>
          </dl>
          <button type="button" onClick={handleDelete}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700">
            <Trash2 className="w-3.5 h-3.5" /> Delete account
          </button>
        </section>

        <section className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 md:col-span-2">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl"><Key className="w-5 h-5" /></div>
            <h2 className="font-bold text-slate-900">Session</h2>
          </div>
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="font-semibold text-slate-600 mb-1">Access token (short-lived JWT)</dt>
              <dd className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-600">{mask(accessToken)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600 mb-1">Refresh token (single-use, rotated on every refresh)</dt>
              <dd className="p-2 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-600">{mask(refreshToken)}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
};
