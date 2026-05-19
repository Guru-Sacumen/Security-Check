/**
 * Unit tests for notificationService.
 * 
 * Tests API client integration with fully mocked dependencies.
 */

import { vi, beforeEach, describe, test, expect } from 'vitest';
import notificationService from '../../../src/common/services/notificationService';
import apiClient from '../../../src/common/services/apiClient';

// Mock apiClient
vi.mock('../../../src/common/services/apiClient');

describe('notificationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getNotifications', () => {
    test('calls API with correct parameters', async () => {
      const mockData = { 
        notifications: [], 
        total: 0, 
        unread_count: 0 
      };
      apiClient.get.mockResolvedValue({ data: mockData });

      const result = await notificationService.getNotifications({ 
        unread_only: true 
      });

      expect(apiClient.get).toHaveBeenCalledWith('/notifications', {
        unread_only: true,
        search: null
      });
      expect(result).toEqual(mockData);
    });

    test('uses default parameters when none provided', async () => {
      const mockData = { 
        notifications: [], 
        total: 0, 
        unread_count: 0 
      };
      apiClient.get.mockResolvedValue({ data: mockData });

      await notificationService.getNotifications();

      expect(apiClient.get).toHaveBeenCalledWith('/notifications', {
        unread_only: false,
        search: null
      });
    });

    test('includes search parameter when provided', async () => {
      const mockData = { 
        notifications: [], 
        total: 0, 
        unread_count: 0 
      };
      apiClient.get.mockResolvedValue({ data: mockData });

      await notificationService.getNotifications({ 
        search: 'ticket' 
      });

      expect(apiClient.get).toHaveBeenCalledWith('/notifications', {
        unread_only: false,
        search: 'ticket'
      });
    });

    test('handles API errors', async () => {
      const error = new Error('Network error');
      apiClient.get.mockRejectedValue(error);

      await expect(notificationService.getNotifications())
        .rejects.toThrow('Network error');
    });

    test('handles 401 unauthorized error', async () => {
      const error = {
        response: { status: 401, data: { detail: 'Unauthorized' } }
      };
      apiClient.get.mockRejectedValue(error);

      await expect(notificationService.getNotifications())
        .rejects.toEqual(error);
    });
  });

  describe('getUnreadCount', () => {
    test('returns correct format', async () => {
      const mockData = { unread_count: 5, total: 10 };
      apiClient.get.mockResolvedValue({ data: mockData });

      const result = await notificationService.getUnreadCount();

      expect(apiClient.get).toHaveBeenCalledWith('/notifications/unread-count');
      expect(result).toEqual(mockData);
      expect(result.unread_count).toBe(5);
      expect(result.total).toBe(10);
    });

    test('handles zero counts', async () => {
      const mockData = { unread_count: 0, total: 0 };
      apiClient.get.mockResolvedValue({ data: mockData });

      const result = await notificationService.getUnreadCount();

      expect(result.unread_count).toBe(0);
      expect(result.total).toBe(0);
    });

    test('handles API errors', async () => {
      apiClient.get.mockRejectedValue(new Error('API Error'));

      await expect(notificationService.getUnreadCount())
        .rejects.toThrow('API Error');
    });
  });

  describe('markAsRead', () => {
    test('calls correct endpoint with notification ID', async () => {
      const mockData = { success: true, marked_count: 1 };
      apiClient.patch.mockResolvedValue({ data: mockData });

      const result = await notificationService.markAsRead('notification-id');

      expect(apiClient.patch).toHaveBeenCalledWith('/notifications/notification-id/read');
      expect(result).toEqual(mockData);
    });

    test('handles successful response', async () => {
      const mockData = { success: true, marked_count: 1 };
      apiClient.patch.mockResolvedValue({ data: mockData });

      const result = await notificationService.markAsRead('notif-123');

      expect(result.success).toBe(true);
      expect(result.marked_count).toBe(1);
    });

    test('handles not found error', async () => {
      const error = {
        response: { status: 404, data: { detail: 'Notification not found' } }
      };
      apiClient.patch.mockRejectedValue(error);

      await expect(notificationService.markAsRead('non-existent'))
        .rejects.toEqual(error);
    });
  });

  describe('markAllAsRead', () => {
    test('calls correct endpoint', async () => {
      const mockData = { success: true, marked_count: 5 };
      apiClient.patch.mockResolvedValue({ data: mockData });

      const result = await notificationService.markAllAsRead();

      expect(apiClient.patch).toHaveBeenCalledWith('/notifications/mark-all-read');
      expect(result).toEqual(mockData);
    });

    test('returns marked count', async () => {
      const mockData = { success: true, marked_count: 10 };
      apiClient.patch.mockResolvedValue({ data: mockData });

      const result = await notificationService.markAllAsRead();

      expect(result.marked_count).toBe(10);
    });

    test('handles zero notifications marked', async () => {
      const mockData = { success: true, marked_count: 0 };
      apiClient.patch.mockResolvedValue({ data: mockData });

      const result = await notificationService.markAllAsRead();

      expect(result.marked_count).toBe(0);
    });
  });

  describe('deleteNotification', () => {
    test('calls correct endpoint with notification ID', async () => {
      const mockData = { success: true };
      apiClient.delete.mockResolvedValue({ data: mockData });

      const result = await notificationService.deleteNotification('notification-id');

      expect(apiClient.delete).toHaveBeenCalledWith('/notifications/notification-id');
      expect(result).toEqual(mockData);
    });

    test('handles successful deletion', async () => {
      const mockData = { success: true };
      apiClient.delete.mockResolvedValue({ data: mockData });

      const result = await notificationService.deleteNotification('notif-123');

      expect(result.success).toBe(true);
    });

    test('handles not found error', async () => {
      const error = {
        response: { status: 404, data: { detail: 'Notification not found' } }
      };
      apiClient.delete.mockRejectedValue(error);

      await expect(notificationService.deleteNotification('non-existent'))
        .rejects.toEqual(error);
    });

    test('handles unauthorized error', async () => {
      const error = {
        response: { status: 403, data: { detail: 'Not authorized' } }
      };
      apiClient.delete.mockRejectedValue(error);

      await expect(notificationService.deleteNotification('notif-123'))
        .rejects.toEqual(error);
    });
  });

  describe('broadcastNotification', () => {
    test('requires payload', async () => {
      const mockData = { success: true, total_sent: 50 };
      apiClient.post.mockResolvedValue({ data: mockData });

      const payload = {
        title: 'System Announcement',
        message: 'Maintenance scheduled'
      };

      const result = await notificationService.broadcastNotification(payload);

      expect(apiClient.post).toHaveBeenCalledWith('/notifications/broadcast', payload);
      expect(result).toEqual(mockData);
    });

    test('handles successful broadcast', async () => {
      const mockData = { success: true, total_sent: 100 };
      apiClient.post.mockResolvedValue({ data: mockData });

      const payload = {
        title: 'Critical Update',
        message: 'Security patch required'
      };

      const result = await notificationService.broadcastNotification(payload);

      expect(result.total_sent).toBe(100);
    });

    test('handles unauthorized broadcast', async () => {
      const error = {
        response: { status: 403, data: { detail: 'Superadmin only' } }
      };
      apiClient.post.mockRejectedValue(error);

      const payload = {
        title: 'Test',
        message: 'Message'
      };

      await expect(notificationService.broadcastNotification(payload))
        .rejects.toEqual(error);
    });
  });

  describe('error handling', () => {
    test('propagates network errors', async () => {
      const networkError = new Error('Network failure');
      apiClient.get.mockRejectedValue(networkError);

      await expect(notificationService.getNotifications())
        .rejects.toThrow('Network failure');
    });

    test('propagates timeout errors', async () => {
      const timeoutError = new Error('Request timeout');
      apiClient.get.mockRejectedValue(timeoutError);

      await expect(notificationService.getUnreadCount())
        .rejects.toThrow('Request timeout');
    });

    test('handles malformed response data', async () => {
      apiClient.get.mockResolvedValue({ data: null });

      const result = await notificationService.getNotifications();

      expect(result).toBeNull();
    });
  });
});
