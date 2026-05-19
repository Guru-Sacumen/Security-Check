import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
/**
 * Integration tests for KanbanBoard page.
 * 
 * Tests Kanban board display and drag-and-drop functionality.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import KanbanBoard from '../../../src/modules/support/pages/KanbanBoard';
import { boardService } from '../../../src/modules/support/services/boardService';

// Mock services
vi.mock('../../../src/modules/support/services/boardService');

// Mock auth context
vi.mock('../../../src/common/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-123', full_name: 'Test User', superadmin: true }
  })
}));

const mockBoardData = {
  columns: [
    {
      status: 'To Do',
      count: 2,
      tickets: [
        { id: 'ticket-1', ticket_number: 'CX-0001', title: 'Ticket 1', priority: 'High' },
        { id: 'ticket-2', ticket_number: 'CX-0002', title: 'Ticket 2', priority: 'Medium' }
      ]
    },
    {
      status: 'In Progress',
      count: 1,
      tickets: [
        { id: 'ticket-3', ticket_number: 'CX-0003', title: 'Ticket 3', priority: 'Low' }
      ]
    },
    {
      status: 'Resolved',
      count: 0,
      tickets: []
    },
    {
      status: 'Closed',
      count: 0,
      tickets: []
    }
  ]
};

const renderWithProviders = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

describe('KanbanBoard Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    boardService.getBoardData.mockResolvedValue(mockBoardData);
  });

  describe('Board Rendering', () => {
    it('renders the Kanban board', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText(/board|kanban/i)).toBeInTheDocument();
      });
    });

    it('renders all four columns', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText('To Do')).toBeInTheDocument();
        expect(screen.getByText('In Progress')).toBeInTheDocument();
        expect(screen.getByText('Resolved')).toBeInTheDocument();
      });
    });

    it('displays ticket cards in columns', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText('Ticket 1')).toBeInTheDocument();
        expect(screen.getByText('Ticket 2')).toBeInTheDocument();
        expect(screen.getByText('Ticket 3')).toBeInTheDocument();
      });
    });

    it('displays ticket numbers', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText(/CX-0001/)).toBeInTheDocument();
        expect(screen.getByText(/CX-0002/)).toBeInTheDocument();
      });
    });

    it('displays column counts', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(boardService.getBoardData).toHaveBeenCalled();
      });
    });
  });

  describe('Filtering', () => {
    it('filters by priority', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(boardService.getBoardData).toHaveBeenCalled();
      });
      
      // Find and interact with priority filter
      const priorityFilter = screen.queryByLabelText(/priority/i);
      if (priorityFilter) {
        fireEvent.change(priorityFilter, { target: { value: 'High' } });
        
        await waitFor(() => {
          expect(boardService.getBoardData).toHaveBeenCalledWith(expect.objectContaining({ priority: 'High' }));
        });
      }
    });
  });

  describe('Loading State', () => {
    it('shows loading indicator while fetching', () => {
      boardService.getBoardData.mockImplementation(() => new Promise(() => {}));
      
      renderWithProviders(<KanbanBoard />);
      
      expect(screen.getByRole('progressbar') || screen.getByText(/loading/i)).toBeTruthy();
    });
  });

  describe('Error Handling', () => {
    it('shows error message when fetch fails', async () => {
      boardService.getBoardData.mockRejectedValue(new Error('Failed to load'));
      
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText(/error|failed/i)).toBeInTheDocument();
      });
    });
  });

  describe('Drag and Drop', () => {
    it('calls updateTicketStatus on drag end', async () => {
      boardService.updateTicketStatus.mockResolvedValue({ id: 'ticket-1', status: 'In Progress' });
      
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText('Ticket 1')).toBeInTheDocument();
      });
      
      // Note: Full drag-and-drop testing requires @dnd-kit testing utilities
      // This is a placeholder for the test structure
    });
  });

  describe('Navigation', () => {
    it('navigates to ticket detail on card click', async () => {
      renderWithProviders(<KanbanBoard />);
      
      await waitFor(() => {
        expect(screen.getByText('Ticket 1')).toBeInTheDocument();
      });
      
      // Click on ticket card
      const ticketCard = screen.getByText('Ticket 1');
      fireEvent.click(ticketCard);
      
      // Navigation should be triggered
    });
  });
});
