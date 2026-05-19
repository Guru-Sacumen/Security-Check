/**
 * NotificationBell Component
 * 
 * Bell icon with unread count badge and notification dropdown.
 */
import React from 'react';
import { Bell } from 'lucide-react';
import useNotifications from '../../common/hooks/useNotifications';
import NotificationDropdown from './NotificationDropdown';

/**
 * NotificationBell component with dropdown.
 * 
 * Displays bell icon with unread count badge.
 * Opens dropdown on click showing notifications list.
 */
const NotificationBell = () => {
  const {
    notifications,
    unreadCount,
    total,
    loading,
    isOpen,
    toggleOpen,
    closeDropdown,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    searchNotifications,
  } = useNotifications();

  return (
    <div className="relative">
      {/* Bell button */}
      <button
        data-notification-bell
        onClick={toggleOpen}
        className="
          flex items-center justify-center
          p-2 rounded-xl transition-all
          hover:bg-gray-100 dark:hover:bg-gray-700
          focus:outline-none focus:ring-2 focus:ring-brand-orange/50
        "
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
      >
        <div className="relative">
          <Bell className="w-5 h-5 text-gray-600 dark:text-gray-300" />
          
          {/* Unread count badge */}
          {unreadCount > 0 && (
            <span className="
              absolute -top-1.5 -right-1.5
              min-w-[18px] h-[18px]
              flex items-center justify-center
              text-[10px] font-bold text-white
              bg-brand-orange rounded-full
              px-1
            ">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </div>
      </button>

      {/* Dropdown */}
      {isOpen && (
        <NotificationDropdown
          notifications={notifications}
          unreadCount={unreadCount}
          total={total}
          loading={loading}
          onMarkAsRead={markAsRead}
          onMarkAllAsRead={markAllAsRead}
          onDelete={deleteNotification}
          onSearch={searchNotifications}
          onClose={closeDropdown}
        />
      )}
    </div>
  );
};

export default NotificationBell;
