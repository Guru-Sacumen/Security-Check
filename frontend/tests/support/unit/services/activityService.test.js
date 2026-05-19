/**
 * Unit tests for activityService.
 * 
 * Tests API calls for activity timeline operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { activityService } from '../../../../src/modules/support/services/activityService';
import apiClient from '../../../../src/common/services/apiClient';

// Mock the apiClient
vi.mock('../../../../src/common/services/apiClient');

describe('activityService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getActivity', () => {
    it('fetches activity for a ticket', async () => {
      const mockResponse = { data: { events: [], has_more: false } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await activityService.getActivity('ticket-123');

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/activity', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });

    it('fetches activity with pagination', async () => {
      const mockResponse = { data: { events: [], has_more: true } };
      apiClient.get.mockResolvedValue(mockResponse);

      await activityService.getActivity('ticket-123', { page: 2, page_size: 20 });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/activity', { params: { page: 2, page_size: 20 } });
    });
  });
});
