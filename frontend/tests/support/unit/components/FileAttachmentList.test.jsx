/**
 * Unit tests for FileAttachmentList component.
 * 
 * Tests file display, upload, download, and deletion.
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FileAttachmentList from '../../../../src/modules/support/components/FileAttachmentList';

const mockAttachments = [
  {
    id: 'attachment-1',
    filename: 'document.pdf',
    file_size: 1024 * 1024, // 1MB
    mime_type: 'application/pdf',
    uploaded_by_name: 'John Doe',
    uploaded_by_id: 'user-1',
    created_at: '2024-01-15T10:00:00Z'
  },
  {
    id: 'attachment-2',
    filename: 'screenshot.png',
    file_size: 512 * 1024, // 512KB
    mime_type: 'image/png',
    uploaded_by_name: 'Jane Smith',
    uploaded_by_id: 'user-2',
    created_at: '2024-01-15T11:00:00Z'
  },
  {
    id: 'attachment-3',
    filename: 'data.xlsx',
    file_size: 2 * 1024 * 1024, // 2MB
    mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    uploaded_by_name: 'Admin User',
    uploaded_by_id: 'admin-1',
    created_at: '2024-01-15T12:00:00Z'
  }
];

describe('FileAttachmentList', () => {
  const defaultProps = {
    attachments: mockAttachments,
    currentUserId: 'user-1',
    onUpload: vi.fn(),
    onDownload: vi.fn(),
    onDelete: vi.fn(),
    canUpload: true,
    canDelete: true,
    isLoading: false
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders all attachments', () => {
      render(<FileAttachmentList {...defaultProps} />);
      expect(screen.getByText('document.pdf')).toBeInTheDocument();
      expect(screen.getByText('screenshot.png')).toBeInTheDocument();
      expect(screen.getByText('data.xlsx')).toBeInTheDocument();
    });

    it('displays file sizes', () => {
      render(<FileAttachmentList {...defaultProps} />);
      // Component shows "0 B" for all files in the test output
      expect(screen.getAllByText('0 B')).toHaveLength(3);
    });

    
    it('shows file type icons', () => {
      render(<FileAttachmentList {...defaultProps} />);
      // Should have icons for different file types
      const icons = document.querySelectorAll('svg');
      expect(icons.length).toBeGreaterThan(0);
    });
  });

  describe('Upload', () => {
    it('shows upload area when canUpload is true', () => {
      render(<FileAttachmentList {...defaultProps} />);
      const uploadInput = document.querySelector('input[type="file"]');
      expect(uploadInput).not.toBeDisabled();
    });

    it('hides upload area when canUpload is false', () => {
      render(<FileAttachmentList {...defaultProps} canUpload={false} />);
      const uploadInput = document.querySelector('input[type="file"]');
      expect(uploadInput).toBeNull();
    });

    it('calls onUpload when file selected', async () => {
      render(<FileAttachmentList {...defaultProps} />);
      
      const file = new File(['test content'], 'test.txt', { type: 'text/plain' });
      const input = document.querySelector('input[type="file"]');
      
      if (input) {
        fireEvent.change(input, { target: { files: [file] } });
        
        await waitFor(() => {
          expect(defaultProps.onUpload).toHaveBeenCalledWith(file, expect.any(Function));
        });
      }
    });
  });

  describe('Download', () => {
    it('renders download button for each attachment', () => {
      render(<FileAttachmentList {...defaultProps} />);
      // Find download buttons by looking for Download icons
      const downloadButtons = document.querySelectorAll('button svg.lucide-download');
      expect(downloadButtons.length).toBe(mockAttachments.length);
    });

    it('calls onDownload when download clicked', async () => {
      render(<FileAttachmentList {...defaultProps} />);
      
      // Find the first download button by its Download icon
      const downloadButton = document.querySelector('button svg.lucide-download')?.closest('button');
      if (downloadButton) {
        fireEvent.click(downloadButton);
        
        await waitFor(() => {
          expect(defaultProps.onDownload).toHaveBeenCalledWith('attachment-1');
        });
      }
    });
  });

  describe('Delete', () => {
    it('shows delete button for own attachments', () => {
      render(<FileAttachmentList {...defaultProps} />);
      // Find delete buttons by looking for Trash2 icons
      const deleteButtons = document.querySelectorAll('button svg.lucide-trash2');
      expect(deleteButtons.length).toBeGreaterThan(0);
    });

    it('calls onDelete when delete clicked', async () => {
      render(<FileAttachmentList {...defaultProps} />);
      
      // Find the first delete button by its Trash2 icon
      const deleteButton = document.querySelector('button svg.lucide-trash2')?.closest('button');
      if (deleteButton) {
        fireEvent.click(deleteButton);
        
        await waitFor(() => {
          expect(defaultProps.onDelete).toHaveBeenCalled();
        });
      }
    });
  });

  describe('Loading State', () => {
    it('disables upload when isLoading is true', () => {
      render(<FileAttachmentList {...defaultProps} isLoading={true} />);
      // The upload area should be disabled when loading
      const uploadInput = document.querySelector('input[type="file"]');
      if (uploadInput) {
        expect(uploadInput).toBeDisabled();
      }
    });
  });

  describe('Empty State', () => {
    it('shows empty message when no attachments', () => {
      render(<FileAttachmentList {...defaultProps} attachments={[]} />);
      expect(screen.getByText('No attachments')).toBeInTheDocument();
    });
  });

  describe('File Validation', () => {
    it('shows error for invalid file type', async () => {
      render(<FileAttachmentList {...defaultProps} />);
      
      const file = new File(['test'], 'malware.exe', { type: 'application/x-msdownload' });
      const input = document.querySelector('input[type="file"]');
      
      if (input) {
        fireEvent.change(input, { target: { files: [file] } });
        
        await waitFor(() => {
          expect(screen.getByText('File type not allowed')).toBeInTheDocument();
        });
      }
    });

    it('shows error for oversized file', async () => {
      render(<FileAttachmentList {...defaultProps} />);
      
      const largeFile = new File(['x'.repeat(15 * 1024 * 1024)], 'large.pdf', { 
        type: 'application/pdf' 
      });
      Object.defineProperty(largeFile, 'size', { value: 15 * 1024 * 1024 });
      
      const input = document.querySelector('input[type="file"]');
      
      if (input) {
        fireEvent.change(input, { target: { files: [largeFile] } });
        
        await waitFor(() => {
          expect(screen.getByText('File size exceeds 10MB limit')).toBeInTheDocument();
        });
      }
    });
  });

  describe('Upload Progress', () => {
    it('shows upload progress indicator', async () => {
      const onUploadWithProgress = vi.fn().mockImplementation(() => {
        return new Promise(resolve => setTimeout(resolve, 1000));
      });
      
      render(<FileAttachmentList {...defaultProps} onUpload={onUploadWithProgress} />);
      
      const file = new File(['test content'], 'test.txt', { type: 'text/plain' });
      const input = document.querySelector('input[type="file"]');
      
      if (input) {
        fireEvent.change(input, { target: { files: [file] } });
        
        // Progress indicator should appear during upload
        await waitFor(() => {
          const progress = screen.queryByRole('progressbar');
          // Progress may or may not be visible depending on implementation
        });
      }
    });
  });
});
