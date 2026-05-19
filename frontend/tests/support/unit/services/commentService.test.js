/**
 * Unit tests for commentService.
 * 
 * Tests API calls for comment management operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { commentService } from '../../../../src/modules/support/services/commentService';
import apiClient from '../../../../src/common/services/apiClient';

// Mock the apiClient
vi.mock('../../../../src/common/services/apiClient');

describe('commentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getComments', () => {
    it('fetches comments for a ticket', async () => {
      const mockResponse = { data: { comments: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await commentService.getComments('ticket-123');

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/comments', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });

    it('fetches comments with pagination', async () => {
      const mockResponse = { data: { comments: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      await commentService.getComments('ticket-123', { page: 2, page_size: 10 });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/comments', { params: { page: 2, page_size: 10 } });
    });
  });

  describe('createComment', () => {
    it('creates a user comment', async () => {
      const commentData = { body: 'Test comment', visibility: 'user' };
      const mockResponse = { data: { id: 'comment-123', ...commentData } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await commentService.createComment('ticket-123', commentData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/comments', commentData);
      expect(result).toEqual(mockResponse.data);
    });

    it('creates an internal comment', async () => {
      const commentData = { body: 'Internal note', visibility: 'internal' };
      const mockResponse = { data: { id: 'comment-123', ...commentData } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await commentService.createComment('ticket-123', commentData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/comments', commentData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('updateComment', () => {
    it('updates a comment', async () => {
      const updateData = { body: 'Updated comment' };
      const mockResponse = { data: { id: 'comment-123', body: 'Updated comment' } };
      apiClient.patch.mockResolvedValue(mockResponse);

      const result = await commentService.updateComment('ticket-123', 'comment-123', updateData);

      expect(apiClient.patch).toHaveBeenCalledWith('/support/tickets/ticket-123/comments/comment-123', updateData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('deleteComment', () => {
    it('deletes a comment', async () => {
      const mockResponse = { data: { success: true } };
      apiClient.delete.mockResolvedValue(mockResponse);

      const result = await commentService.deleteComment('ticket-123', 'comment-123');

      expect(apiClient.delete).toHaveBeenCalledWith('/support/tickets/ticket-123/comments/comment-123');
      expect(result).toEqual(mockResponse.data);
    });
  });
});
