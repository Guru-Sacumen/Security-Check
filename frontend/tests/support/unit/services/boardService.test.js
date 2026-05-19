/**
 * Unit tests for boardService.
 * 
 * Tests API calls for Kanban board operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { boardService } from '../../../../src/modules/support/services/boardService';
import apiClient from '../../../../src/common/services/apiClient';

vi.mock('../../../../src/common/services/apiClient');

describe('boardService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getBoardData', () => {
    it('fetches board data without filters', async () => {
      const mockResponse = { data: { columns: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await boardService.getBoardData();

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/board', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });

    it('fetches board data with priority filter', async () => {
      const mockResponse = { data: { columns: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      await boardService.getBoardData({ priority: 'High' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/board', { params: { priority: 'High' } });
    });

    it('fetches board data with assignee filter', async () => {
      const mockResponse = { data: { columns: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      await boardService.getBoardData({ assigned_to: 'user-123' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/board', { params: { assigned_to: 'user-123' } });
    });

    it('fetches board data with module filter', async () => {
      const mockResponse = { data: { columns: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      await boardService.getBoardData({ module: 'integration_library' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/board', { params: { module: 'integration_library' } });
    });
  });

  describe('updateTicketStatus', () => {
    it('updates ticket status via drag-and-drop', async () => {
      const mockResponse = { data: { id: 'ticket-123', status: 'In Progress' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await boardService.updateTicketStatus('ticket-123', 'In Progress');

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/status?new_status=In%20Progress');
      expect(result).toEqual(mockResponse.data);
    });

    it('handles status with spaces correctly', async () => {
      const mockResponse = { data: { id: 'ticket-123', status: 'To Do' } };
      apiClient.post.mockResolvedValue(mockResponse);

      await boardService.updateTicketStatus('ticket-123', 'To Do');

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/status?new_status=To%20Do');
    });
  });
});
