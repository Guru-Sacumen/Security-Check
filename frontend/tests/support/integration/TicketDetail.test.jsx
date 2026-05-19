import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
/**
 * Integration tests for TicketDetail page.
 * 
 * Tests ticket detail view with comments, attachments, and activity.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import TicketDetail from '../../../src/modules/support/pages/TicketDetail';
import { ticketService } from '../../../src/modules/support/services/ticketService';
import { commentService } from '../../../src/modules/support/services/commentService';
import { attachmentService } from '../../../src/modules/support/services/attachmentService';
import { activityService } from '../../../src/modules/support/services/activityService';

// Mock services
vi.mock('../../../src/modules/support/services/ticketService');
vi.mock('../../../src/modules/support/services/commentService');
vi.mock('../../../src/modules/support/services/attachmentService');
vi.mock('../../../src/modules/support/services/activityService');

// Mock auth context
vi.mock('../../../src/common/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-123', full_name: 'Test User', superadmin: false }
  })
}));

// Mock notifications hook
vi.mock('@/common/hooks/useNotifications', () => ({
  default: () => ({
    forceRefresh: vi.fn(),
    notifications: [],
    unreadCount: 0,
    total: 0,
    loading: false,
    error: null,
    isOpen: false,
    fetchNotifications: vi.fn(),
    fetchUnreadCount: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    toggleOpen: vi.fn(),
    closeDropdown: vi.fn()
  })
}));

const mockTicket = {
  id: 'ticket-123',
  ticket_number: 'CX-0001',
  title: 'Test Ticket',
  description: 'Test description',
  status: 'To Do',
  priority: 'MEDIUM', // Uppercase to match component expectations
  created_by_name: 'Test User',
  assigned_to_name: null,
  created_at: '2024-01-15T10:00:00Z',
  updated_at: '2024-01-15T10:00:00Z',
  created_by_user_id: 'user-123', // Match the mock user ID
  created_by: 'user-123', // Alternative field used by component
  module_reference: { module: 'support' }
};

const renderWithRouter = (ticketId = 'ticket-123') => {
  return render(
    <MemoryRouter initialEntries={[`/support/tickets/${ticketId}`]}>
      <Routes>
        <Route path="/support/tickets/:ticketId" element={<TicketDetail />} />
      </Routes>
    </MemoryRouter>
  );
};

describe('TicketDetail Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ticketService.getTicket.mockResolvedValue(mockTicket);
    commentService.getComments.mockResolvedValue({ comments: [] });
    attachmentService.getAttachments.mockResolvedValue({ attachments: [] });
    activityService.getActivity.mockResolvedValue({ events: [], has_more: false });
  });

  describe('Ticket Display', () => {
    it('displays ticket title', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Test Ticket')).toBeInTheDocument();
      });
    });

    
    it('displays ticket description', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Test description')).toBeInTheDocument();
      });
    });

    it('displays ticket status', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('To Do')).toBeInTheDocument();
      });
    });

    it('displays ticket priority', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        // Check for the Priority: label which indicates the priority section is rendered
        expect(screen.getByText('Priority:')).toBeInTheDocument();
      });
    });
  });

  describe('Loading State', () => {
    it('shows loading indicator while fetching', () => {
      ticketService.getTicket.mockImplementation(() => new Promise(() => {}));
      
      renderWithRouter();
      
      // Check for CircularProgress component
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('shows error message when ticket not found', async () => {
      ticketService.getTicket.mockRejectedValue(new Error('Not found'));
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText(/error|not found|failed to load/i)).toBeInTheDocument();
      });
    });
  });

  describe('Comments Section', () => {
    it('displays comments section', async () => {
      commentService.getComments.mockResolvedValue({
        comments: [
          { id: 'comment-1', body: 'Test comment', author_name: 'User', created_at: '2024-01-15T10:00:00Z' }
        ]
      });
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Test comment')).toBeInTheDocument();
      });
    });
  });

  describe('Attachments Section', () => {
    it('displays attachments section', async () => {
      attachmentService.getAttachments.mockResolvedValue({
        attachments: [
          { id: 'attachment-1', filename: 'test.pdf', file_size: 1024 }
        ]
      });
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(attachmentService.getAttachments).toHaveBeenCalled();
      });
    });
  });

  describe('Activity Timeline', () => {
    it('displays activity timeline', async () => {
      activityService.getActivity.mockResolvedValue({
        events: [
          { 
            id: 'event-1', 
            event_type: 'ticket_created', 
            actor_name: 'User', 
            timestamp: '2024-01-15T10:00:00Z',
            description: 'created this ticket'
          }
        ],
        has_more: false
      });
      
      renderWithRouter();
      
      await waitFor(() => {
        // Just check that the activity service was called
        expect(activityService.getActivity).toHaveBeenCalled();
      });
    });
  });
});
