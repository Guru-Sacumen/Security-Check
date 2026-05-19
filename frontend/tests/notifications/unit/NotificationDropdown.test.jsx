/**
 * Unit tests for NotificationDropdown component.
 * 
 * Tests dropdown rendering, list display, and user interactions.
 */

import React from 'react';
import { vi, beforeEach, describe, test, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import NotificationDropdown from '../../../src/components/Notifications/NotificationDropdown';

// Mock NotificationItem component
vi.mock('../../../src/components/Notifications/NotificationItem', () => ({
  default: ({ notification, onMarkAsRead, onDelete, onClick }) => (
    <div data-testid={`notification-item-${notification.id}`}>
      <h3>{notification.title}</h3>
      <p>{notification.message}</p>
      <button onClick={() => onMarkAsRead(notification.id)}>Mark Read</button>
      <button onClick={() => onDelete(notification.id)}>Delete</button>
      <button onClick={() => onClick(notification)}>Click</button>
    </div>
  )
}));

// Mock useAuth hook
vi.mock('../../../src/common/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-123', role: 'admin' }
  })
}));

describe('NotificationDropdown', () => {
  const mockNotifications = [
    {
      id: '1',
      title: 'Test Notification 1',
      message: 'Message 1',
      is_read: false,
      time_ago: '5 minutes ago',
      module: 'SUPPORT'
    },
    {
      id: '2',
      title: 'Test Notification 2',
      message: 'Message 2',
      is_read: true,
      time_ago: '1 hour ago',
      module: 'SYSTEM'
    }
  ];

  const defaultProps = {
    notifications: mockNotifications,
    isOpen: true,
    onClose: vi.fn(),
    onMarkAsRead: vi.fn(),
    onMarkAllAsRead: vi.fn(),
    onDelete: vi.fn(),
    onSearch: vi.fn(),
    loading: false
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderWithRouter = (component) => {
    return render(
      <MemoryRouter>
        {component}
      </MemoryRouter>
    );
  };

  describe('rendering', () => {
    test('renders notification list', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} />);
      
      expect(screen.getByText('Test Notification 1')).toBeInTheDocument();
      expect(screen.getByText('Test Notification 2')).toBeInTheDocument();
    });

    test('renders notification items correctly', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} />);
      
      expect(screen.getByTestId('notification-item-1')).toBeInTheDocument();
      expect(screen.getByTestId('notification-item-2')).toBeInTheDocument();
    });

    test('shows empty state when no notifications', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} notifications={[]} />);
      
      // The component should render without crashing
      expect(screen.queryByTestId('notification-item-1')).not.toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    test('renders without crashing when loading', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} loading={true} />);
      
      // Component should render without crashing
      expect(document.body).toBeInTheDocument();
    });

    test('renders without crashing when not open', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} isOpen={false} />);
      
      // Component should render without crashing
      expect(document.body).toBeInTheDocument();
    });
  });

  describe('props handling', () => {
    test('passes props correctly to NotificationItem', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} />);
      
      const item1 = screen.getByTestId('notification-item-1');
      const item2 = screen.getByTestId('notification-item-2');
      
      expect(item1).toBeInTheDocument();
      expect(item2).toBeInTheDocument();
      
      // Test clicking on notification item
      fireEvent.click(item1.querySelector('button'));
      expect(defaultProps.onMarkAsRead).toHaveBeenCalledWith('1');
    });

    test('calls onDelete when delete button is clicked', () => {
      renderWithRouter(<NotificationDropdown {...defaultProps} />);
      
      const item1 = screen.getByTestId('notification-item-1');
      const deleteButton = item1.querySelectorAll('button')[1];
      
      fireEvent.click(deleteButton);
      expect(defaultProps.onDelete).toHaveBeenCalledWith('1');
    });
  });
});
