import AdminPanel from "./AdminPanel";
import AdminOverview from "../../pages/AdminOverview/AdminOverview";
import AdminCompanies from "../../pages/AdminCompanies/AdminCompanies";
import AdminMarketplace from "../../pages/AdminMarketplace/AdminMarketplace";
import AdminLab from "../../pages/AdminLab/AdminLab";
import UserManagement from "../../pages/UserManagement/UserManagement";
import AdminLayout from "../../layout/AdminLayout/AdminLayout";
import AuthGuard from "../../components/AuthGuard/AuthGuard";
import { useAuth } from "../../common/hooks/useAuth";
import { Navigate } from "react-router-dom";
import { SupportPortal, TicketList, TicketCreate, TicketDetail } from "../support/pages";
import AccessRequests from "../../pages/AccessRequests/AccessRequests";
import AccessRequestDetail from "../../pages/AccessRequests/AccessRequestDetail";
import DomainManagement from "../../pages/DomainManagement/DomainManagement";
import AdminChatUsage from "../../pages/AdminChatUsage/AdminChatUsage";

/**
 * SuperadminGuard - Route guard for super admin only access.
 * Redirects non-superadmin users to /admin/company.
 * TEMPORARILY DISABLED FOR TESTING
 */
const SuperadminGuard = ({ children }) => {
  // TEMPORARILY DISABLED - Always allow access
  return children;
  
  const { user, loading } = useAuth();
  
  if (loading) {
    return <div>Loading...</div>;
  }
  
  // Check if user is impersonating - if so, don't allow super admin routes
  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  if (isImpersonating) {
    return <Navigate to="/admin/company" replace />;
  }
  
  const isSuperadmin = user?.superadmin === true || user?.superadmin === 'true';
  
  if (!isSuperadmin) {
    return <Navigate to="/admin/company" replace />;
  }
  
  return children;
};

/**
 * AdminGuard - Route guard for admin privileges (ADMIN or SUPERADMIN).
 * Redirects MEMBER users to /integration-library.
 * TEMPORARILY DISABLED FOR TESTING
 */
const AdminGuard = ({ children }) => {
  // TEMPORARILY DISABLED - Always allow access
  return children;
  
  const { user, loading } = useAuth();
  
  if (loading) {
    return <div>Loading...</div>;
  }
  
  
  // Check if user is authenticated
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  const normalizedRole = String(user?.role || '').trim().toUpperCase();
  // Check if user has admin privileges (ADMIN or SUPERADMIN)
  // For impersonating users, they should have org_admin role from token
  const isAdmin =
    normalizedRole === 'admin' || user?.role === 'admin' || user?.superadmin === true || user?.superadmin === 'true';
  
  if (!isAdmin) {
    // Redirect non-admin users to main dashboard
    return <Navigate to="/integration-library" replace />;
  }
  
  return children;
};

/**
 * AdminCompanyRedirect - Redirects users based on their role.
 * Superadmin -> /admin/overview, Others -> /admin/company
 * Impersonating Superadmin -> /admin/company
 */
const AdminCompanyRedirect = () => {
  const { user, loading } = useAuth();
  
  if (loading) {
    return <div>Loading...</div>;
  }
  
  // Check if user is impersonating - if so, redirect to company view
  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  if (isImpersonating) {
    return <Navigate to="/admin/company" replace />;
  }
  
  const isSuperadmin = user?.superadmin === true || user?.superadmin === 'true';
  
  if (isSuperadmin) {
    return <Navigate to="/admin/overview" replace />;
  } else {
    return <Navigate to="/admin/company" replace />;
  }
};

const AdminPanelRoutes = [
  {
    path: "admin",
    element: (
      <AuthGuard>
        <AdminGuard>
          <AdminLayout />
        </AdminGuard>
      </AuthGuard>
    ),
    children: [
      {
        path: "overview",
        element: (
          <SuperadminGuard>
            <AdminOverview />
          </SuperadminGuard>
        )
      },
      {
        path: "companies",
        element: (
          <SuperadminGuard>
            <AdminCompanies />
          </SuperadminGuard>
        )
      },
      {
        path: "marketplace",
        element: (
          <SuperadminGuard>
            <AdminMarketplace />
          </SuperadminGuard>
        )
      },
      {
        path: "company",
        element: <AdminPanel />
      },
      {
        path: "company/:tenantId",
        element: <AdminPanel />
      },
      {
        path: "support",
        element: (
          <SuperadminGuard>
            <SupportPortal />
          </SuperadminGuard>
        )
      },
      {
        path: "support/tickets/new",
        element: (
          <SuperadminGuard>
            <TicketCreate />
          </SuperadminGuard>
        )
      },
      {
        path: "support/tickets/:ticketId",
        element: (
          <SuperadminGuard>
            <TicketDetail />
          </SuperadminGuard>
        )
      },
      {
        path: "lab",
        element: (
          <SuperadminGuard>
            <AdminLab />
          </SuperadminGuard>
        )
      },
      {
        path: "access-requests",
        element: (
          <SuperadminGuard>
            <AccessRequests />
          </SuperadminGuard>
        )
      },
      {
        path: "access-requests/:requestId",
        element: (
          <SuperadminGuard>
            <AccessRequestDetail />
          </SuperadminGuard>
        )
      },
      {
        path: "domains",
        element: (
          // <SuperadminGuard>
            <DomainManagement />
          // </SuperadminGuard>
        )
      },
      {
        path: "user-management",
        element: (
          <SuperadminGuard>
            <UserManagement />
          </SuperadminGuard>
        )
      },
      {
        path: "chat-usage",
        element: (
          <SuperadminGuard>
            <AdminChatUsage />
          </SuperadminGuard>
        )
      },
      {
        index: true,
        element: <AdminCompanyRedirect />
      }
    ]
  }
];

export default AdminPanelRoutes;