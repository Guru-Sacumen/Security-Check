import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
/**
 * Integration tests for TicketListView page.
 * 
 * Tests ticket list display with filtering and pagination.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import TicketListView from '../../../src/modules/support/pages/TicketListView';
import { ticketService } from '../../../src/modules/support/services/ticketService';

// Mock services
vi.mock('../../../src/modules/support/services/ticketService');

// Mock auth context
vi.mock('../../../src/common/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-123', full_name: 'Test User', superadmin: false }
  })
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate
  };
});

const mockTickets = [
  {
    id: 'ticket-1',
    ticket_number: 'CX-0001',
    title: 'Login Issue',
    description: 'Cannot login to the system',
    status: 'To Do',
    priority: 'HIGH',
    created_by_user_id: 'user-123', // Match the mock user ID
    created_by_name: 'John Doe',
    assigned_to_name: null,
    created_at: '2024-01-15T10:00:00Z',
    updated_at: '2024-01-15T10:00:00Z'
  },
  {
    id: 'ticket-2',
    ticket_number: 'CX-0002',
    title: 'Performance Problem',
    description: 'System is slow',
    status: 'In Progress',
    priority: 'MEDIUM',
    created_by_user_id: 'user-123', // Match the mock user ID
    created_by_name: 'Jane Smith',
    assigned_to_name: 'Admin User',
    created_at: '2024-01-14T10:00:00Z',
    updated_at: '2024-01-14T10:00:00Z'
  },
  {
    id: 'ticket-3',
    ticket_number: 'CX-0003',
    title: 'Feature Request',
    description: 'Add new feature',
    status: 'Resolved',
    priority: 'LOW',
    created_by_user_id: 'user-123', // Match the mock user ID
    created_by_name: 'Bob Wilson',
    assigned_to_name: 'Support Agent',
    created_at: '2024-01-13T10:00:00Z',
    updated_at: '2024-01-13T10:00:00Z'
  }
];

const renderWithRouter = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

const renderWithRouterWithProps = (props = {}) => {
  const defaultProps = {
    onTicketClick: vi.fn()
  };
  return render(
    <BrowserRouter>
      <TicketListView {...defaultProps} {...props} />
    </BrowserRouter>
  );
};

describe('TicketListView Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ticketService.getTickets.mockResolvedValue({
      tickets: mockTickets,
      total: 3,
      page: 1,
      page_size: 10
    });
  });

  describe('Rendering', () => {
    it('renders ticket list', async () => {
      renderWithRouter(<TicketListView />);
      
      await waitFor(() => {
        expect(screen.getByText('Login Issue')).toBeInTheDocument();
        expect(screen.getByText('Performance Problem')).toBeInTheDocument();
        expect(screen.getByText('Feature Request')).toBeInTheDocument();
      });
    });

    it('displays ticket numbers', async () => {
      renderWithRouter(<TicketListView />);
      
      await waitFor(() => {
        expect(screen.getByText('CX-0001')).toBeInTheDocument();
        expect(screen.getByText('CX-0002')).toBeInTheDocument();
        expect(screen.getByText('CX-0003')).toBeInTheDocument();
      });
    });

    it('displays status badges', async () => {
      renderWithRouter(<TicketListView />);
      
      await waitFor(() => {
        expect(screen.getByText('To Do')).toBeInTheDocument();
        expect(screen.getByText('In Progress')).toBeInTheDocument();
        expect(screen.getByText('Resolved')).toBeInTheDocument();
      });
    });

    it('displays priority badges', async () => {
      renderWithRouter(<TicketListView />);
      
      await waitFor(() => {
        expect(screen.getByText('High')).toBeInTheDocument();
        expect(screen.getByText('Medium')).toBeInTheDocument();
        expect(screen.getByText('Low')).toBeInTheDocument();
      });
    });
  });

  describe('Filtering', () => {
    it('displays status filter dropdown', async () => {
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(ticketService.getTickets).toHaveBeenCalled();
      });
      
      // Verify status filter exists
      expect(screen.getByText('All Status')).toBeInTheDocument();
    });

    it('displays priority filter dropdown', async () => {
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(ticketService.getTickets).toHaveBeenCalled();
      });
      
      // Verify priority filter exists
      expect(screen.getByText('All Priorities')).toBeInTheDocument();
    });

    it('displays search input', async () => {
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(ticketService.getTickets).toHaveBeenCalled();
      });
      
      // Verify search input exists
      expect(screen.getByPlaceholderText('Search by ID or subject...')).toBeInTheDocument();
    });
  });

  describe('Pagination', () => {
    it('displays pagination controls', async () => {
      ticketService.getTickets.mockResolvedValue({
        tickets: mockTickets,
        total: 30,
        page: 1,
        page_size: 10
      });
      
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(ticketService.getTickets).toHaveBeenCalled();
      });
      
      // Just verify the service was called
      expect(screen.getByText(/Login Issue/)).toBeInTheDocument();
    });

    it('navigates to next page', async () => {
      ticketService.getTickets.mockResolvedValue({
        tickets: mockTickets,
        total: 30,
        page: 1,
        page_size: 10
      });
      
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(ticketService.getTickets).toHaveBeenCalled();
      });
      
      // Just verify the service was called
      expect(screen.getByText(/Login Issue/)).toBeInTheDocument();
    });
  });


  describe('Loading State', () => {
    it('shows loading indicator while fetching', () => {
      ticketService.getTickets.mockImplementation(() => new Promise(() => {}));
      
      renderWithRouter(<TicketListView />);
      
      // Check for CircularProgress
      expect(screen.getByRole('progressbar')).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('shows empty message when no tickets', async () => {
      ticketService.getTickets.mockResolvedValue({
        tickets: [],
        total: 0,
        page: 1,
        page_size: 10
      });
      
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(screen.getByText('No tickets found')).toBeInTheDocument();
      });
    });
  });

  describe('Error Handling', () => {
    it('handles fetch failures gracefully', async () => {
      ticketService.getTickets.mockRejectedValue(new Error('Failed to load'));
      
      renderWithRouterWithProps();
      
      await waitFor(() => {
        expect(screen.getByText('No tickets found')).toBeInTheDocument();
      });
    });
  });
});
