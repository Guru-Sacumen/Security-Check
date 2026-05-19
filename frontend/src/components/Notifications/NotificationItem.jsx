/**
 * NotificationItem Component
 * 
 * Individual notification item with colored severity dot, title, message, and timestamp.
 */
import React, { useState } from 'react';
import { X } from 'lucide-react';

/**
 * Get severity dot color based on notification type/severity.
 * 
 * @param {string} severity - Notification severity level
 * @param {string} type - Notification type
 * @returns {string} Tailwind CSS color classes
 */
const getSeverityColor = (severity, type) => {
  const upperSeverity = (severity || '').toUpperCase();
  const upperType = (type || '').toUpperCase();
  
  // Critical - Red dot
  if (upperSeverity === 'CRITICAL' || 
      upperType.includes('INCIDENT') || 
      upperType.includes('EXPIR')) {
    return 'bg-red-500';
  }
  
  // Warning - Yellow dot
  if (upperSeverity === 'WARNING' || 
      upperType.includes('STATUS')) {
    return 'bg-yellow-500';
  }
  
  // Info - Blue dot (default)
  return 'bg-blue-500';
};

/**
 * NotificationItem component.
 * 
 * @param {Object} props - Component props
 * @param {Object} props.notification - Notification data
 * @param {Function} props.onClick - Click handler
 * @param {Function} props.onMarkAsRead - Mark as read handler
 * @param {Function} props.onDelete - Delete handler
 */
const NotificationItem = ({ notification, onClick, onMarkAsRead, onDelete }) => {
  const [isHovered, setIsHovered] = useState(false);
  
  const {
    id,
    title,
    message,
    severity,
    notification_type,
    is_read,
    time_ago,
    entity_type,
    entity_id,
  } = notification;

  const handleClick = () => {
    if (!is_read && onMarkAsRead) {
      onMarkAsRead(id);
    }
    if (onClick) {
      onClick(notification);
    }
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    if (onDelete) {
      onDelete(id);
    }
  };

  const dotColor = getSeverityColor(severity, notification_type || entity_type);

  return (
    <div
      className={`
        relative flex items-start gap-3 p-4 cursor-pointer transition-colors
        hover:bg-gray-50 dark:hover:bg-gray-700
        ${!is_read ? 'bg-blue-50/50 dark:bg-blue-900/10' : ''}
        border-b border-gray-100 dark:border-gray-700 last:border-b-0
      `}
      onClick={handleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Severity dot indicator */}
      <div className="flex-shrink-0 pt-1">
        <div className="flex items-center gap-1.5">
          <span className={`w-2.5 h-2.5 rounded-full ${dotColor}`} />
        </div>
      </div>
      
      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className={`
          text-sm font-medium text-gray-900 dark:text-gray-100
          ${!is_read ? 'font-semibold' : ''}
        `}>
          {title}
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
          {message}
        </p>
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
          {time_ago || 'Just now'}
        </p>
      </div>
      
      {/* Delete button (cross icon) */}
      {isHovered && onDelete && (
        <button
          onClick={handleDelete}
          className="flex-shrink-0 p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
          aria-label="Delete notification"
        >
          <X className="w-4 h-4 text-gray-500 dark:text-gray-400" />
        </button>
      )}
      
      {/* Unread indicator */}
      {!is_read && !isHovered && (
        <div className="flex-shrink-0">
          <span className="w-2 h-2 rounded-full bg-brand-orange block" />
        </div>
      )}
    </div>
  );
};

export default NotificationItem;
