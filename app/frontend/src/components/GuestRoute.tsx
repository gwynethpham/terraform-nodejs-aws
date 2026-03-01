import { Navigate, Outlet } from 'react-router-dom';
import { useIsAuthenticated } from '../store/authStore';

/** Login/register pages: send already signed-in users to the dashboard. */
export const GuestRoute = () => (useIsAuthenticated() ? <Navigate to="/dashboard" replace /> : <Outlet />);
