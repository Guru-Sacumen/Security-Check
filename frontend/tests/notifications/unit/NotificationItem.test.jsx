/**
 * Unit tests for NotificationItem component.
 * 
 * Tests individual notification item rendering and interactions.
 */

import React from 'react';
import { vi, beforeEach, describe, test, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import NotificationItem from '../../../src/components/Notifications/NotificationItem';

describe('NotificationItem', () => {
  const mockNotification = {
    id: '1',
    title: 'Test Notification',
    message: 'Test message content',
    is_read: false,
    time_ago: '5 minutes ago',
    module: 'SUPPORT',
    severity: 'INFO'
  };

  const defaultProps = {
    notification: mockNotification,
    onClick: vi.fn(),
    onMarkAsRead: vi.fn(),
    onDelete: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    test('renders notification content', () => {
      render(<NotificationItem {...defaultProps} />);
      
      expect(screen.getByText('Test Notification')).toBeInTheDocument();
      expect(screen.getByText('Test message content')).toBeInTheDocument();
    });

    test('displays time ago', () => {
      render(<NotificationItem {...defaultProps} />);
      
      expect(screen.getByText('5 minutes ago')).toBeInTheDocument();
    });

    test('shows unread indicator for unread notifications', () => {
      render(<NotificationItem {...defaultProps} />);
      
      // Should have an orange dot for unread
      const container = screen.getByText('Test Notification').closest('div').parentElement.parentElement;
      const unreadDot = container.querySelector('.bg-brand-orange');
      expect(unreadDot).toBeInTheDocument();
    });

    test('shows read state for read notifications', () => {
      const readNotification = { ...mockNotification, is_read: true };
      render(<NotificationItem {...defaultProps} notification={readNotification} />);
      
      // Should not have the orange dot for read notifications
      const container = screen.getByText('Test Notification').closest('div').parentElement.parentElement;
      const unreadDot = container.querySelector('.bg-brand-orange');
      expect(unreadDot).not.toBeInTheDocument();
    });

    test('renders with different severity levels', () => {
      const criticalNotification = { ...mockNotification, severity: 'CRITICAL' };
      render(<NotificationItem {...defaultProps} notification={criticalNotification} />);
      
      expect(screen.getByText('Test Notification')).toBeInTheDocument();
    });

    test('renders with warning severity', () => {
      const warningNotification = { ...mockNotification, severity: 'WARNING' };
      render(<NotificationItem {...defaultProps} notification={warningNotification} />);
      
      expect(screen.getByText('Test Notification')).toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    test('notification is clickable', () => {
      render(<NotificationItem {...defaultProps} />);
      
      const notificationElement = screen.getByText('Test Notification').closest('div').parentElement.parentElement;
      
      expect(() => {
        fireEvent.click(notificationElement);
      }).not.toThrow();
    });

    test('handles mouse events', () => {
      render(<NotificationItem {...defaultProps} />);
      
      const notificationElement = screen.getByText('Test Notification').closest('div').parentElement.parentElement;
      
      expect(() => {
        fireEvent.mouseEnter(notificationElement);
        fireEvent.mouseLeave(notificationElement);
      }).not.toThrow();
    });
  });

  describe('props handling', () => {
    test('renders with minimal props', () => {
      const minimalProps = {
        notification: mockNotification,
        onClick: vi.fn(),
        onMarkAsRead: vi.fn(),
        onDelete: vi.fn()
      };
      
      expect(() => {
        render(<NotificationItem {...minimalProps} />);
      }).not.toThrow();
    });

    test('handles missing optional properties', () => {
      const notificationWithMissingProps = {
        id: '1',
        title: 'Test',
        message: 'Test message'
      };
      
      expect(() => {
        render(<NotificationItem 
          notification={notificationWithMissingProps}
          onClick={vi.fn()}
          onMarkAsRead={vi.fn()}
          onDelete={vi.fn()}
        />);
      }).not.toThrow();
    });

    test('renders without crashing with empty notification', () => {
      const emptyNotification = {
        id: '1',
        title: '',
        message: ''
      };
      
      expect(() => {
        render(<NotificationItem 
          notification={emptyNotification}
          onClick={vi.fn()}
          onMarkAsRead={vi.fn()}
          onDelete={vi.fn()}
        />);
      }).not.toThrow();
    });
  });
});
