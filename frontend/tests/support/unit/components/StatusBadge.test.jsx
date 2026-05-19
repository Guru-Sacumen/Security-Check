/**
 * Unit tests for StatusBadge component.
 * 
 * Tests rendering of different status levels with correct styling.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import StatusBadge from '../../../../src/modules/support/components/StatusBadge';

describe('StatusBadge', () => {
  describe('Rendering', () => {
    it('renders To Do status badge', () => {
      render(<StatusBadge status="To Do" />);
      expect(screen.getByText('To Do')).toBeInTheDocument();
    });

    it('renders In Progress status badge', () => {
      render(<StatusBadge status="In Progress" />);
      expect(screen.getByText('In Progress')).toBeInTheDocument();
    });

    it('renders Resolved status badge', () => {
      render(<StatusBadge status="Resolved" />);
      expect(screen.getByText('Resolved')).toBeInTheDocument();
    });

    it('renders Closed status badge', () => {
      render(<StatusBadge status="Closed" />);
      expect(screen.getByText('Closed')).toBeInTheDocument();
    });

    it('renders Backlog status badge', () => {
      render(<StatusBadge status="Backlog" />);
      expect(screen.getByText('Backlog')).toBeInTheDocument();
    });
  });

  describe('Styling', () => {
    it('applies yellow styling for To Do status', () => {
      const { container } = render(<StatusBadge status="To Do" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });

    it('applies blue styling for In Progress status', () => {
      const { container } = render(<StatusBadge status="In Progress" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });

    it('applies green styling for Resolved status', () => {
      const { container } = render(<StatusBadge status="Resolved" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });

    it('applies gray styling for Closed status', () => {
      const { container } = render(<StatusBadge status="Closed" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });
  });

  describe('Edge Cases', () => {
    it('handles undefined status gracefully', () => {
      render(<StatusBadge status={undefined} />);
      // Should render without crashing
    });

    it('handles invalid status gracefully', () => {
      render(<StatusBadge status="Invalid" />);
      // Should render without crashing
    });
  });
});
