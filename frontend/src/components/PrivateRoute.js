import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from './LoadingSpinner';

const PrivateRoute = ({ children, role, roles }) => {
  const { user, loading, isAuthenticated } = useAuth();

  if (loading) {
    return <LoadingSpinner />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const allowed = role ? [role] : Array.isArray(roles) ? roles : null;
  if (allowed && !allowed.includes(user.role)) {
    const fallback =
      user.role === 'Financier'
        ? '/finance'
        : user.role === 'Farmer'
          ? '/dashboard/farmer'
          : `/dashboard/${user.role.toLowerCase()}`;
    return <Navigate to={fallback} replace />;
  }

  return children;
};

export default PrivateRoute;
