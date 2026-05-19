/**
 * Admin Service - Handles all AdminPanel API calls with cookie-based authentication.
 * Uses apiClient which automatically includes credentials for cookie auth.
 */
import apiClient from '../../../common/services/apiClient';

/**
 * Admin Service for managing admin panel operations.
 * All methods use cookie-based authentication via apiClient.
 */
const adminService = {
  // ==================== User Management ====================
  
  /**
   * Get current user profile.
   * @returns {Promise<Object>} Current user data
   */
  getCurrentUser: async () => {
    const response = await apiClient.get('/users/me');
    return response.data;
  },

  /**
   * Get company details for editing (superadmin endpoint).
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object>} Company details
   */
  getCompanyDetails: async (tenantId) => {
    // Try superadmin endpoint first for full access
    try {
      const response = await apiClient.get(`/superadmin/companies/${tenantId}`);
      return response.data;
    } catch (error) {
      // Fallback to regular admin endpoint if superadmin fails
      const response = await apiClient.get(`/admin/${tenantId}/company`);
      return response.data;
    }
  },

  /**
   * Get users for a specific tenant.
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Array>} List of users
   */
  getTenantUsers: async (tenantId) => {
    const response = await apiClient.get(`/admin/${tenantId}/users`);
    return response.data;
  },

  /**
   * Create a new user in a tenant.
   * @param {string} tenantId - Tenant ID
   * @param {Object} userData - User data (email, fullName, password)
   * @returns {Promise<Object>} Created user
   */
  createUser: async (tenantId, userData) => {
    const params = new URLSearchParams({
      email: userData.email,
      full_name: userData.fullName,
      password: userData.password,
      role:userData.role || 'user'
    });
    const response = await apiClient.post(`/admin/${tenantId}/users?${params.toString()}`);
    return response.data;
  },

  /**
   * Update user details.
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated user
   */
  updateUser: async (tenantId, userId, updates) => {
    const response = await apiClient.patch(`/admin/${tenantId}/users/${userId}`, updates);
    return response.data;
  },

  /**
   * Update user password.
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @param {string} newPassword - New password
   * @returns {Promise<Object>} Result
   */
  updateUserPassword: async (tenantId, userId, newPassword) => {
    const response = await apiClient.patch(`/admin/${tenantId}/users/${userId}/password`, {
      new_password: newPassword,
    });
    return response.data;
  },

  /**
   * Reset 2FA for a user.
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @returns {Promise<Object>} Result
   */
  resetUser2FA: async (tenantId, userId) => {
    const response = await apiClient.post(`/admin/${tenantId}/users/${userId}/reset-2fa`);
    return response.data;
  },

  /**
   * Delete a user.
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @returns {Promise<Object>} Result
   */
  deleteUser: async (tenantId, userId) => {
    const response = await apiClient.delete(`/admin/${tenantId}/users/${userId}`);
    return response.data;
  },

  /**
   * Resend invitation email to a user with new temporary password.
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @returns {Promise<Object>} Result
   */
  resendInvitation: async (tenantId, userId) => {
    const response = await apiClient.post(`/admin/${tenantId}/users/${userId}/resend-invitation`);
    return response.data;
  },

  // ==================== Company/Tenant Management ====================

  /**
   * Get all companies (superadmin only).
   * @param {boolean} isSuperadmin - Whether current user is superadmin
   * @returns {Promise<Array>} List of companies
   */
  getCompanies: async (isSuperadmin = false) => {
    if (!isSuperadmin) {
      // Return empty array for non-superadmins instead of throwing error
      return [];
    }
    const response = await apiClient.get('/superadmin/companies');
    // Handle both response formats: direct array or object with companies property
    return Array.isArray(response.data) ? response.data : (response.data?.companies || []);
  },

  /**
   * Get total number of companies (superadmin only).
   * @param {boolean} isSuperadmin - Whether current user is superadmin
   * @returns {Promise<Object>} Total companies count
   */
  getTotalCompanies: async (isSuperadmin = false) => {
    if (!isSuperadmin) {
      // Return 0 for non-superadmins
      return { total_companies: 0 };
    }
    const response = await apiClient.get('/superadmin/total-companies');
    return response.data;
  },

  /**
   * Create a new company (superadmin only).
   * @param {Object} companyData - Company data
   * @param {string} accessRequestId - Optional access request ID to link
   * @returns {Promise<Object>} Created company
   */
  createCompany: async (companyData, accessRequestId = null) => {
    const url = accessRequestId 
      ? `/superadmin/companies?access_request_id=${accessRequestId}`
      : '/superadmin/companies';
    const response = await apiClient.post(url, companyData);
    return response.data;
  },

  /**
   * Rename a company (superadmin only).
   * @param {string} tenantId - Tenant ID
   * @param {string} newName - New company name
   * @returns {Promise<Object>} Updated company
   */
  renameCompany: async (tenantId, newName) => {
    const response = await apiClient.patch(`/superadmin/companies/${tenantId}`, {
      name: newName,
    });
    return response.data;
  },

  /**
   * Update company details (superadmin only).
   * @param {string} tenantId - Tenant ID
   * @param {Object} companyData - Updated company data
   * @returns {Promise<Object>} Updated company
   */
  updateCompany: async (tenantId, companyData) => {
    const response = await apiClient.patch(`/superadmin/companies/${tenantId}`, companyData);
    return response.data;
  },

  /**
   * Delete a company (superadmin only).
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object>} Result
   */
  deleteCompany: async (tenantId) => {
    const response = await apiClient.delete(`/superadmin/companies/${tenantId}`);
    return response.data;
  },

  /**
   * Remove admin from a company (superadmin only).
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object>} Result
   */
  removeCompanyAdmin: async (tenantId) => {
    const response = await apiClient.delete(`/superadmin/companies/${tenantId}/admin`);
    return response.data;
  },

  /**
   * Get available modules for tenant configuration (superadmin only).
   * @returns {Promise<Object>} Available modules and default modules
   */
  getAvailableModules: async () => {
    const response = await apiClient.get('/superadmin/modules/available');
    return response.data;
  },

  /**
   * Get all users (superadmin only).
   * @returns {Promise<Array>} List of all users
   */
  getAllUsers: async () => {
    const response = await apiClient.get('/superadmin/users');
    return response.data;
  },

  /**
   * Get access requests count (superadmin only).
   * @returns {Promise<Object>} Access requests statistics
   */
  getAccessRequestsStats: async () => {
    const response = await apiClient.get('/admin/access-requests?per_page=1&status=PENDING');
    return response.data;
  },

  // ==================== Connector Management ====================

  /**
   * Get connector catalog.
   * @returns {Promise<Array>} List of connectors
   */
  getConnectorCatalog: async () => {
    const response = await apiClient.get('/connectors/catalog');
    return response.data;
  },

  /**
   * Get tenant connectors.
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Array>} List of tenant connectors
   */
  getTenantConnectors: async (tenantId) => {
    const response = await apiClient.get(`/admin/${tenantId}/connectors`);
    return response.data;
  },

  /**
   * Get connector requests for a tenant.
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Array>} List of connector requests
   */
  getConnectorRequests: async (tenantId) => {
    const response = await apiClient.get(`/admin/${tenantId}/connector-requests`);
    return response.data;
  },

  /**
   * Purchase a connector for a tenant.
   * @param {string} tenantId - Tenant ID
   * @param {string} connectorId - Connector ID
   * @returns {Promise<Object>} Result
   */
  purchaseConnector: async (tenantId, connectorId) => {
    const response = await apiClient.post(`/admin/${tenantId}/connectors`, {
      connector_id: connectorId,
    });
    return response.data;
  },

  /**
   * Remove a connector from a tenant.
   * @param {string} tenantId - Tenant ID
   * @param {string} connectorId - Connector ID
   * @returns {Promise<Object>} Result
   */
  removeConnector: async (tenantId, connectorId) => {
    const response = await apiClient.delete(`/admin/${tenantId}/connectors/${encodeURIComponent(connectorId)}`);
    return response.data;
  },

  /**
   * Update connector request status (superadmin only).
   * @param {string} requestId - Request ID
   * @param {Object} updates - Status updates (action, granted_access_url)
   * @returns {Promise<Object>} Updated request
   */
  updateConnectorRequest: async (requestId, updates) => {
    const response = await apiClient.patch(`/superadmin/connector-requests/${requestId}`, updates);
    return response.data;
  },

  /**
   * Check if an email domain is restricted.
   * @param {string} email - Email address to check
   * @returns {Promise<Object>} Domain restriction check result
   */
  checkDomainRestriction: async (email) => {
    const response = await apiClient.post('/admin/domains/check', { email });
    return response.data;
  },

  /**
   * Get restricted domains count (superadmin only).
   * @returns {Promise<Object>} Restricted domains statistics
   */
  getRestrictedDomainsStats: async () => {
    const response = await apiClient.get('/admin/domains/restricted?per_page=1');
    return response.data;
  },

  // ==================== Connector Catalog Management ====================

  /**
   * Get connector categories.
   * @returns {Promise<Array>} List of categories
   */
  getConnectorCategories: async () => {
    const response = await apiClient.get('/connectors/categories');
    return response.data;
  },

  /**
   * Create a new connector in catalog (superadmin only).
   * @param {Object} connectorData - Connector data
   * @returns {Promise<Object>} Created connector
   */
  createConnectorInCatalog: async (connectorData) => {
    const response = await apiClient.post('/connectors/catalog', connectorData);
    return response.data;
  },

  /**
   * Update a connector in catalog (superadmin only).
   * @param {string} connectorId - Connector ID
   * @param {Object} updates - Connector updates
   * @returns {Promise<Object>} Updated connector
   */
  updateConnectorInCatalog: async (connectorId, updates) => {
    const response = await apiClient.patch(`/connectors/catalog/${connectorId}`, updates);
    return response.data;
  },

  /**
   * Delete a connector from catalog (superadmin only).
   * @param {string} connectorId - Connector ID
   * @returns {Promise<Object>} Result
   */
  deleteConnectorFromCatalog: async (connectorId) => {
    const response = await apiClient.delete(`/connectors/catalog/${connectorId}`);
    return response.data;
  },

  // ==================== Lab Admin ====================

  getLaboratories: async (params = {}) => {
      const query = new URLSearchParams(params).toString();
      const response = await apiClient.get(`/lab/admin/sandbox?${query}`);
      return response.data;
  },

  getLaboratory: async (sandboxId) => {
      const response = await apiClient.get(`/lab/admin/sandbox/${sandboxId}`);
      return response.data;
  },

  approveLaboratory: async (sandboxId) => {
      const response = await apiClient.post(`/lab/admin/sandbox/${sandboxId}/approve`);
      return response.data;
  },

  updateLaboratory: async (sandboxId, payload) => {
      const response = await apiClient.patch(`/lab/admin/sandbox/${sandboxId}`, payload);
      return response.data;
  },

  terminateLaboratory: async (sandboxId) => {
      const response = await apiClient.post(`/lab/admin/sandbox/${sandboxId}/terminate`);
      return response.data;
  },

};

export default adminService;
