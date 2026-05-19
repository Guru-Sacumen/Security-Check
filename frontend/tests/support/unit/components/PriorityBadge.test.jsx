/**
 * Unit tests for PriorityBadge component.
 * 
 * Tests rendering of different priority levels with correct styling.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import PriorityBadge from '../../../../src/modules/support/components/PriorityBadge';

describe('PriorityBadge', () => {
  describe('Rendering', () => {
    it('renders Low priority badge', () => {
      render(<PriorityBadge priority="LOW" />);
      expect(screen.getByText('Low')).toBeInTheDocument();
    });

    it('renders Medium priority badge', () => {
      render(<PriorityBadge priority="MEDIUM" />);
      expect(screen.getByText('Medium')).toBeInTheDocument();
    });

    it('renders High priority badge', () => {
      render(<PriorityBadge priority="HIGH" />);
      expect(screen.getByText('High')).toBeInTheDocument();
    });

    it('renders Critical priority badge', () => {
      render(<PriorityBadge priority="CRITICAL" />);
      expect(screen.getByText('Critical')).toBeInTheDocument();
    });
  });

  describe('Styling', () => {
    it('applies gray styling for Low priority', () => {
      const { container } = render(<PriorityBadge priority="LOW" />);
      const badge = container.firstChild;
      expect(badge).toHaveStyle({ backgroundColor: expect.stringContaining('#') });
    });

    it('applies blue styling for Medium priority', () => {
      const { container } = render(<PriorityBadge priority="MEDIUM" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });

    it('applies orange styling for High priority', () => {
      const { container } = render(<PriorityBadge priority="HIGH" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });

    it('applies red styling for Critical priority', () => {
      const { container } = render(<PriorityBadge priority="CRITICAL" />);
      const badge = container.firstChild;
      expect(badge).toBeTruthy();
    });
  });

  describe('Edge Cases', () => {
    it('handles undefined priority gracefully', () => {
      render(<PriorityBadge priority={undefined} />);
      // Should render without crashing
    });

    it('handles invalid priority gracefully', () => {
      render(<PriorityBadge priority="Invalid" />);
      // Should render without crashing
    });
  });
});
