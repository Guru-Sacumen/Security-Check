/**
 * Attachment Service - API calls for file attachment operations.
 * 
 * Provides methods for file upload, download, and deletion
 * with progress tracking.
 */
import apiClient from '../../../common/services/apiClient';
import { normalizeApiOrigin } from '../../../common/utils/apiUtils';

export const attachmentService = {
  /**
   * Get attachments for a ticket.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {Object} params - Optional query parameters
   * @returns {Promise<Array>} List of attachments
   */
  getAttachments: async (ticketId, params = {}) => {
    const response = await apiClient.get(`/support/tickets/${ticketId}/attachments`, { params });
    return response.data;
  },

  /**
   * Upload a file attachment.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {File} file - File to upload
   * @param {Function} onProgress - Progress callback (0-100)
   * @returns {Promise<Object>} Uploaded attachment info
   */
  uploadAttachment: async (ticketId, file, onProgress) => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await apiClient.post(`/support/tickets/${ticketId}/attachments`, formData, {
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percentCompleted);
        }
      },
    });
    return response.data;
  },

  /**
   * Get download URL for an attachment.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<Object>} Signed download URL
   */
  getDownloadUrl: async (ticketId, attachmentId) => {
    const response = await apiClient.get(`/support/tickets/${ticketId}/attachments/${attachmentId}/download`);
    return response.data;
  },

  /**
   * Download an attachment directly.
   * 
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<Object>} Response with blob data and headers
   */
  downloadAttachment: async (attachmentId) => {
    // Get auth token for the request
    const token = localStorage.getItem('connectx_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    
    // Use the direct file download endpoint
    const response = await fetch(`${normalizeApiOrigin()}/support/attachments/${attachmentId}/file`, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    
    if (!response.ok) {
      throw new Error(`Download failed: ${response.statusText}`);
    }
    
    // Get filename from Content-Disposition header or use default
    const contentDisposition = response.headers.get('Content-Disposition');
    let filename = 'download';
    if (contentDisposition) {
      const filenameMatch = contentDisposition.match(/filename="?(.+)"?/);
      if (filenameMatch) {
        filename = filenameMatch[1];
      }
    }
    
    const blob = await response.blob();
    return { blob, filename };
  },

  /**
   * Delete an attachment.
   * 
   * @param {string} ticketId - Ticket ID
   * @param {string} attachmentId - Attachment ID
   * @returns {Promise<Object>} Deletion result
   */
  deleteAttachment: async (ticketId, attachmentId) => {
    const response = await apiClient.delete(`/support/tickets/${ticketId}/attachments/${attachmentId}`);
    return response.data;
  },

  /**
   * Validate file before upload.
   * 
   * @param {File} file - File to validate
   * @returns {Object} Validation result with isValid and error
   */
  validateFile: (file) => {
    const MAX_SIZE = 10 * 1024 * 1024; // 10MB
    const ALLOWED_TYPES = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'application/zip',
      'text/x-log',
    ];

    if (file.size > MAX_SIZE) {
      return {
        isValid: false,
        error: 'File size exceeds 10MB limit',
      };
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return {
        isValid: false,
        error: 'File type not allowed. Allowed: images, PDF, Word, Excel, text, zip, log files',
      };
    }

    return { isValid: true, error: null };
  },
};

export default attachmentService;
