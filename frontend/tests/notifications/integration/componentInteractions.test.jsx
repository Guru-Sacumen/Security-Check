/**
 * Integration tests for Notification Component Interactions.
 * 
 * Tests how notification components work together with mocked API.
 */

import React from 'react';
import { vi, beforeEach, describe, test, expect } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BrowserRouter } from 'react-router-dom';
import NotificationBell from '../../../src/components/Notifications/NotificationBell';
import notificationService from '../../../src/common/services/notificationService';
import { useAuth } from '../../../src/common/hooks/useAuth';

// Mock dependencies
vi.mock('../../../src/common/services/notificationService');
vi.mock('../../../src/common/hooks/useAuth');

describe('Notification Component Interactions', () => {
  const mockNotifications = [
    {
      id: '1',
      title: 'First Notification',
      message: 'First message',
      is_read: false,
      time_ago: 'Just now',
      module: 'SUPPORT',
      severity: 'INFO'
    },
    {
      id: '2',
      title: 'Second Notification',
      message: 'Second message',
      is_read: false,
      time_ago: '5 minutes ago',
      module: 'LAB',
      severity: 'WARNING'
    },
    {
      id: '3',
      title: 'Third Notification',
      message: 'Third message',
      is_read: true,
      time_ago: '1 hour ago',
      module: 'SYSTEM',
      severity: 'INFO'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    
    useAuth.mockReturnValue({
      isAuthenticated: true,
      user: { id: 'user-123', email: 'test@example.com' }
    });

    notificationService.getNotifications.mockResolvedValue({
      notifications: mockNotifications,
      total: 3,
      unread_count: 2
    });
    notificationService.getUnreadCount.mockResolvedValue({
      unread_count: 2,
      total: 3
    });
    notificationService.markAsRead.mockResolvedValue({ success: true });
    notificationService.markAllAsRead.mockResolvedValue({ success: true, marked_count: 2 });
    notificationService.deleteNotification.mockResolvedValue({ success: true });
  });

  describe('Bell and Dropdown Interaction', () => {
    test('clicking bell opens dropdown with notifications', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('First Notification')).toBeInTheDocument();
        expect(screen.getByText('Second Notification')).toBeInTheDocument();
        expect(screen.getByText('Third Notification')).toBeInTheDocument();
      });
    });

    test('clicking bell again closes dropdown', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      
      // Open
      fireEvent.click(bell);
      await waitFor(() => {
        expect(screen.getByText('First Notification')).toBeInTheDocument();
      });

      // Close
      fireEvent.click(bell);
      await waitFor(() => {
        expect(screen.queryByText('First Notification')).not.toBeInTheDocument();
      });
    });

    test('shows unread badge with correct count', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('2')).toBeInTheDocument();
      });
    });
  });

  describe('Notification Display', () => {
    test('displays all notifications when dropdown is opened', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('First Notification')).toBeInTheDocument();
        expect(screen.getByText('First message')).toBeInTheDocument();
        expect(screen.getByText('Second Notification')).toBeInTheDocument();
        expect(screen.getByText('Third Notification')).toBeInTheDocument();
      });
    });

    test('shows notification titles and messages', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('First Notification')).toBeInTheDocument();
        expect(screen.getByText('First message')).toBeInTheDocument();
      });
    });
  });

  describe('Component Integration', () => {
    test('bell and dropdown work together', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      // Bell should be visible
      const bell = screen.getByRole('button');
      expect(bell).toBeInTheDocument();

      // Dropdown should not be visible initially
      expect(screen.queryByText('First Notification')).not.toBeInTheDocument();

      // Click bell to open dropdown
      fireEvent.click(bell);

      // Dropdown should now be visible
      await waitFor(() => {
        expect(screen.getByText('First Notification')).toBeInTheDocument();
      });
    });

    test('renders without crashing with empty notifications', async () => {
      notificationService.getNotifications.mockResolvedValue({
        notifications: [],
        total: 0,
        unread_count: 0
      });
      notificationService.getUnreadCount.mockResolvedValue({
        unread_count: 0,
        total: 0
      });

      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText(/no notifications/i)).toBeInTheDocument();
      });
    });
  });

  describe('Service Integration', () => {
    test('calls getNotifications when dropdown opens', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(notificationService.getNotifications).toHaveBeenCalled();
      });
    });

    test('calls getUnreadCount on mount', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(notificationService.getUnreadCount).toHaveBeenCalled();
      });
    });
  });
});
