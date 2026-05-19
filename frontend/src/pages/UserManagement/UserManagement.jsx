import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../../common/hooks/useAuth";
import { useSuperAdminPermissions } from "../../common/hooks/useSuperAdminPermissions";
import { Snackbar, Alert } from "@mui/material";
import {
  Plus,
  Edit,
  Trash2,
  Search,
  ChevronLeft,
  ChevronRight,
  Users,
  Shield,
  UserCheck,
  UserX,
  Mail,
  Building2,
  Calendar,
  Crown,
  Eye,
  EyeOff,
} from "lucide-react";

const ROLES = [
  {
    value: "SUPER_ADMIN",
    label: "Super Admin",
    color: "bg-red-100 text-red-800",
    icon: Crown,
    borderColor: "border-red-200",
  },
  {
    value: "SUPER_ADMIN_ADMIN",
    label: "Admin",
    color: "bg-blue-100 text-blue-800",
    icon: Shield,
    borderColor: "border-blue-200",
  },
  {
    value: "SUPER_ADMIN_USER",
    label: "User",
    color: "bg-gray-100 text-gray-800",
    icon: Users,
    borderColor: "border-gray-200",
  },
];

const UserManagement = () => {
  const { user } = useAuth();
  const {
    permissions,
    userRole,
    loading: permissionsLoading,
    hasPermission,
    canActOnUser,
    getRoleInfo,
    getAssignableRoles,
  } = useSuperAdminPermissions();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const pageSize = 10;

  // Toast state
  const [toast, setToast] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  // Form loading states
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [isUpdatingUser, setIsUpdatingUser] = useState(false);

  // Form states
  const [formData, setFormData] = useState({
    email: "",
    full_name: "",
    role: getAssignableRoles()[0] || "SUPER_ADMIN_USER",
    password: "",
  });

  // Password visibility states
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);

  // Show toast message
  const showToast = (message, severity = "success") => {
    setToast({ open: true, message, severity });
  };

  // Fetch users
  const fetchUsers = async (page = 1) => {
    try {
      setLoading(true);
      const response = await fetch(
        `/api/v1/superadmin/users?page=${page}&size=${pageSize}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        },
      );

      if (response.ok) {
        const data = await response.json();

        // Check if response has expected structure
        if (data && Array.isArray(data.users)) {
          setUsers(data.users);
          setTotalPages(data.total_pages);
          setTotalUsers(data.total);
          setCurrentPage(data.page);
        } else if (Array.isArray(data)) {
          // If we get a raw array (wrong endpoint), wrap it
          setUsers(data);
          setTotalPages(1);
          setTotalUsers(data.length);
          setCurrentPage(1);
        } else {
          showToast("Invalid response format from server", "error");
        }
      } else {
        showToast("Failed to fetch users", "error");
      }
    } catch (error) {
      showToast("Failed to fetch users", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers(currentPage);
  }, [currentPage]);

  // Filter users based on search term and role filter
  const filteredUsers = (users || []).filter((user) => {
    const matchesSearch =
      user?.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (user?.full_name &&
        user.full_name.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesRole = !roleFilter || user?.role === roleFilter;

    return matchesSearch && matchesRole;
  });

  // Handle create user
  const handleCreateUser = async () => {
    setIsCreatingUser(true);
    try {
      const response = await fetch("/api/v1/superadmin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        showToast("User created successfully");
        setIsCreateModalOpen(false);
        setFormData({
          email: "",
          full_name: "",
          role: getAssignableRoles()[0] || "SUPER_ADMIN_USER",
          password: "",
        });
        fetchUsers(currentPage);
      } else {
        const error = await response.json();

        let errorMessage = "Failed to create user";

        // FastAPI 422 validation errors return detail as an array
        const rawDetail = error.detail;
        let detailStr = "";
        if (Array.isArray(rawDetail)) {
          // Extract the first validation message (e.g. "value is not a valid email address")
          detailStr = rawDetail.map(e => e.msg || e.message || JSON.stringify(e)).join(", ");
        } else if (typeof rawDetail === "string") {
          detailStr = rawDetail;
        }

        if (detailStr) {
          const d = detailStr.toLowerCase();
          if (d.includes("email") && (d.includes("already") || d.includes("exists") || d.includes("taken"))) {
            errorMessage = "Email already taken, please choose a different email.";
          } else if (d.includes("valid email") || d.includes("email address")) {
            errorMessage = "Please enter a valid email address.";
          } else if (d.includes("password")) {
            errorMessage = "Password validation failed. Please check password requirements.";
          } else if (d.includes("role")) {
            errorMessage = "Invalid role selected.";
          } else {
            errorMessage = detailStr.replace(/^Failed to create user:\s*/i, "") || "User creation failed. Please try again.";
          }
        }

        showToast(errorMessage, "error");
      }
    } catch (error) {
      showToast("Network error. Please try again.", "error");
    } finally {
      setIsCreatingUser(false);
    }
  };

  // Handle update user
  const handleUpdateUser = async () => {
    setIsUpdatingUser(true);
    try {
      const response = await fetch(
        `/api/v1/superadmin/users/${selectedUser.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
          body: JSON.stringify(formData),
        },
      );

      if (response.ok) {
        showToast("User updated successfully");
        setIsEditModalOpen(false);
        setSelectedUser(null);
        setFormData({
          email: "",
          full_name: "",
          role: getAssignableRoles()[0] || "SUPER_ADMIN_USER",
          password: "",
        });
        fetchUsers(currentPage);
      } else {
        const error = await response.json();

        // Handle specific error messages
        let errorMessage = "Failed to update user";

        if (error.detail) {
          // Handle empty error details like "Failed to update user: " - assume it's email conflict
          if (
            error.detail === "Failed to update user: " ||
            error.detail.trim() === "Failed to update user:"
          ) {
            errorMessage =
              "Email already taken. Please use a different email address.";
          }
          // Check for email already exists error
          else if (
            error.detail.toLowerCase().includes("email") &&
            (error.detail.toLowerCase().includes("already") ||
              error.detail.toLowerCase().includes("exists") ||
              error.detail.toLowerCase().includes("taken"))
          ) {
            errorMessage =
              "Email already taken. Please use a different email address.";
          }
          // Check for other common validation errors
          else if (error.detail.toLowerCase().includes("password")) {
            errorMessage =
              "Password validation failed. Please check password requirements.";
          } else if (error.detail.toLowerCase().includes("role")) {
            errorMessage = "Invalid role selected.";
          } else {
            // Remove the "Failed to update user: " prefix if present
            const cleanMessage = error.detail.replace(
              /^Failed to update user:\s*/i,
              "",
            );
            errorMessage =
              cleanMessage || "User update failed. Please try again.";
          }
        }

        showToast(errorMessage, "error");
      }
    } catch (error) {
      showToast("Network error. Please try again.", "error");
    } finally {
      setIsUpdatingUser(false);
    }
  };

  // Handle delete user
  const handleDeleteUser = async () => {
    try {
      const response = await fetch(
        `/api/v1/superadmin/users/${selectedUser.id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        },
      );

      if (response.ok) {
        showToast("User deleted successfully");
        setIsDeleteModalOpen(false);
        setSelectedUser(null);
        fetchUsers(currentPage);
      } else {
        let errorMessage = "Failed to delete user";

        try {
          const error = await response.json();

          if (error.detail) {
            // Check for foreign key constraint violations (multiple patterns)
            if (
              error.detail.includes("ForeignKeyViolation") ||
              error.detail.includes("foreign key constraint") ||
              error.detail.includes("is still referenced from table") ||
              error.detail.includes("violates foreign key constraint") ||
              error.detail.includes(
                "connector_requests_decided_by_user_id_fkey",
              )
            ) {
              errorMessage =
                "Cannot delete user: This user is referenced in other records (e.g., connector requests). Please remove these references first.";
            }
            // Check for other specific database errors
            else if (error.detail.includes("violates foreign key")) {
              errorMessage =
                "Cannot delete user: This user is associated with other records and cannot be deleted.";
            } else {
              // Remove the "Failed to delete user: " prefix if present
              const cleanMessage = error.detail.replace(
                /^Failed to delete user:\s*/i,
                "",
              );
              errorMessage =
                cleanMessage || "Failed to delete user. Please try again.";
            }
          }
        } catch (parseError) {
          errorMessage = `Server error (${response.status}): Failed to delete user. Please try again.`;
        }

        showToast(errorMessage, "error");
      }
    } catch (error) {
      showToast("Failed to delete user", "error");
    }
  };

  // Open edit modal
  const openEditModal = (user) => {
    setSelectedUser(user);
    setFormData({
      email: user?.email || "",
      full_name: user?.full_name || "",
      role: user?.role || "USER",
      password: "",
    });
    setIsEditModalOpen(true);
  };

  // Open delete modal
  const openDeleteModal = (user) => {
    setSelectedUser(user);
    setIsDeleteModalOpen(true);
  };

  // Open profile modal
  const openProfileModal = (user) => {
    setSelectedUser(user);
    setIsProfileModalOpen(true);
  };

  // Get role badge color
  const getRoleBadgeColor = (role) => {
    const roleConfig = ROLES.find((r) => r.value === role);
    return roleConfig?.color || "gray";
  };

  // Get role label
  const getRoleLabel = (role) => {
    const roleConfig = ROLES.find((r) => r.value === role);
    return roleConfig?.label || role;
  };

  if (loading && (users || []).length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="p-6"
      >
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="p-6"
    >
      <div className="mb-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              User Management
            </h1>
            <p className="text-gray-600">
              Manage Super Admin panel users and their roles
            </p>
          </div>
          {hasPermission?.("create_users") && (
            <button
              onClick={() => {
                setFormData({
                  email: "",
                  full_name: "",
                  role: getAssignableRoles()[0] || "SUPER_ADMIN_USER",
                  password: "",
                });
                setIsCreateModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
            >
              <Plus className="w-4 h-4" />
              Add User
            </button>
          )}
        </div>

        {/* Filters and Search */}
        <div className="flex items-center gap-6 mb-6">
          <div className="relative" style={{ width: "500px" }}>
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search by email or name..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Roles</option>
            {ROLES.filter((role) => role.value !== "SUPER_ADMIN").map(
              (role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ),
            )}
          </select>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mb-6">
          <div className="text-sm text-gray-500">
            Showing {(currentPage - 1) * pageSize + 1} to{" "}
            {Math.min(currentPage * pageSize, totalUsers)} of {totalUsers}{" "}
            results
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(currentPage - 1)}
              disabled={currentPage === 1}
              className="flex items-center gap-1 px-3 py-1 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <span className="text-sm text-gray-600">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="flex items-center gap-1 px-3 py-1 border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Modern User Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <tbody className="bg-white divide-y divide-gray-200">
              <AnimatePresence>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <div className="text-center">
                        <Users className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                        <h3 className="text-lg font-medium text-gray-900 mb-2">
                          {loading
                            ? "Loading users..."
                            : searchTerm
                              ? "No users found matching your search"
                              : "No users found"}
                        </h3>
                        <p className="text-gray-500 mb-4">
                          {searchTerm
                            ? "Try adjusting your search terms"
                            : "Create your first user to get started"}
                        </p>
                        {!searchTerm && hasPermission?.("create_users") && (
                          <button
                            onClick={() => {
                              setFormData({
                                email: "",
                                full_name: "",
                                role:
                                  getAssignableRoles()[0] || "SUPER_ADMIN_USER",
                                password: "",
                              });
                              setIsCreateModalOpen(true);
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200 mx-auto"
                          >
                            <Plus className="w-4 h-4" />
                            Add First User
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => {
                    const roleConfig = ROLES.find(
                      (r) => r.value === user?.role,
                    );
                    const RoleIcon = roleConfig?.icon || Users;

                    return (
                      <motion.tr
                        key={user?.id || Math.random()}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="hover:bg-gray-50 group"
                      >
                        <td className="px-4 py-1">
                          <div
                            className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1 rounded-lg transition-colors"
                            onClick={() => openProfileModal(user)}
                          >
                            <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                              <Mail className="w-4 h-4 text-gray-600" />
                            </div>
                            <div>
                              <div className="font-medium text-gray-900 hover:text-blue-600 transition-colors">
                                {user?.email || "N/A"}
                              </div>
                              {user?.full_name && (
                                <div className="text-sm text-gray-500">
                                  {user.full_name}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${roleConfig?.color || "bg-gray-100 text-gray-800"} ${roleConfig?.borderColor || "border-gray-200"}`}
                          >
                            <RoleIcon className="w-3 h-3" />
                            {roleConfig?.label || user?.role || "Unknown"}
                          </span>
                        </td>
                        <td className="px-4 py-1 text-sm text-gray-500">
                          <div className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-gray-400" />
                            {user?.created_at
                              ? new Date(user.created_at).toLocaleDateString()
                              : "N/A"}
                          </div>
                        </td>
                        <td className="px-4 py-1">
                          {hasPermission?.("update_users") &&
                            hasPermission?.("delete_users") && (
                              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                <button
                                  onClick={() => openEditModal(user)}
                                  disabled={
                                    !hasPermission?.("update_users") ||
                                    !canActOnUser?.("update_users", user?.role)
                                  }
                                  className="p-1 hover:bg-gray-100 text-blue-600 hover:text-blue-700 rounded disabled:opacity-50 disabled:cursor-not-allowed"
                                  title="Edit user"
                                >
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => openDeleteModal(user)}
                                  disabled={
                                    !hasPermission?.("delete_users") ||
                                    !canActOnUser?.("delete_users", user?.role)
                                  }
                                  className="p-1 hover:bg-gray-100 text-red-600 hover:text-red-700 rounded disabled:opacity-50 disabled:cursor-not-allowed"
                                  title="Delete user"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                        </td>
                      </motion.tr>
                    );
                  })
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
            onClick={() => setIsCreateModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-gray-900">
                    Add New User
                  </h2>
                  <button
                    onClick={() => setIsCreateModalOpen(false)}
                    className="text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCreateUser();
                  }}
                >
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) =>
                          setFormData({ ...formData, email: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="user@example.com"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.full_name}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            full_name: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="John Doe"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Role
                      </label>
                      <select
                        required
                        value={formData.role}
                        onChange={(e) =>
                          setFormData({ ...formData, role: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      >
                        {ROLES.filter((role) =>
                          getAssignableRoles().includes(role.value),
                        ).map((role) => (
                          <option key={role.value} value={role.value}>
                            {role.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          type={showCreatePassword ? "text" : "password"}
                          required
                          value={formData.password}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              password: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Enter password"
                          minLength={6}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowCreatePassword(!showCreatePassword)
                          }
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
                        >
                          {showCreatePassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 mt-6">
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(false)}
                      className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors duration-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isCreatingUser}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-blue-400 flex items-center gap-2"
                    >
                      {isCreatingUser ? (
                        <>
                          <svg
                            className="animate-spin h-4 w-4"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="4"
                            ></circle>
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                            ></path>
                          </svg>
                          Creating User...
                        </>
                      ) : (
                        "Create User"
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit User Modal */}
      <AnimatePresence>
        {isEditModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
            onClick={() => setIsEditModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-gray-900">
                    Edit User
                  </h2>
                  <button
                    onClick={() => setIsEditModalOpen(false)}
                    className="text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleUpdateUser();
                  }}
                >
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) =>
                          setFormData({ ...formData, email: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="user@example.com"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.full_name}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            full_name: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="John Doe"
                      />
                    </div>

                    {selectedUser?.role !== "SUPER_ADMIN" && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Role
                        </label>
                        <select
                          required
                          value={formData.role}
                          onChange={(e) =>
                            setFormData({ ...formData, role: e.target.value })
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        >
                          {ROLES.filter((role) =>
                            getAssignableRoles().includes(role.value),
                          ).map((role) => (
                            <option key={role.value} value={role.value}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {selectedUser?.role === "SUPER_ADMIN" && (
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Role
                        </label>
                        <div className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-600">
                          Super Admin (cannot be changed)
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        New Password (leave empty to keep current)
                      </label>
                      <div className="relative">
                        <input
                          type={showEditPassword ? "text" : "password"}
                          value={formData.password}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              password: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder="Enter new password"
                          minLength={6}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword(!showEditPassword)}
                          className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 focus:outline-none"
                        >
                          {showEditPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 mt-6">
                    <button
                      type="button"
                      onClick={() => setIsEditModalOpen(false)}
                      className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors duration-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isUpdatingUser}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-blue-400 flex items-center gap-2"
                    >
                      {isUpdatingUser ? (
                        <>
                          <svg
                            className="animate-spin h-4 w-4"
                            xmlns="http://www.w3.org/2000/svg"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="4"
                            ></circle>
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                            ></path>
                          </svg>
                          Updating User...
                        </>
                      ) : (
                        "Update User"
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete User Modal */}
      <AnimatePresence>
        {isDeleteModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
            onClick={() => setIsDeleteModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-gray-900">
                    Delete User
                  </h2>
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    className="text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="mb-6">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                      <Trash2 className="w-6 h-6 text-red-600" />
                    </div>
                    <div>
                      <h3 className="font-medium text-gray-900">
                        {selectedUser?.email}
                      </h3>
                      <p className="text-sm text-gray-500">
                        {selectedUser?.full_name}
                      </p>
                    </div>
                  </div>
                  <p className="text-gray-600">
                    Are you sure you want to delete this user? This action
                    cannot be undone.
                  </p>
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    onClick={() => setIsDeleteModalOpen(false)}
                    className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors duration-200"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDeleteUser}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200"
                  >
                    Delete User
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* User Profile Modal */}
      <AnimatePresence>
        {isProfileModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
            onClick={() => setIsProfileModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-lg shadow-xl w-full max-w-md mx-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold text-gray-900">
                    User Profile
                  </h2>
                  <button
                    onClick={() => setIsProfileModalOpen(false)}
                    className="text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <svg
                      className="w-6 h-6"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="space-y-4">
                  {/* User Avatar and Basic Info */}
                  <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg">
                    <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center">
                      <Mail className="w-8 h-8 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-gray-900">
                        {selectedUser?.full_name || "No Name"}
                      </h3>
                      <p className="text-gray-600">
                        {selectedUser?.email || "N/A"}
                      </p>
                      {selectedUser?.role && (
                        <div className="mt-2">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getRoleBadgeColor(selectedUser.role)}`}
                          >
                            {getRoleLabel(selectedUser.role)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* User Details */}
                  <div className="space-y-3">
                    <div className="flex justify-between items-center py-2 border-b border-gray-200">
                      <span className="text-sm text-gray-600">User ID</span>
                      <span className="text-sm font-medium text-gray-900">
                        {selectedUser?.id || "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b border-gray-200">
                      <span className="text-sm text-gray-600">Role Type</span>
                      <span className="text-sm font-medium text-gray-900">
                        {selectedUser?.role || "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-b border-gray-200">
                      <span className="text-sm text-gray-600">
                        Created Date
                      </span>
                      <span className="text-sm font-medium text-gray-900">
                        {selectedUser?.created_at
                          ? new Date(
                              selectedUser.created_at,
                            ).toLocaleDateString()
                          : "N/A"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2">
                      <span className="text-sm text-gray-600">
                        Account Status
                      </span>
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        Active
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 mt-6">
                  <button
                    onClick={() => setIsProfileModalOpen(false)}
                    className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors duration-200"
                  >
                    Close
                  </button>
                  {hasPermission?.("update_users") &&
                    selectedUser?.role !== "SUPER_ADMIN" && (
                      <button
                        onClick={() => {
                          setIsProfileModalOpen(false);
                          openEditModal(selectedUser);
                        }}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
                      >
                        Edit User
                      </button>
                    )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <Snackbar
        open={toast.open}
        autoHideDuration={6000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert
          onClose={() => setToast({ ...toast, open: false })}
          severity={toast.severity}
          sx={{ width: "100%" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </motion.div>
  );
};

export default UserManagement;
