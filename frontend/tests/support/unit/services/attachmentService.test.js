/**
 * Unit tests for attachmentService.
 * 
 * Tests API calls for attachment management operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { attachmentService } from '../../../../src/modules/support/services/attachmentService';
import apiClient from '../../../../src/common/services/apiClient';

// Mock the apiClient
vi.mock('../../../../src/common/services/apiClient');

describe('attachmentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getAttachments', () => {
    it('fetches attachments for a ticket', async () => {
      const mockResponse = { data: { attachments: [] } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await attachmentService.getAttachments('ticket-123');

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/attachments', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('uploadAttachment', () => {
    it('uploads a file attachment', async () => {
      const mockFile = new File(['test content'], 'test.txt', { type: 'text/plain' });
      const mockResponse = { data: { id: 'attachment-123', filename: 'test.txt' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await attachmentService.uploadAttachment('ticket-123', mockFile);

      expect(apiClient.post).toHaveBeenCalledWith(
        '/support/tickets/ticket-123/attachments',
        expect.any(FormData),
        expect.objectContaining({
          onUploadProgress: expect.any(Function)
        })
      );
      expect(result).toEqual(mockResponse.data);
    });

    it('calls progress callback during upload', async () => {
      const mockFile = new File(['test content'], 'test.txt', { type: 'text/plain' });
      const mockResponse = { data: { id: 'attachment-123' } };
      const onProgress = vi.fn();
      
      apiClient.post.mockImplementation((url, data, config) => {
        // Simulate progress event
        if (config.onUploadProgress) {
          config.onUploadProgress({ loaded: 50, total: 100 });
        }
        return Promise.resolve(mockResponse);
      });

      await attachmentService.uploadAttachment('ticket-123', mockFile, onProgress);

      expect(onProgress).toHaveBeenCalledWith(50);
    });
  });

  describe('getDownloadUrl', () => {
    it('gets download URL for an attachment', async () => {
      const mockResponse = { data: { url: 'https://example.com/download', expires_at: '2024-01-01' } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await attachmentService.getDownloadUrl('ticket-123', 'attachment-123');

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123/attachments/attachment-123/download');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('deleteAttachment', () => {
    it('deletes an attachment', async () => {
      const mockResponse = { data: { success: true } };
      apiClient.delete.mockResolvedValue(mockResponse);

      const result = await attachmentService.deleteAttachment('ticket-123', 'attachment-123');

      expect(apiClient.delete).toHaveBeenCalledWith('/support/tickets/ticket-123/attachments/attachment-123');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('validateFile', () => {
    it('validates file within size limit', () => {
      const mockFile = { size: 5 * 1024 * 1024, type: 'application/pdf' }; // 5MB

      const result = attachmentService.validateFile(mockFile);

      expect(result.isValid).toBe(true);
      expect(result.error).toBeNull();
    });

    it('rejects file exceeding size limit', () => {
      const mockFile = { size: 15 * 1024 * 1024, type: 'application/pdf' }; // 15MB

      const result = attachmentService.validateFile(mockFile);

      expect(result.isValid).toBe(false);
      expect(result.error).toContain('size');
    });

    it('validates allowed file types', () => {
      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'application/pdf',
        'text/plain'
      ];

      allowedTypes.forEach(type => {
        const mockFile = { size: 1024, type };
        const result = attachmentService.validateFile(mockFile);
        expect(result.isValid).toBe(true);
      });
    });

    it('rejects disallowed file types', () => {
      const mockFile = { size: 1024, type: 'application/x-msdownload' }; // .exe

      const result = attachmentService.validateFile(mockFile);

      expect(result.isValid).toBe(false);
      expect(result.error).toContain('type');
    });
  });
});
