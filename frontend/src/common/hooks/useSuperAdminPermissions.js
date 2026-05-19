import { useState, useEffect } from "react";
import { useAuth } from "./useAuth";

export const useSuperAdminPermissions = () => {
  const { user } = useAuth();
  const [permissions, setPermissions] = useState([]);
  const [userRole, setUserRole] = useState("");
  const [loading, setLoading] = useState(true);

  // Check if user is org admin or in impersonate mode
  const isOrgAdminOrImpersonate = () => {
    // Check if user is org admin (not superadmin but has tenant_id)
    const isOrgAdmin = user && !user.superadmin && user.tenant_id;
    // Check if user is in impersonate mode
    const isImpersonate = user && user.impersonate;
    
    return isOrgAdmin || isImpersonate;
  };

  // Role hierarchy for permission checking
  const roleHierarchy = {
    "SUPER_ADMIN_USER": 1,
    "SUPER_ADMIN_ADMIN": 2,
    "SUPER_ADMIN": 3,
  };

  // Default permissions for each role
  const defaultPermissions = {
    "SUPER_ADMIN": [
      "view_users", "create_users", "update_users", "delete_users",
      "create_admin_users", "update_admin_users", "delete_admin_users",
      "view_companies", "create_companies", "update_companies", "delete_companies",
      "approve_connector_requests", "manage_domains", "approve_access_requests",
      "manage_marketplace", "manage_lab", "view_support", "manage_support"
    ],
    "SUPER_ADMIN_ADMIN": [
      "view_users", "create_users", "update_users", "delete_users",
      "view_companies", "create_companies", "update_companies", "delete_companies",
      "approve_connector_requests", "manage_domains", "approve_access_requests",
      "manage_marketplace", "manage_lab", "view_support", "manage_support"
    ],
    "SUPER_ADMIN_USER": [
      "view_users", "view_companies", "view_marketplace", "view_lab", "view_support"
    ]
  };

  useEffect(() => {
    const fetchPermissions = async () => {
      if (!user || !user.superadmin) {
        setPermissions([]);
        setUserRole("");
        setLoading(false);
        return;
      }

      try {
        // First try to get role from user object, then fetch from API
        let role = user.super_admin_role || user.super_admin_role_name;
        
        // If role not set on user object, try to get it from API
        if (!role) {
          const response = await fetch("/api/v1/superadmin/users/permissions", {
            headers: {
              Authorization: `Bearer ${localStorage.getItem("token")}`,
            },
          });

          if (response.ok) {
            const data = await response.json();
            // For now, assume SUPER_ADMIN if we can access the permissions endpoint
            // TODO: This should be improved to get the actual user role
            role = "SUPER_ADMIN";
            setUserRole(role);
            const currentRolePermissions = data.roles.find(
              (r) => r.role === role
            );
            setPermissions(currentRolePermissions?.permissions || defaultPermissions[role] || []);
          } else {
            // Fallback to SUPER_ADMIN if user has superadmin=True
            role = "SUPER_ADMIN";
            setUserRole(role);
            setPermissions(defaultPermissions[role] || []);
          }
        } else {
          setUserRole(role);
          
          // Fetch permissions from API
          const response = await fetch("/api/v1/superadmin/users/permissions", {
            headers: {
              Authorization: `Bearer ${localStorage.getItem("token")}`,
            },
          });

          if (response.ok) {
            const data = await response.json();
            
            // Use the current_user_role from API response
            const currentUserRole = data.current_user_role;
            
            setUserRole(currentUserRole);
            
            const currentRolePermissions = data.roles.find(
              (r) => r.role === currentUserRole
            );
            const apiPermissions = currentRolePermissions?.permissions || defaultPermissions[currentUserRole] || [];
            setPermissions(apiPermissions);
          } else {
            // Fallback to default permissions
            setPermissions(defaultPermissions[role] || []);
          }
        }
      } catch (error) {
        // Fallback to SUPER_ADMIN if user has superadmin=True
        const role = "SUPER_ADMIN";
        setUserRole(role);
        setPermissions(defaultPermissions[role] || []);
      } finally {
        setLoading(false);
      }
    };

    fetchPermissions();
  }, [user]);

  // Check if user has a specific permission
  const hasPermission = (permission) => {
    // Always return true for org admins and impersonate users
    if (isOrgAdminOrImpersonate()) {
      return true;
    }
    
    const result = permissions.includes(permission);
    return result;
  };

  // Check if user can perform action on a target user with specific role
  const canActOnUser = (action, targetUserRole) => {
    // Always return true for org admins and impersonate users
    if (isOrgAdminOrImpersonate()) {
      return true;
    }
    
    if (!hasPermission(action)) {
      return false;
    }

    const userLevel = roleHierarchy[userRole] || 0;
    const targetLevel = roleHierarchy[targetUserRole] || 0;
    

    // Users can only be acted upon by higher or equal roles
    if (action === "delete_users" && userLevel <= targetLevel) {
      return false;
    }

    // SUPER_ADMIN_ADMIN cannot act on SUPER_ADMIN users
    if (userRole === "SUPER_ADMIN_ADMIN" && targetUserRole === "SUPER_ADMIN") {
      return false;
    }

    // SUPER_ADMIN_ADMIN cannot create/update other SUPER_ADMIN_ADMIN users (only SUPER_ADMIN can)
    if (userRole === "SUPER_ADMIN_ADMIN" && targetUserRole === "SUPER_ADMIN_ADMIN" && action !== "view_users") {
      return false;
    }

    // SUPER_ADMIN_USER cannot act on anyone except themselves
    if (userRole === "SUPER_ADMIN_USER" && action !== "view_companies") {
      return false;
    }

    return true;
  };

  // Check if user can access a specific route/feature
  const canAccessFeature = (feature) => {
    const featurePermissions = {
      "user-management": ["view_users"],
      "companies": ["view_companies"],
      "create-company": ["create_companies"],
      "marketplace": ["view_marketplace"],
      "manage-marketplace": ["manage_marketplace"],
      "lab": ["view_lab"],
      "manage-lab": ["manage_lab"],
      "domains": ["manage_domains"],
      "access-requests": ["approve_access_requests"],
      "support": ["view_support"],
      "manage-support": ["manage_support"],
      "connector-requests": ["approve_connector_requests"],
    };

    const requiredPermissions = featurePermissions[feature] || [];
    return requiredPermissions.some(permission => hasPermission(permission));
  };

  // Get role label and color for UI
  const getRoleInfo = (role) => {
    const roleInfo = {
      SUPER_ADMIN: { label: "Super Admin", color: "red", icon: "Shield" },
      SUPER_ADMIN_ADMIN: { label: "Admin", color: "blue", icon: "UserCheck" },
      SUPER_ADMIN_USER: { label: "User", color: "gray", icon: "User" },
    };

    return roleInfo[role] || { label: role, color: "gray", icon: "User" };
  };

  // Get available roles that current user can assign
  const getAssignableRoles = () => {
    if (userRole === "SUPER_ADMIN") {
      return ["SUPER_ADMIN_ADMIN", "SUPER_ADMIN_USER"]; // Super Admin can create Admin and User, not other Super Admins
    } else if (userRole === "SUPER_ADMIN_ADMIN") {
      return ["SUPER_ADMIN_USER"]; // Admins can only create Users
    } else {
      return []; // Users cannot create anyone
    }
  };

  return {
    permissions,
    userRole,
    loading,
    hasPermission,
    canActOnUser,
    canAccessFeature,
    getRoleInfo,
    getAssignableRoles,
    roleHierarchy,
  };
};
