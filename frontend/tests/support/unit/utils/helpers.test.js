/**
 * Unit tests for support module helper utilities.
 * 
 * Tests formatting, validation, and utility functions.
 */

describe('Support Module Helpers', () => {
  describe('formatFileSize', () => {
    const formatFileSize = (bytes) => {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    it('formats bytes correctly', () => {
      expect(formatFileSize(0)).toBe('0 Bytes');
      expect(formatFileSize(500)).toBe('500 Bytes');
    });

    it('formats kilobytes correctly', () => {
      expect(formatFileSize(1024)).toBe('1 KB');
      expect(formatFileSize(1536)).toBe('1.5 KB');
    });

    it('formats megabytes correctly', () => {
      expect(formatFileSize(1048576)).toBe('1 MB');
      expect(formatFileSize(5242880)).toBe('5 MB');
    });

    it('formats gigabytes correctly', () => {
      expect(formatFileSize(1073741824)).toBe('1 GB');
    });
  });

  describe('formatRelativeTime', () => {
    const formatRelativeTime = (dateString) => {
      const date = new Date(dateString);
      const now = new Date();
      const diffMs = now - date;
      const diffSecs = Math.floor(diffMs / 1000);
      const diffMins = Math.floor(diffSecs / 60);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffSecs < 60) return 'just now';
      if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
      if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
      if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
      return date.toLocaleDateString();
    };

    it('returns "just now" for recent times', () => {
      const now = new Date().toISOString();
      expect(formatRelativeTime(now)).toBe('just now');
    });

    it('returns minutes ago for times within an hour', () => {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      expect(formatRelativeTime(fiveMinutesAgo)).toBe('5 minutes ago');
    });

    it('returns hours ago for times within a day', () => {
      const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
      expect(formatRelativeTime(threeHoursAgo)).toBe('3 hours ago');
    });

    it('returns days ago for times within a week', () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      expect(formatRelativeTime(twoDaysAgo)).toBe('2 days ago');
    });
  });

  describe('validateTicketTitle', () => {
    const validateTicketTitle = (title) => {
      if (!title || title.trim().length === 0) {
        return { isValid: false, error: 'Title is required' };
      }
      if (title.trim().length < 5) {
        return { isValid: false, error: 'Title must be at least 5 characters' };
      }
      if (title.length > 200) {
        return { isValid: false, error: 'Title must be less than 200 characters' };
      }
      return { isValid: true, error: null };
    };

    it('rejects empty title', () => {
      expect(validateTicketTitle('')).toEqual({
        isValid: false,
        error: 'Title is required'
      });
    });

    it('rejects whitespace-only title', () => {
      expect(validateTicketTitle('   ')).toEqual({
        isValid: false,
        error: 'Title is required'
      });
    });

    it('rejects short title', () => {
      expect(validateTicketTitle('Hi')).toEqual({
        isValid: false,
        error: 'Title must be at least 5 characters'
      });
    });

    it('accepts valid title', () => {
      expect(validateTicketTitle('Valid ticket title')).toEqual({
        isValid: true,
        error: null
      });
    });

    it('rejects too long title', () => {
      const longTitle = 'a'.repeat(201);
      expect(validateTicketTitle(longTitle)).toEqual({
        isValid: false,
        error: 'Title must be less than 200 characters'
      });
    });
  });

  describe('validateTicketDescription', () => {
    const validateTicketDescription = (description) => {
      if (!description || description.trim().length === 0) {
        return { isValid: false, error: 'Description is required' };
      }
      if (description.trim().length < 10) {
        return { isValid: false, error: 'Description must be at least 10 characters' };
      }
      if (description.length > 10000) {
        return { isValid: false, error: 'Description must be less than 10000 characters' };
      }
      return { isValid: true, error: null };
    };

    it('rejects empty description', () => {
      expect(validateTicketDescription('')).toEqual({
        isValid: false,
        error: 'Description is required'
      });
    });

    it('rejects short description', () => {
      expect(validateTicketDescription('Short')).toEqual({
        isValid: false,
        error: 'Description must be at least 10 characters'
      });
    });

    it('accepts valid description', () => {
      expect(validateTicketDescription('This is a valid description for the ticket.')).toEqual({
        isValid: true,
        error: null
      });
    });
  });

  describe('getPriorityColor', () => {
    const getPriorityColor = (priority) => {
      const colors = {
        'Low': '#6B7280',
        'Medium': '#3B82F6',
        'High': '#F59E0B',
        'Critical': '#EF4444'
      };
      return colors[priority] || '#6B7280';
    };

    it('returns gray for Low priority', () => {
      expect(getPriorityColor('Low')).toBe('#6B7280');
    });

    it('returns blue for Medium priority', () => {
      expect(getPriorityColor('Medium')).toBe('#3B82F6');
    });

    it('returns orange for High priority', () => {
      expect(getPriorityColor('High')).toBe('#F59E0B');
    });

    it('returns red for Critical priority', () => {
      expect(getPriorityColor('Critical')).toBe('#EF4444');
    });

    it('returns default color for unknown priority', () => {
      expect(getPriorityColor('Unknown')).toBe('#6B7280');
    });
  });

  describe('getStatusColor', () => {
    const getStatusColor = (status) => {
      const colors = {
        'Backlog': '#9CA3AF',
        'To Do': '#FBBF24',
        'In Progress': '#3B82F6',
        'Resolved': '#10B981',
        'Closed': '#6B7280'
      };
      return colors[status] || '#6B7280';
    };

    it('returns yellow for To Do status', () => {
      expect(getStatusColor('To Do')).toBe('#FBBF24');
    });

    it('returns blue for In Progress status', () => {
      expect(getStatusColor('In Progress')).toBe('#3B82F6');
    });

    it('returns green for Resolved status', () => {
      expect(getStatusColor('Resolved')).toBe('#10B981');
    });

    it('returns gray for Closed status', () => {
      expect(getStatusColor('Closed')).toBe('#6B7280');
    });
  });

  describe('truncateText', () => {
    const truncateText = (text, maxLength = 100) => {
      if (!text) return '';
      if (text.length <= maxLength) return text;
      return text.substring(0, maxLength - 3) + '...';
    };

    it('returns empty string for null', () => {
      expect(truncateText(null)).toBe('');
    });

    it('returns original text if shorter than max', () => {
      expect(truncateText('Short text', 100)).toBe('Short text');
    });

    it('truncates long text with ellipsis', () => {
      const longText = 'a'.repeat(150);
      const result = truncateText(longText, 100);
      expect(result.length).toBe(100);
      expect(result.endsWith('...')).toBe(true);
    });
  });

  describe('isValidFileType', () => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'application/pdf',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ];

    const isValidFileType = (mimeType) => allowedTypes.includes(mimeType);

    it('accepts JPEG images', () => {
      expect(isValidFileType('image/jpeg')).toBe(true);
    });

    it('accepts PNG images', () => {
      expect(isValidFileType('image/png')).toBe(true);
    });

    it('accepts PDF files', () => {
      expect(isValidFileType('application/pdf')).toBe(true);
    });

    it('accepts text files', () => {
      expect(isValidFileType('text/plain')).toBe(true);
    });

    it('rejects executable files', () => {
      expect(isValidFileType('application/x-msdownload')).toBe(false);
    });

    it('rejects JavaScript files', () => {
      expect(isValidFileType('application/javascript')).toBe(false);
    });
  });

  describe('calculateSimilarityPercentage', () => {
    const calculateSimilarityPercentage = (score) => {
      return Math.round(score * 100);
    };

    it('converts 0.85 to 85%', () => {
      expect(calculateSimilarityPercentage(0.85)).toBe(85);
    });

    it('converts 1.0 to 100%', () => {
      expect(calculateSimilarityPercentage(1.0)).toBe(100);
    });

    it('converts 0 to 0%', () => {
      expect(calculateSimilarityPercentage(0)).toBe(0);
    });

    it('rounds correctly', () => {
      expect(calculateSimilarityPercentage(0.856)).toBe(86);
    });
  });
});
