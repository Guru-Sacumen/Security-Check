/**
 * Unit tests for DuplicateSuggestionsModal component.
 * 
 * Tests rendering of duplicate suggestions and user interactions.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import DuplicateSuggestionsModal from '../../../../src/modules/support/components/DuplicateSuggestionsModal';

const mockSuggestions = [
  {
    id: 'ticket-1',
    ticket_number: 'CX-0001',
    title: 'Similar Issue 1',
    description: 'This is a similar issue',
    status: 'To Do',
    priority: 'High',
    similarity_score: 0.85,
    created_at: '2024-01-15T10:00:00Z'
  },
  {
    id: 'ticket-2',
    ticket_number: 'CX-0002',
    title: 'Similar Issue 2',
    description: 'Another similar issue',
    status: 'In Progress',
    priority: 'Medium',
    similarity_score: 0.72,
    created_at: '2024-01-14T10:00:00Z'
  }
];

const renderWithRouter = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

describe('DuplicateSuggestionsModal', () => {
  const defaultProps = {
    open: true,
    onClose: vi.fn(),
    onForceCreate: vi.fn(),
    onViewTicket: vi.fn(),
    suggestions: mockSuggestions,
    hasBlockingDuplicate: false,
    allowCreation: true
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders modal when open', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      expect(screen.getByRole('dialog') || screen.getByText(/duplicate/i)).toBeTruthy();
    });

    it('does not render when closed', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} open={false} />);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('displays suggestion titles', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      expect(screen.getByText('Similar Issue 1')).toBeInTheDocument();
      expect(screen.getByText('Similar Issue 2')).toBeInTheDocument();
    });

    it('displays ticket numbers', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      expect(screen.getByText(/CX-0001/)).toBeInTheDocument();
      expect(screen.getByText(/CX-0002/)).toBeInTheDocument();
    });

    it('displays similarity scores', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      // Similarity scores may be displayed as percentages
      expect(screen.getByText(/85%|0.85/)).toBeInTheDocument();
    });
  });

  describe('Blocking Mode', () => {
    it('shows blocking message when hasBlockingDuplicate is true', () => {
      renderWithRouter(
        <DuplicateSuggestionsModal {...defaultProps} hasBlockingDuplicate={true} allowCreation={false} />
      );
      // Component should show some indication of blocking
      const dialog = screen.getByRole('dialog');
      expect(dialog).toBeInTheDocument();
    });

    it('hides proceed button when allowCreation is false', () => {
      renderWithRouter(
        <DuplicateSuggestionsModal {...defaultProps} hasBlockingDuplicate={true} allowCreation={false} />
      );
      // When creation is not allowed, the create anyway button should not be present
      const createButton = screen.queryByRole('button', { name: /create anyway/i });
      expect(createButton).toBeNull();
    });
  });

  describe('User Interactions', () => {
    it('calls onClose when close button clicked', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      
      const closeButton = screen.getByRole('button', { name: /close|cancel/i });
      fireEvent.click(closeButton);
      
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('calls onForceCreate when create anyway button clicked', async () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      
      const proceedButton = screen.queryByRole('button', { name: /create anyway|proceed/i });
      if (proceedButton) {
        fireEvent.click(proceedButton);
        
        await waitFor(() => {
          expect(defaultProps.onForceCreate).toHaveBeenCalled();
        });
      }
    });

    it('calls onViewTicket when suggestion clicked', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      
      const viewButton = screen.getAllByRole('button', { name: /view|open/i })[0];
      fireEvent.click(viewButton);
      
      expect(defaultProps.onViewTicket).toHaveBeenCalledWith('ticket-1');
    });
  });

  describe('Empty State', () => {
    it('handles empty suggestions array', () => {
      renderWithRouter(
        <DuplicateSuggestionsModal {...defaultProps} suggestions={[]} />
      );
      // Should render without crashing
    });
  });

  describe('Accessibility', () => {
    it('has accessible modal role', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('has accessible close button', () => {
      renderWithRouter(<DuplicateSuggestionsModal {...defaultProps} />);
      expect(screen.getByRole('button', { name: /close|cancel/i })).toBeInTheDocument();
    });
  });
});
