import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../common/hooks/useAuth';

// Route guard component for role-based access control
const RouteGuard = ({ children, requiredRoles, redirectTo = '/login' }) => {
  const { user, isAuthenticated, loading } = useAuth();

  // Show loading while checking authentication
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg-page)' }}>
        <div className="text-center">
          <div className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4" style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }}></div>
          <p style={{ color: 'var(--text-muted)' }} className="font-medium">Checking permissions...</p>
        </div>
      </div>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated || !user) {
    return <Navigate to={redirectTo} replace />;
  }

  // Check if user has required role
  const userRole = user.role?.toLowerCase();
  const isImpersonating = user.is_impersonating || user.impersonated_by;
  
  // Convert required roles to lowercase for comparison
  const normalizedRequiredRoles = requiredRoles.map(role => role.toLowerCase());

  // Check role access
  const hasAccess = normalizedRequiredRoles.some(role => {
    if (role === 'user') {
      return userRole === 'user' || userRole === 'admin';
    }
    if (role === 'admin') {
      return userRole === 'admin' || isImpersonating;
    }
    if (role === 'super_admin') {
      return userRole === 'super_admin' && !isImpersonating;
    }
    return userRole === role;
  });

  if (!hasAccess) {
    // Redirect based on user's current role
    if (userRole === 'super_admin' && !isImpersonating) {
      return <Navigate to="/admin/overview" replace />;
    } else if (userRole === 'admin' || isImpersonating) {
      return <Navigate to="/overview" replace />;
    } else {
      return <Navigate to="/overview" replace />;
    }
  }

  return children;
};

// Specific route guard components for different roles
export const UserRoute = ({ children }) => (
  <RouteGuard requiredRoles={['user']}>
    {children}
  </RouteGuard>
);

export const AdminRoute = ({ children }) => (
  <RouteGuard requiredRoles={['admin']}>
    {children}
  </RouteGuard>
);

export const SuperAdminRoute = ({ children }) => (
  <RouteGuard requiredRoles={['super_admin']}>
    {children}
  </RouteGuard>
);

export const UserOrAdminRoute = ({ children }) => (
  <RouteGuard requiredRoles={['user', 'admin']}>
    {children}
  </RouteGuard>
);

export const ImpersonationRoute = ({ children }) => {
  const { user } = useAuth();
  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  
  // Only allow access if actually impersonating
  if (!isImpersonating) {
    return <Navigate to="/admin/overview" replace />;
  }
  
  return (
    <RouteGuard requiredRoles={['admin']}>
      {children}
    </RouteGuard>
  );
};

export default RouteGuard;
