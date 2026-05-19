/**
 * Notification Service
 * 
 * Provides API methods for fetching, reading, and managing notifications.
 */
import apiClient from './apiClient';

const NOTIFICATIONS_BASE = '/notifications';

/**
 * Get all notifications for the current user.
 * 
 * @param {Object} params - Query parameters
 * @param {boolean} params.unread_only - Only return unread notifications
 * @param {string} params.search - Search query for title/message
 * @returns {Promise<Object>} Notification list response
 */
export const getNotifications = async (params = {}) => {
  const response = await apiClient.get(NOTIFICATIONS_BASE, {
    unread_only: params.unread_only || false,
    search: params.search || null,
  });
  return response.data;
};

/**
 * Get unread notification count for the current user.
 * Lightweight endpoint for polling notification badge.
 * 
 * @returns {Promise<Object>} { unread_count: number, total: number }
 */
export const getUnreadCount = async () => {
  const response = await apiClient.get(`${NOTIFICATIONS_BASE}/unread-count`);
  return response.data;
};

/**
 * Mark a single notification as read.
 * 
 * @param {string} notificationId - ID of the notification to mark as read
 * @returns {Promise<Object>} { success: boolean, marked_count: number }
 */
export const markAsRead = async (notificationId) => {
  const response = await apiClient.patch(`${NOTIFICATIONS_BASE}/${notificationId}/read`);
  return response.data;
};

/**
 * Mark all notifications as read for the current user.
 * 
 * @returns {Promise<Object>} { success: boolean, marked_count: number }
 */
export const markAllAsRead = async () => {
  const response = await apiClient.patch(`${NOTIFICATIONS_BASE}/mark-all-read`);
  return response.data;
};

/**
 * Broadcast a notification to users (Super Admin only).
 * 
 * @param {Object} payload - Broadcast payload
 * @param {string} payload.title - Notification title
 * @param {string} payload.message - Notification message
 * @param {string} payload.notification_type - Type of notification
 * @param {string} payload.severity - Severity level
 * @param {string} payload.module - Source module
 * @param {string[]} payload.tenant_ids - Target tenant IDs (null for all)
 * @returns {Promise<Object>} { success: boolean, recipients_count: number }
 */
export const broadcastNotification = async (payload) => {
  const response = await apiClient.post(`${NOTIFICATIONS_BASE}/broadcast`, payload);
  return response.data;
};

/**
 * Delete a single notification.
 * 
 * @param {string} notificationId - ID of the notification to delete
 * @returns {Promise<Object>} { success: boolean, deleted_count: number }
 */
export const deleteNotification = async (notificationId) => {
  const response = await apiClient.delete(`${NOTIFICATIONS_BASE}/${notificationId}`);
  return response.data;
};

export default {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  broadcastNotification,
  deleteNotification,
};
