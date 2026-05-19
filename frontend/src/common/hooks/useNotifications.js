/**
 * useNotifications Hook
 * 
 * Custom React hook for managing notification state and actions.
 * Provides automatic polling for unread count updates.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import notificationService from '../services/notificationService';
import { useAuth } from './useAuth';
import { logError } from '../utils/errorHandler';

const POLLING_INTERVAL = 10000; // 10 seconds for immediate notification visibility

/**
 * Hook for managing notifications with auto-refresh.
 * 
 * @param {Object} options - Hook options
 * @param {boolean} options.enablePolling - Enable automatic polling (default: true)
 * @param {number} options.pollingInterval - Polling interval in ms (default: 60000)
 * @returns {Object} Notification state and actions
 */
export const useNotifications = (options = {}) => {
  const {
    enablePolling = true,
    pollingInterval = POLLING_INTERVAL,
  } = options;

  const { isAuthenticated, loading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  
  const pollingRef = useRef(null);
  const isMountedRef = useRef(true);

  /**
   * Fetch unread notification count.
   */
  const fetchUnreadCount = useCallback(async () => {
    try {
      const data = await notificationService.getUnreadCount();
      if (isMountedRef.current) {
        setUnreadCount(data.unread_count);
        setTotal(data.total);
      }
    } catch (err) {
      throw err;
    }
  }, []);

  /**
   * Fetch all notifications with optional search.
   */
  const fetchNotifications = useCallback(async (searchQuery = '') => {
    setLoading(true);
    setError(null);
    
    try {
      const data = await notificationService.getNotifications({
        search: searchQuery || null,
      });
      
      if (isMountedRef.current) {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unread_count);
        setTotal(data.total);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setError(err.message);
      }
      throw err;
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  /**
   * Search notifications.
   */
  const searchNotifications = useCallback(async (searchQuery) => {
    return await fetchNotifications(searchQuery);
  }, [fetchNotifications]);

  /**
   * Force refresh notifications and unread count.
   * Use after actions that create notifications.
   */
  const forceRefresh = useCallback(async () => {
    await fetchUnreadCount();
    if (isOpen) {
      await fetchNotifications();
    }
  }, [fetchUnreadCount, fetchNotifications, isOpen]);

  /**
   * Mark a single notification as read.
   */
  const markAsRead = useCallback(async (notificationId) => {
    try {
      await notificationService.markAsRead(notificationId);
      
      // Refetch to get accurate server state
      await fetchUnreadCount();
      
      if (isMountedRef.current) {
        setNotifications(prev => 
          prev.map(n => 
            n.id === notificationId ? { ...n, is_read: true } : n
          )
        );
      }
      
      return true;
    } catch (err) {
      return false;
    }
  }, [fetchUnreadCount]);

  /**
   * Mark all notifications as read.
   */
  const markAllAsRead = useCallback(async () => {
    try {
      await notificationService.markAllAsRead();
      
      // Refetch to get accurate server state
      await fetchUnreadCount();
      
      if (isMountedRef.current) {
        setNotifications(prev => 
          prev.map(n => ({ ...n, is_read: true }))
        );
      }
      
      return true;
    } catch (err) {
      return false;
    }
  }, [fetchUnreadCount]);

  /**
   * Delete a single notification.
   */
  const deleteNotification = useCallback(async (notificationId) => {
    try {
      await notificationService.deleteNotification(notificationId);
      
      // Refetch to get accurate server state
      await fetchUnreadCount();
      
      if (isMountedRef.current) {
        setNotifications(prev => prev.filter(n => n.id !== notificationId));
      }
      
      return true;
    } catch (err) {
      logError('deleteNotification', err, {
        notificationId,
        action: 'delete_notification_failed'
      });
      return false;
    }
  }, [fetchUnreadCount]);

  /**
   * Toggle dropdown open state.
   */
  const toggleOpen = useCallback(() => {
    setIsOpen(prev => {
      const newState = !prev;
      if (newState) {
        fetchNotifications();
      }
      return newState;
    });
  }, [fetchNotifications]);

  /**
   * Close dropdown.
   */
  const closeDropdown = useCallback(() => {
    setIsOpen(false);
  }, []);

  // Initial fetch and setup polling
  useEffect(() => {
    isMountedRef.current = true;
    
    // Only fetch notifications if user is authenticated and auth is not loading
    if (!isAuthenticated || authLoading) {
      return;
    }
    
    // Initial fetch
    fetchUnreadCount();
    
    // Setup polling
    if (enablePolling) {
      pollingRef.current = setInterval(fetchUnreadCount, pollingInterval);
    }
    
    return () => {
      isMountedRef.current = false;
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, [enablePolling, pollingInterval, fetchUnreadCount, isAuthenticated, authLoading]);

  return {
    notifications,
    unreadCount,
    total,
    loading,
    error,
    isOpen,
    fetchNotifications,
    searchNotifications,
    fetchUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    toggleOpen,
    closeDropdown,
    forceRefresh,
  };
};

export default useNotifications;
