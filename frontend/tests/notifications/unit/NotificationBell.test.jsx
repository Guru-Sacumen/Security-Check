/**
 * Unit tests for NotificationBell component.
 * 
 * Tests component rendering and interactions with mocked dependencies.
 */

import React from 'react';
import { vi, beforeEach, describe, test, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import NotificationBell from '../../../src/components/Notifications/NotificationBell';

// Mock the dropdown component
vi.mock('../../../src/components/Notifications/NotificationDropdown', () => ({
  default: ({ notifications, onClose }) => (
    <div data-testid="notification-dropdown">
      <button onClick={onClose}>Close</button>
      {notifications.map(n => (
        <div key={n.id}>{n.title}</div>
      ))}
    </div>
  )
}));

// Mock the useNotifications hook to prevent API calls
vi.mock('../../../src/common/hooks/useNotifications', () => ({
  default: () => ({
    notifications: [],
    unreadCount: 0,
    total: 0,
    loading: false,
    isOpen: false,
    toggleOpen: vi.fn(),
    closeDropdown: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    deleteNotification: vi.fn(),
    searchNotifications: vi.fn(),
    fetchNotifications: vi.fn(),
    fetchUnreadCount: vi.fn(),
    forceRefresh: vi.fn(),
  })
}));

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    test('renders bell icon', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button', { name: /notifications/i });
      expect(button).toBeInTheDocument();
    });

    test('shows correct aria-label', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-label');
    });

    test('has data attribute for testing', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('data-notification-bell');
    });

    test('contains bell icon', () => {
      render(<NotificationBell />);
      
      const bellIcon = screen.getByRole('button').querySelector('svg');
      expect(bellIcon).toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    test('button is clickable', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button');
      
      expect(() => {
        fireEvent.click(button);
      }).not.toThrow();
    });
  });

  describe('accessibility', () => {
    test('has proper button role', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button');
      expect(button).toBeInTheDocument();
    });

    test('has accessible name', () => {
      render(<NotificationBell />);
      
      const button = screen.getByRole('button', { name: /notifications/i });
      expect(button).toBeInTheDocument();
    });
  });
});
