import { Link } from 'react-router-dom';
import { useIsAuthenticated } from '../store/authStore';

export const HomePage = () => {
  const isAuthenticated = useIsAuthenticated();

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-16 px-4">
      <div className="max-w-3xl text-center space-y-6">
        <h1 className="text-4xl sm:text-6xl font-extrabold text-slate-900 tracking-tight break-words">
          terraform-nodejs-aws
        </h1>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="px-6 py-3 bg-indigo-600 text-white font-semibold rounded-xl shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/register"
                className="px-6 py-3 bg-indigo-600 text-white font-semibold rounded-xl shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition"
              >
                Create Account
              </Link>
              <Link
                to="/login"
                className="px-6 py-3 bg-white text-slate-700 font-semibold rounded-xl border border-slate-300 hover:bg-slate-50 transition"
              >
                Sign In
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
