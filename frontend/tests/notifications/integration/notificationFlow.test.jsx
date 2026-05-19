/**
 * Integration tests for notification flow.
 * 
 * Tests complete notification workflows with mocked API.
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

describe('Notification Integration Flow', () => {
  const mockNotifications = [
    {
      id: '1',
      title: 'Test Notification',
      message: 'Test message',
      is_read: false,
      time_ago: 'Just now',
      module: 'SUPPORT'
    }
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Mock auth
    useAuth.mockReturnValue({
      isAuthenticated: true,
      user: { id: 'user-123', email: 'test@example.com' }
    });

    // Mock API responses
    notificationService.getNotifications.mockResolvedValue({
      notifications: mockNotifications,
      total: 1,
      unread_count: 1
    });
    notificationService.getUnreadCount.mockResolvedValue({
      unread_count: 1,
      total: 1
    });
    notificationService.markAsRead.mockResolvedValue({ success: true });
    notificationService.markAllAsRead.mockResolvedValue({ success: true, marked_count: 1 });
    notificationService.deleteNotification.mockResolvedValue({ success: true });
  });

  describe('Complete Notification Workflow', () => {
    test('displays notifications when bell is clicked', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('Test Notification')).toBeInTheDocument();
      });
    });

    test('shows unread count badge', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('1')).toBeInTheDocument();
      });
    });

    test('opens and closes dropdown', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      
      // Open
      fireEvent.click(bell);
      await waitFor(() => {
        expect(screen.getByText('Test Notification')).toBeInTheDocument();
      });

      // Close
      fireEvent.click(bell);
      await waitFor(() => {
        expect(screen.queryByText('Test Notification')).not.toBeInTheDocument();
      });
    });
  });

  describe('Notification Interactions', () => {
    test('displays notification details', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('Test Notification')).toBeInTheDocument();
        expect(screen.getByText('Test message')).toBeInTheDocument();
      });
    });

    test('shows notification timestamp', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      const bell = screen.getByRole('button');
      fireEvent.click(bell);

      await waitFor(() => {
        expect(screen.getByText('Just now')).toBeInTheDocument();
      });
    });
  });

  describe('Service Integration', () => {
    test('calls notification services on mount', async () => {
      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(notificationService.getUnreadCount).toHaveBeenCalled();
      });
    });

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
  });

  describe('Multiple Notifications', () => {
    test('displays multiple notifications', async () => {
      const multipleNotifications = [
        {
          id: '1',
          title: 'First Notification',
          message: 'First message',
          is_read: false,
          time_ago: 'Just now',
          module: 'SUPPORT'
        },
        {
          id: '2',
          title: 'Second Notification',
          message: 'Second message',
          is_read: false,
          time_ago: '5 minutes ago',
          module: 'SYSTEM'
        }
      ];

      notificationService.getNotifications.mockResolvedValue({
        notifications: multipleNotifications,
        total: 2,
        unread_count: 2
      });
      notificationService.getUnreadCount.mockResolvedValue({
        unread_count: 2,
        total: 2
      });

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
      });
    });

    test('shows correct unread count for multiple notifications', async () => {
      notificationService.getUnreadCount.mockResolvedValue({
        unread_count: 5,
        total: 10
      });

      render(
        <BrowserRouter>
          <NotificationBell />
        </BrowserRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('5')).toBeInTheDocument();
      });
    });
  });
});
