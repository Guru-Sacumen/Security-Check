import React, { useEffect } from "react";
import { createBrowserRouter, RouterProvider, Navigate, useLocation, useNavigate } from "react-router-dom";
import MainLayout from "@layout/MainLayout";
import AuthGuard from "../components/AuthGuard/AuthGuard";
import ModuleVisibilityGuard from "../components/ModuleVisibilityGuard/ModuleVisibilityGuard";
import { UserRoute, AdminRoute, SuperAdminRoute, UserOrAdminRoute, ImpersonationRoute } from "../components/RouteGuard/RouteGuard";
import { useAuth } from "../common/hooks/useAuth";

import NotFound from "@pages/NotFound/NotFound";
import UserProfile from "@pages/UserProfile/UserProfile";
import IntegrationRoutes from "../modules/Integrationlibrary/Integrationlibrary.routes";
import AdminPanelRoutes from "../modules/AdminPanel/AdminPanel.routes";
import LabValidationRoutes from "../modules/LabValidation/LabValidation.routes";
import AITestingRoutes from "../modules/AITesting/AITesting.routes";
import AIMonitoringRoutes from "../modules/AIMonitoring/AIMonitoring.routes";
import SupportRoutes from "../modules/support/Support.routes";
import SacuNXTRoutes from "../modules/SacuNXT/SacuNXT.routes";
import LoginPage from "../pages/Login/LoginPage";
import ForgotPasswordPage from "../pages/ForgotPassword/ForgotPasswordPage";
import VerificationCodePage from "../pages/ForgotPassword/VerificationCodePage";
import ResetPasswordPage from "../pages/ForgotPassword/ResetPasswordPage";
import RequestAccessPage from "../pages/RequestAccess/RequestAccessPage";
import Setup2FAPage from "../pages/Setup2FA/Setup2FAPage";
import Overview from "../pages/Overview/Overview";
import Users from "../pages/Users/Users";

// App loading component
const AppLoading = () => (
  <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg-page)' }}>
    <div className="text-center">
      <div className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4" style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }}></div>
      <p style={{ color: 'var(--text-muted)' }} className="font-medium">Loading ConnectX...</p>
    </div>
  </div>
);

// Component to handle navigation logic inside Router context
const NavigationHandler = () => {
  const { isAuthenticated, user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Disabled: LoginPage handles navigation after successful login
    // This prevents redirect conflicts and loops
    
    // Don't do anything while still loading
    if (loading) {
      return;
    }
    
    // DISABLED: Let LoginPage handle navigation to prevent conflicts
    // If user is authenticated and on login page, redirect based on role
    if (isAuthenticated && location.pathname === '/login') {
      
      // Check if user is impersonating
      const isImpersonating = user?.is_impersonating || user?.impersonated_by;
      
      if (isImpersonating) {
        navigate('/overview', { replace: true });
      } else if (user?.superadmin) {
        navigate('/admin/overview', { replace: true });
      } else {
        navigate('/overview', { replace: true });
      }
    }
  }, [isAuthenticated, user, location.pathname, navigate]);

  return null; // This component doesn't render anything
};

// Component to handle default route redirection based on user role
const DefaultRouteRedirect = () => {
  const { user, loading } = useAuth();
  
  if (loading) {
    return <AppLoading />;
  }
  
  // Check if user is impersonating
  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  
  if (isImpersonating) {
    return <Navigate to="/integration-library" replace />;
  } else if (user?.superadmin) {
    return <Navigate to="/admin/overview" replace />;
  } else if (user?.role === 'ADMIN') {
    return <Navigate to="/overview" replace />;
  } else {
    return <Navigate to="/overview" replace />;
  }
};

const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <>
        <LoginPage />
        <NavigationHandler />
      </>
    ),
  },
  {
    path: "/auth/google/callback",
    element: (
      <>
        <LoginPage />
        <NavigationHandler />
      </>
    ),
  },
  {
    path: "/forgot-password",
    element: <ForgotPasswordPage />,
  },
  {
    path: "/verify-code",
    element: <VerificationCodePage />,
  },
  {
    path: "/reset-password",
    element: <ResetPasswordPage />,
  },
  {
    path: "/request-access",
    element: <RequestAccessPage />,
  },
  {
    path: "/setup-2fa",
    element: <Setup2FAPage />,
  },
  {
    path: "/",
    element: (
      <AuthGuard>
        <MainLayout />
      </AuthGuard>
    ),
    children: [
      {
        index: true,
        element: <DefaultRouteRedirect />,
      },
      // {
      //   path: "profile",
      //   element: <UserProfile />,
      // },
      // User Access Routes (accessible by User and Admin only - Super Admin redirected to admin panel)
      {
        path: "overview",
        element: (
          <UserOrAdminRoute>
            <Overview />
          </UserOrAdminRoute>
        ),
      },
      // Admin/Impersonation Access Routes (accessible by Admin, Super Admin, or Impersonated users)
      {
        path: "users",
        element: (
          <AdminRoute>
            <Users />
          </AdminRoute>
        ),
      },
      // Integration Library - User and Admin only (Super Admin excluded)
      ...IntegrationRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="pre-built">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
      // Lab Validation - User and Admin only (Super Admin excluded)
      ...LabValidationRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="lab-validation">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
      // Automated Testing - User and Admin only (Super Admin excluded)
      ...AITestingRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="automated-testing">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
      // Agentic Monitor - User and Admin only (Super Admin excluded)
      ...AIMonitoringRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="agentic-monitor">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
      // Support - User and Admin only (Super Admin excluded)
      ...SupportRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="support">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
      // SacuNXT - User and Admin only (Super Admin excluded)
      ...SacuNXTRoutes.map(route => ({
        ...route,
        element: (
          <UserOrAdminRoute>
            <ModuleVisibilityGuard moduleId="sacunxt">
              {route.element}
            </ModuleVisibilityGuard>
          </UserOrAdminRoute>
        )
      })),
    ],
  },
  // Admin Panel Routes - Super Admin only (not impersonated)
  ...AdminPanelRoutes.map(route => ({
    ...route,
    element: (
      <SuperAdminRoute>
        {route.element}
      </SuperAdminRoute>
    )
  })),
  {
    path: "*",
    element: <NotFound />,
  },
]);

const AppRoutes = () => {
  return <RouterProvider router={router} />;
};

export default AppRoutes;
