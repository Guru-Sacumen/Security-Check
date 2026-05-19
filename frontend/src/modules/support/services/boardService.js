/**
 * Board Service - API calls for Kanban board operations.
 * 
 * Provides methods for fetching board data and handling
 * drag-and-drop status updates.
 */
import apiClient from '../../../common/services/apiClient';

export const boardService = {
  /**
   * Get Kanban board data with tickets grouped by status.
   * 
   * @param {Object} params - Query parameters
   * @param {string} params.priority - Filter by priority
   * @param {string} params.assigned_to - Filter by assignee ID
   * @param {string} params.module - Filter by source module
   * @returns {Promise<Object>} Board data with columns
   */
  getBoardData: async (params = {}) => {
    const response = await apiClient.get('/support/tickets/board', { params });
    return response.data;
  },

  /**
   * Get dashboard statistics for priority, status, and category distribution.
   * 
   * @returns {Promise<Object>} Dashboard statistics
   */
  getDashboardStats: async () => {
    const response = await apiClient.get('/support/tickets/stats');
    return response.data;
  },

  /**
   * Update ticket status via drag-and-drop (Super Admin only).
   * 
   * @param {string} ticketId - Ticket ID
   * @param {string} newStatus - New status value
   * @returns {Promise<Object>} Update result
   */
  updateTicketStatus: async (ticketId, newStatus) => {
    const response = await apiClient.post(`/support/tickets/${ticketId}/status?new_status=${encodeURIComponent(newStatus)}`);
    return response.data;
  },
};

export default boardService;
