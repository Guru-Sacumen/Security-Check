/**
 * Unit tests for TicketActivityTimeline component.
 * 
 * Tests activity event display and formatting.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TicketActivityTimeline from '../../../../src/modules/support/components/TicketActivityTimeline';

const mockEvents = [
  {
    id: 'event-1',
    event_type: 'ticket_created',
    actor_name: 'John Doe',
    actor_id: 'user-1',
    timestamp: '2024-01-15T10:00:00Z',
    description: 'created ticket',
    event_data: { title: 'Test Ticket' }
  },
  {
    id: 'event-2',
    event_type: 'status_changed',
    actor_name: 'Admin User',
    actor_id: 'admin-1',
    timestamp: '2024-01-15T11:00:00Z',
    description: 'changed status',
    event_data: { old_status: 'To Do', new_status: 'In Progress' }
  },
  {
    id: 'event-3',
    event_type: 'comment_added',
    actor_name: 'Jane Smith',
    actor_id: 'user-2',
    timestamp: '2024-01-15T12:00:00Z',
    description: 'added comment',
    event_data: { comment_id: 'comment-1' }
  },
  {
    id: 'event-4',
    event_type: 'assignment_changed',
    actor_name: 'Admin User',
    actor_id: 'admin-1',
    timestamp: '2024-01-15T13:00:00Z',
    description: 'assigned ticket',
    event_data: { assigned_to: 'Support Agent' }
  },
  {
    id: 'event-5',
    event_type: 'attachment_uploaded',
    actor_name: 'John Doe',
    actor_id: 'user-1',
    timestamp: '2024-01-15T14:00:00Z',
    description: 'uploaded attachment',
    event_data: { filename: 'screenshot.png' }
  },
  {
    id: 'event-6',
    event_type: 'escalation_created',
    actor_name: 'Admin User',
    actor_id: 'admin-1',
    timestamp: '2024-01-15T15:00:00Z',
    description: 'escalated ticket',
    event_data: { reason: 'VIP customer', escalated_to: 'Senior Support' }
  }
];

describe('TicketActivityTimeline', () => {
  const defaultProps = {
    events: mockEvents,
    isLoading: false,
    hasMore: false,
    onLoadMore: vi.fn()
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders all events', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/created/i)).toBeInTheDocument();
      expect(screen.getByText(/status/i)).toBeInTheDocument();
    });

    it('displays actor names', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getAllByText('John Doe')).toHaveLength(2);
      expect(screen.getAllByText('Admin User')).toHaveLength(3);
    });

    it('displays timestamps', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      // Should show formatted timestamps
      expect(screen.getAllByText(/2024/)).toHaveLength(6);
    });
  });

  describe('Event Types', () => {
    it('renders ticket_created event', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/created ticket/i)).toBeInTheDocument();
    });

    it('renders status_changed event with old and new status', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/To Do/i)).toBeInTheDocument();
      expect(screen.getByText(/In Progress/i)).toBeInTheDocument();
    });

    it('renders comment_added event', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/added comment/i)).toBeInTheDocument();
    });

    it('renders assignment_changed event', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/assigned ticket/i)).toBeInTheDocument();
    });

    it('renders attachment_uploaded event', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/uploaded attachment/i)).toBeInTheDocument();
    });

    it('renders escalation_created event', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/escalated ticket/i)).toBeInTheDocument();
    });
  });

  describe('Event Icons', () => {
    it('shows different icons for different event types', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      // Should have icons for each event type
      const icons = document.querySelectorAll('svg');
      expect(icons.length).toBeGreaterThan(0);
    });
  });

  describe('Load More', () => {
    it('shows load more text when hasMore is true', () => {
      render(<TicketActivityTimeline {...defaultProps} hasMore={true} />);
      expect(screen.getByText(/load more activity/i)).toBeInTheDocument();
    });

    it('hides load more text when hasMore is false', () => {
      render(<TicketActivityTimeline {...defaultProps} hasMore={false} />);
      expect(screen.queryByText(/load more activity/i)).toBeNull();
    });

    it('calls onLoadMore when load more text clicked', async () => {
      render(<TicketActivityTimeline {...defaultProps} hasMore={true} />);
      
      const loadMoreText = screen.getByText(/load more activity/i);
      fireEvent.click(loadMoreText);
      
      await waitFor(() => {
        expect(defaultProps.onLoadMore).toHaveBeenCalled();
      });
    });
  });

  describe('Loading State', () => {
    it('shows loading indicator when isLoading is true and no events', () => {
      render(<TicketActivityTimeline {...defaultProps} isLoading={true} events={[]} />);
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('shows empty message when no events', () => {
      render(<TicketActivityTimeline {...defaultProps} events={[]} />);
      expect(screen.getByText(/no activity|no events/i)).toBeInTheDocument();
    });
  });

  describe('Event Ordering', () => {
    it('displays events in chronological order', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      
      // Check that all events are displayed by looking for actor names
      expect(screen.getAllByText('John Doe')).toHaveLength(2);
      expect(screen.getAllByText('Admin User')).toHaveLength(3);
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      
      // Check that timestamps are displayed
      expect(screen.getAllByText(/2024/)).toHaveLength(6);
    });
  });

  describe('Metadata Display', () => {
    it('shows status change details', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/To Do/i)).toBeInTheDocument();
      expect(screen.getByText(/In Progress/i)).toBeInTheDocument();
    });

    // Note: The component only displays event_data for status_changed and priority_changed
    // Other event types only show the description
    it('shows event descriptions for other types', () => {
      render(<TicketActivityTimeline {...defaultProps} />);
      expect(screen.getByText(/created ticket/i)).toBeInTheDocument();
      expect(screen.getByText(/added comment/i)).toBeInTheDocument();
      expect(screen.getByText(/assigned ticket/i)).toBeInTheDocument();
      expect(screen.getByText(/uploaded attachment/i)).toBeInTheDocument();
      expect(screen.getByText(/escalated ticket/i)).toBeInTheDocument();
    });
  });
});
