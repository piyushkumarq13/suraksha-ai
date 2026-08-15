import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Guards NGO and District Official shells ONLY.
 * Citizen-facing routes never use this — they stay fully anonymous.
 */
export function RequireRole({ role, children }) {
  const { session } = useAuth();
  if (!session || session.role !== role) {
    return <Navigate to={role === 'ngo' ? '/ngo/login' : '/district/login'} replace />;
  }
  return children;
}