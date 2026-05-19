/**
 * Ticket Service - API calls for ticket management.
 * 
 * Provides methods for ticket CRUD operations, status updates,
 * and ticket-related queries.
 * 
 * Module Reference Structure (backend-driven):
 * {
 *   "module": "Support",           // Display value from ModuleEnum
 *   "resource_type": "sandbox",    // Optional for manual tickets, required for automatic
 *   "resource_id": "uuid"          // Optional for manual tickets, required for automatic
 * }
 */
import apiClient from '../../../common/services/apiClient';

// Module display values (matches backend ModuleEnum)
export const MODULE_VALUES = {
  PRE_BUILT_CONNECTORS: 'Pre-Built Connectors',
  LAB: 'Lab',
  AUTOMATED_TESTING: 'Automated Testing',
  AGENTIC_MONITOR: 'Agentic Monitor',
  SUPPORT: 'Support',
};

export const ticketService = {
  /**
   * Get all tickets with optional filters.
   * 
   * @param {Object} params - Query parameters
   * @param {string} params.status - Filter by status
   * @param {string} params.priority - Filter by priority
   * @param {string} params.assigned_to - Filter by assignee ID
   * @param {string} params.created_by - Filter by creator ID
   * @param {number} params.page - Page number
   * @param {number} params.page_size - Items per page
   * @returns {Promise<Object>} Paginated ticket list
   */
  getTickets: async (params = {}) => {
    const response = await apiClient.get('/support/tickets', { params });
    return response.data;
  },

  /**
   * Get closed tickets (Super Admin only).
   * 
   * @param {Object} params - Query parameters
   * @param {string} params.tenant_id - Filter by tenant ID
   * @param {string} params.priority - Filter by priority
   * @param {string} params.assigned_to - Filter by assignee ID
   * @param {string} params.module - Filter by module
   * @param {number} params.page - Page number
   * @param {number} params.page_size - Items per page
   * @returns {Promise<Object>} Paginated closed ticket list
   */
  getClosedTickets: async (params = {}) => {
    const response = await apiClient.get('/support/tickets/closed', { params });
    return response.data;
  },

  /**
   * Get a single ticket by ID.
   * 
   * @param {string} ticketId - Ticket ID
   * @returns {Promise<Object>} Ticket details
   */
  getTicket: async (ticketId) => {
    const response = await apiClient.get(`/support/tickets/${ticketId}`);
    return response.data;
  },

  /**
   * Create a new ticket (manual creation).
   * 
   * @param {Object} ticketData - Ticket data
   * @param {string} ticketData.title - Ticket title (max 200 chars)
   * @param {string} ticketData.description - Ticket description
   * @param {string} ticketData.priority - Priority (Low, Medium, High, Critical)
   * @returns {Promise<Object>} Created ticket or duplicate info
   */
  createTicket: async (ticketData) => {
    // Add module_reference to tag ticket as 'Support' module (using display value)
    // Backend validates and normalizes the module_reference structure
    const payload = {
      ...ticketData,
      module_reference: ticketData.module_reference || {
        module: MODULE_VALUES.SUPPORT,
        resource_type: null,
        resource_id: null
      }
    };
    const response = await apiClient.post('/support/tickets', payload);
    return response.data;
  },

  /**
   * Create a ticket from a module (automatic creation).
   * 
   * @param {Object} ticketData - Ticket data with module reference
   * @param {Object} ticketData.module_reference - Module reference object
   * @returns {Promise<Object>} Created ticket or duplicate info
   */
  createTicketFromModule: async (ticketData) => {
    const response = await apiClient.post('/support/tickets/from-module', ticketData);
    return response.data;
  },

  /**
   * Update a ticket.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {Object} updateData - Fields to update
   * @returns {Promise<Object>} Updated ticket
   */
  updateTicket: async (ticketId, updateData) => {
    const response = await apiClient.patch(`/support/tickets/${ticketId}`, updateData);
    return response.data;
  },

  /**
   * Assign a ticket to a user (Super Admin only).
   * 
   * @param {string} ticketId - Ticket ID
   * @param {string} assigneeId - User ID to assign
   * @returns {Promise<Object>} Updated ticket
   */
  assignTicket: async (ticketId, assigneeId) => {
    const response = await apiClient.post(`/support/tickets/${ticketId}/assign?assignee_id=${assigneeId}`);
    return response.data;
  },

  /**
   * Change ticket status (Super Admin only).
   * 
   * @param {string} ticketId - Ticket ID
   * @param {string} newStatus - New status value
   * @returns {Promise<Object>} Updated ticket
   */
  changeStatus: async (ticketId, newStatus) => {
    const response = await apiClient.post(`/support/tickets/${ticketId}/status?new_status=${encodeURIComponent(newStatus)}`);
    return response.data;
  },

  /**
   * Delete a ticket (Super Admin only).
   * 
   * @param {string} ticketId - Ticket ID
   * @returns {Promise<Object>} Deletion result
   */
  deleteTicket: async (ticketId) => {
    const response = await apiClient.delete(`/support/tickets/${ticketId}`);
    return response.data;
  },

  /**
   * Close a ticket with closure reason and notes (Super Admin only).
   * 
   * @param {string} ticketId - Ticket ID
   * @param {Object} closeData - Closure data
   * @param {string} closeData.closure_reason - Reason for closure
   * @param {string} closeData.closure_notes - Optional closure notes
   * @returns {Promise<Object>} Updated ticket
   */
  closeTicket: async (ticketId, closeData) => {
    const response = await apiClient.post(`/support/tickets/${ticketId}/close`, closeData);
    return response.data;
  },

  /**
   * Preview a ticket before creation.
   * 
   * @param {Object} ticketData - Ticket data to preview
   * @returns {Promise<Object>} Preview data with validation
   */
  previewTicket: async (ticketData) => {
    const response = await apiClient.post('/support/tickets/preview', ticketData);
    return response.data;
  },

  /**
   * Check for duplicate tickets before creation.
   * Returns suggestions and blocking duplicate info.
   * 
   * @param {Object} ticketData - Ticket data to check
   * @param {string} ticketData.title - Ticket title
   * @param {string} ticketData.description - Ticket description
   * @param {string} ticketData.priority - Priority (Low, Medium, High, Critical)
   * @param {Object} ticketData.module_reference - Optional module reference
   * @returns {Promise<Object>} Duplicate check result with suggestions
   */
  checkDuplicates: async (ticketData) => {
    const response = await apiClient.post('/support/tickets/check-duplicates', ticketData);
    return response.data;
  },

  /**
   * Get ticket statistics.
   * 
   * @returns {Promise<Object>} Ticket statistics
   */
  getStats: async () => {
    const response = await apiClient.get('/support/stats');
    return response.data;
  },

  /**
   * Get list of assignable users (Super Admin only).
   * 
   * @returns {Promise<Array>} List of users who can be assigned to tickets
   */
  getAssignees: async () => {
    const response = await apiClient.get('/support/assignees');
    return response.data;
  },

  /**
   * Get module configuration from backend.
   * 
   * Returns backend-driven configuration for:
   * - Available modules with display names
   * - Allowed resource types per module
   * - Which modules require resource_type/resource_id
   * 
   * @returns {Promise<Object>} Module configuration
   */
  getModuleConfig: async () => {
    const response = await apiClient.get('/support/modules/config');
    return response.data;
  },
};

export default ticketService;
