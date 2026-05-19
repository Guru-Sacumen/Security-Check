/**
 * NotificationDropdown Component
 * 
 * Dropdown panel showing list of notifications with mark all read option.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2, Search } from 'lucide-react';
import NotificationItem from './NotificationItem';
import { useAuth } from '../../common/hooks/useAuth';

/**
 * Get navigation path for a notification entity.
 * 
 * @param {Object} notification - Notification object
 * @param {Object} user - Current user object
 * @returns {string|null} Navigation path or null
 */
const getEntityPath = (notification, user) => {
  const { entity_type, entity_id } = notification;
  
  if (!entity_id) return null;
  
  const type = (entity_type || '').toUpperCase();

  const routeMap = {
    'TICKET': `/support/tickets/${entity_id}`,
    'TICKET_CREATED': `/support/tickets/${entity_id}`,
    'TICKET_ASSIGNED': `/support/tickets/${entity_id}`,
    'TICKET_STATUS_UPDATE': `/support/tickets/${entity_id}`,
    'TICKET_COMMENT': `/support/tickets/${entity_id}`,
    'TICKET_PRIORITY_CHANGED': `/support/tickets/${entity_id}`,
    'SANDBOX': '/lab-validation',
    'SANDBOX_UPDATE': '/lab-validation',
    'CONNECTOR': '/integration-library',
    'CONNECTOR_REQUEST': '/integration-library',
    'TESTING': '/automated-testing',
    'MONITOR': '/agentic-monitor',
  };
  
  // Check if user is Super Admin (not impersonating)
  const isSuperAdmin = user?.superadmin && !user?.is_impersonating && !user?.impersonated_by;
  const pathPrefix = isSuperAdmin ? '/admin' : '';
  
  for (const [key, path] of Object.entries(routeMap)) {
    if (type.includes(key)) {
      return pathPrefix + path;  // Add prefix for Super Admins
    }
  }
  
  return null;
};

/**
 * NotificationDropdown component.
 * 
 * @param {Object} props - Component props
 * @param {Array} props.notifications - List of notifications
 * @param {number} props.unreadCount - Unread notification count
 * @param {number} props.total - Total notification count
 * @param {boolean} props.loading - Loading state
 * @param {Function} props.onMarkAsRead - Mark single as read handler
 * @param {Function} props.onMarkAllAsRead - Mark all as read handler
 * @param {Function} props.onDelete - Delete single notification handler
 * @param {Function} props.onSearch - Search handler
 * @param {Function} props.onClose - Close dropdown handler
 */
const NotificationDropdown = ({
  notifications = [],
  unreadCount = 0,
  total = 0,
  loading = false,
  onMarkAsRead,
  onMarkAllAsRead,
  onDelete,
  onSearch,
  onClose,
}) => {
  const navigate = useNavigate();
  const dropdownRef = useRef(null);
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');

  // Handle search with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (onSearch) {
        onSearch(searchQuery);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, onSearch]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        // Check if click is on the bell icon (parent trigger)
        const bellButton = event.target.closest('[data-notification-bell]');
        if (!bellButton) {
          onClose?.();
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const handleNotificationClick = (notification) => {
    const path = getEntityPath(notification, user);
    if (path) {
      onClose?.();
      navigate(path);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (onMarkAllAsRead) {
      await onMarkAllAsRead();
    }
  };

  return (
    <div
      ref={dropdownRef}
      className="
        absolute right-0 top-full mt-2
        w-80 max-w-[calc(100vw-2rem)]
        bg-white dark:bg-gray-800
        rounded-xl shadow-xl
        border border-gray-200 dark:border-gray-700
        z-50 overflow-hidden
        sm:w-96
      "
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
            Notifications
          </h3>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllAsRead}
              className="flex items-center gap-1.5 text-sm text-brand-orange hover:text-brand-orange/80 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
        
        {/* Search bar */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search notifications..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand-orange/50"
          />
        </div>
      </div>

      {/* Notifications list */}
      <div className="max-h-[400px] overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 text-gray-400 animate-spin" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 px-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No notifications yet
            </p>
          </div>
        ) : (
          notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              onClick={handleNotificationClick}
              onMarkAsRead={onMarkAsRead}
              onDelete={onDelete}
            />
          ))
        )}
      </div>


      {/* Footer */}
      {total > 0 && (
        <div className="px-4 py-2 border-t border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-750">
          <p className="text-xs text-gray-500 dark:text-gray-400 text-right">
            {total} available
          </p>
        </div>
      )}
    </div>
  );
};

export default NotificationDropdown;
