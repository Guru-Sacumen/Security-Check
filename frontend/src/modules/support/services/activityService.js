/**
 * Activity Service - API calls for ticket activity timeline.
 * 
 * Provides methods for fetching activity events for tickets.
 */
import apiClient from '../../../common/services/apiClient';

export const activityService = {
  /**
   * Get activity timeline for a ticket.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {Object} params - Query parameters
   * @param {number} params.page - Page number
   * @param {number} params.page_size - Items per page
   * @returns {Promise<Object>} Paginated activity events
   */
  getActivity: async (ticketId, params = {}) => {
    const response = await apiClient.get(`/support/tickets/${ticketId}/activity`, { params });
    return response.data;
  },
};

export default activityService;
