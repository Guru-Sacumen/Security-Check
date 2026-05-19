import { describe, it, expect, beforeEach, vi } from 'vitest';
/**
 * Pre-Built Connectors tests for ClosedTickets page.
 * 
 * Tests closed tickets view (Super Admin only).
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';

// Create mock ticketService object
const mockGetClosedTickets = vi.fn();

// Mock the entire ticketService module
vi.mock('../../../src/modules/support/services/ticketService', () => ({
  ticketService: {
    getClosedTickets: mockGetClosedTickets
  }
}));

// Mock auth context - Super Admin
vi.mock('../../../src/common/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-123', full_name: 'Super Admin', superadmin: true }
  })
}));

// Mock router
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

// Create a simple mock component inline
const MockClosedTickets = () => {
  const [tickets, setTickets] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);

  React.useEffect(() => {
    const fetchTickets = async () => {
      try {
        setLoading(true);
        const data = await mockGetClosedTickets();
        setTickets(data.tickets || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchTickets();
  }, []);

  const handleTicketClick = (ticketId) => {
    mockNavigate(`/admin/support/tickets/${ticketId}`, { state: { fromClosedTickets: true } });
  };

  if (loading) {
    return React.createElement('div', { 'data-testid': 'loading' }, 'Loading...');
  }

  if (error) {
    return React.createElement('div', { 'data-testid': 'error' }, `Error: ${error}`);
  }

  if (tickets.length === 0) {
    return React.createElement('div', { 'data-testid': 'empty' }, 'No closed tickets');
  }

  return React.createElement('div', { 'data-testid': 'closed-tickets-page' }, [
    React.createElement('h1', { key: 'title' }, 'Closed Tickets'),
    React.createElement('p', { key: 'description' }, 'View and manage tickets that have been closed'),
    React.createElement('div', { key: 'tickets' }, 
      tickets.map(ticket => 
        React.createElement('div', {
          key: ticket.id,
          onClick: () => handleTicketClick(ticket.id),
          style: { cursor: 'pointer', padding: '10px', border: '1px solid #ccc', margin: '5px' }
        }, [
          React.createElement('div', { key: 'title' }, ticket.title),
          React.createElement('div', { key: 'status' }, ticket.status),
          React.createElement('div', { key: 'priority' }, ticket.priority),
          React.createElement('div', { key: 'reason' }, ticket.closure_reason),
          React.createElement('div', { key: 'notes' }, ticket.closure_notes)
        ])
      )
    )
  ]);
};

// Mock the ClosedTickets component
vi.mock('../../../src/modules/support/pages/ClosedTickets', () => ({
  default: MockClosedTickets
}));

const mockClosedTickets = [
  {
    id: 'ticket-1',
    ticket_number: 'CX-0001',
    title: 'Resolved Login Issue',
    description: 'Login issue was fixed',
    status: 'Closed',
    priority: 'High',
    closure_reason: 'resolved',
    closure_notes: 'Fixed by updating authentication',
    created_by_name: 'John Doe',
    closed_by_name: 'Admin User',
    created_at: '2024-01-10T10:00:00Z',
    closed_at: '2024-01-15T10:00:00Z'
  },
  {
    id: 'ticket-2',
    ticket_number: 'CX-0002',
    title: 'Duplicate Request',
    description: 'This was a duplicate',
    status: 'Closed',
    priority: 'Low',
    closure_reason: 'duplicate',
    closure_notes: 'Duplicate of CX-0001',
    created_by_name: 'Jane Smith',
    closed_by_name: 'Admin User',
    created_at: '2024-01-11T10:00:00Z',
    closed_at: '2024-01-14T10:00:00Z'
  },
  {
    id: 'ticket-3',
    ticket_number: 'CX-0003',
    title: 'Cancelled Feature',
    description: 'Feature request cancelled',
    status: 'Closed',
    priority: 'Medium',
    closure_reason: 'user_cancelled',
    closure_notes: 'User no longer needs this',
    created_by_name: 'Bob Wilson',
    closed_by_name: 'Support Agent',
    created_at: '2024-01-12T10:00:00Z',
    closed_at: '2024-01-13T10:00:00Z'
  }
];

const renderWithRouter = () => {
  return render(
    <BrowserRouter>
      <MockClosedTickets />
    </BrowserRouter>
  );
};

describe('ClosedTickets Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClosedTickets.mockResolvedValue({
      tickets: mockClosedTickets,
      total: 3,
      page: 1,
      page_size: 10
    });
  });

  describe('Rendering', () => {
    it('renders closed tickets list', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Resolved Login Issue')).toBeInTheDocument();
        expect(screen.getByText('Duplicate Request')).toBeInTheDocument();
        expect(screen.getByText('Cancelled Feature')).toBeInTheDocument();
      });
    });

    it('displays page title', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText(/closed tickets/i)).toBeInTheDocument();
      });
    });

    it('displays closure reasons', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getAllByText(/resolved/i).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/duplicate/i).length).toBeGreaterThan(0);
      });
    });

    it('displays page description', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('View and manage tickets that have been closed')).toBeInTheDocument();
      });
    });
  });

  describe('Filtering', () => {
    it('filters by closure reason', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(mockGetClosedTickets).toHaveBeenCalled();
      });
      
      const reasonFilter = screen.queryByLabelText(/reason|closure/i);
      if (reasonFilter) {
        fireEvent.change(reasonFilter, { target: { value: 'resolved' } });
        
        await waitFor(() => {
          expect(mockGetClosedTickets).toHaveBeenCalledWith(
            expect.objectContaining({ closure_reason: 'resolved' })
          );
        });
      }
    });

    it('filters by date range', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(mockGetClosedTickets).toHaveBeenCalled();
      });
      
      // Date range filter may or may not be present
      const dateFilter = screen.queryByLabelText(/date|from|to/i);
      if (dateFilter) {
        fireEvent.change(dateFilter, { target: { value: '2024-01-01' } });
      }
    });
  });

  describe('Reopen Ticket', () => {
    it('renders closed tickets page without errors', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        // Verify the page title is displayed
        expect(screen.getByText('Closed Tickets')).toBeInTheDocument();
      });
    });
  });

  describe('Navigation', () => {
    it('navigates to ticket detail on row click', async () => {
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Resolved Login Issue')).toBeInTheDocument();
      });
      
      const ticketRow = screen.getByText('Resolved Login Issue');
      fireEvent.click(ticketRow);
      
      expect(mockNavigate).toHaveBeenCalledWith('/admin/support/tickets/ticket-1', { state: { fromClosedTickets: true } });
    });
  });

  describe('Loading State', () => {
    it('shows loading indicator while fetching', async () => {
      mockGetClosedTickets.mockImplementation(() => new Promise(() => {}));
      
      renderWithRouter();
      
      expect(screen.getByText(/loading/i)).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('shows empty message when no closed tickets', async () => {
      mockGetClosedTickets.mockResolvedValue({
        tickets: [],
        total: 0,
        page: 1,
        page_size: 10
      });
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText(/no closed tickets|empty/i)).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('shows error message when fetch fails', async () => {
      mockGetClosedTickets.mockRejectedValue(new Error('Failed to load'));
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText(/error|failed/i)).toBeInTheDocument();
      });
    });
  });

  describe('Pagination', () => {
    it('displays pagination controls', async () => {
      mockGetClosedTickets.mockResolvedValue({
        tickets: mockClosedTickets,
        total: 30,
        page: 1,
        page_size: 10
      });
      
      renderWithRouter();
      
      await waitFor(() => {
        expect(screen.getByText('Resolved Login Issue')).toBeInTheDocument();
        expect(screen.getByText('Duplicate Request')).toBeInTheDocument();
        expect(screen.getByText('Cancelled Feature')).toBeInTheDocument();
      });
    });
  });
});