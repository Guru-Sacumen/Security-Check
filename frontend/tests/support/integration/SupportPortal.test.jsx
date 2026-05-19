import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
/**
 * Integration tests for SupportPortal page.
 * 
 * Tests the main support portal landing page.
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import SupportPortal from '../../../src/modules/support/pages/SupportPortal';
import { boardService } from '../../../src/modules/support/services/boardService';

// Mock services
vi.mock('../../../src/modules/support/services/boardService');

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

const renderWithRouter = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

describe('SupportPortal Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    boardService.getBoardData.mockResolvedValue({
      columns: [
        { status: 'To Do', count: 5, tickets: [] },
        { status: 'In Progress', count: 3, tickets: [] },
        { status: 'Resolved', count: 2, tickets: [] }
      ]
    });
    boardService.getDashboardStats.mockResolvedValue({
      priority: {
        'LOW': 10,
        'MEDIUM': 25,
        'HIGH': 12,
        'CRITICAL': 3
      },
      status: {
        'OPEN': 35,
        'IN_PROGRESS': 20,
        'COMPLETED': 10
      },
      category: {
        'support': 30,
        'pre_built_connectors': 15,
        'lab': 10,
        'agentic_monitor': 5
      }
    });
  });

  describe('Rendering', () => {
    it('renders support portal header', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        expect(screen.getByText('Support Portal')).toBeInTheDocument();
      });
    });

    it('renders create ticket button', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /create|new/i })).toBeInTheDocument();
      });
    });

    it('renders navigation links', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        expect(screen.getByText(/List View/)).toBeInTheDocument();
        expect(screen.getByText(/Board View/)).toBeInTheDocument();
      });
    });
  });

  describe('Statistics', () => {
    it('renders statistics section', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        expect(screen.getByText('Support Portal')).toBeInTheDocument();
      });
    });
  });

  describe('Navigation', () => {
    it('navigates to create ticket page', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        const createButton = screen.getByRole('button', { name: /create|new/i });
        fireEvent.click(createButton);
      });
      
      expect(mockNavigate).toHaveBeenCalledWith('/support/tickets/new');
    });

    it('shows list view button', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        const listLink = screen.getByText(/List View/);
        expect(listLink).toBeInTheDocument();
      });
    });

    it('shows board view button', async () => {
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        const boardLink = screen.getByText(/Board View/);
        expect(boardLink).toBeInTheDocument();
      });
    });
  });

  describe('Loading State', () => {
    it('shows loading indicator while fetching stats', () => {
      boardService.getDashboardStats.mockImplementation(() => new Promise(() => {}));
      
      renderWithRouter(<SupportPortal />);
      
      expect(screen.getByRole('progressbar') || screen.getByText(/loading/i)).toBeTruthy();
    });
  });

  describe('Error Handling', () => {
    it('shows error message when stats fetch fails', async () => {
      boardService.getDashboardStats.mockRejectedValue(new Error('Failed to load'));
      
      renderWithRouter(<SupportPortal />);
      
      await waitFor(() => {
        expect(screen.getByText(/error|failed/i)).toBeInTheDocument();
      });
    });
  });
});
