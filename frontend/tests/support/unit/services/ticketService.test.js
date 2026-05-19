/**
 * Unit tests for ticketService.
 * 
 * Tests API calls for ticket management operations.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ticketService } from '../../../../src/modules/support/services/ticketService';
import apiClient from '../../../../src/common/services/apiClient';

// Mock the apiClient
vi.mock('../../../../src/common/services/apiClient');

describe('ticketService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getTickets', () => {
    it('fetches tickets without filters', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await ticketService.getTickets();

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });

    it('fetches tickets with status filter', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      await ticketService.getTickets({ status: 'To Do' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets', { params: { status: 'To Do' } });
    });

    it('fetches tickets with priority filter', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      await ticketService.getTickets({ priority: 'High' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets', { params: { priority: 'High' } });
    });

    it('fetches tickets with pagination', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      await ticketService.getTickets({ page: 2, page_size: 10 });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets', { params: { page: 2, page_size: 10 } });
    });
  });

  describe('getClosedTickets', () => {
    it('fetches closed tickets', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await ticketService.getClosedTickets();

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/closed', { params: {} });
      expect(result).toEqual(mockResponse.data);
    });

    it('fetches closed tickets with filters', async () => {
      const mockResponse = { data: { tickets: [], total: 0 } };
      apiClient.get.mockResolvedValue(mockResponse);

      await ticketService.getClosedTickets({ priority: 'Critical' });

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/closed', { params: { priority: 'Critical' } });
    });
  });

  describe('getTicket', () => {
    it('fetches a single ticket by ID', async () => {
      const mockTicket = { id: 'ticket-123', title: 'Test Ticket' };
      apiClient.get.mockResolvedValue({ data: mockTicket });

      const result = await ticketService.getTicket('ticket-123');

      expect(apiClient.get).toHaveBeenCalledWith('/support/tickets/ticket-123');
      expect(result).toEqual(mockTicket);
    });
  });

  describe('createTicket', () => {
    it('creates a new ticket', async () => {
      const ticketData = {
        title: 'New Ticket',
        description: 'Description',
        priority: 'Medium'
      };
      const mockResponse = { data: { ticket: { id: 'new-id', ...ticketData } } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.createTicket(ticketData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets', expect.objectContaining({
        title: 'New Ticket',
        description: 'Description',
        priority: 'Medium'
      }));
      expect(result).toEqual(mockResponse.data);
    });

    it('adds default module_reference if not provided', async () => {
      const ticketData = {
        title: 'New Ticket',
        description: 'Description',
        priority: 'Medium'
      };
      apiClient.post.mockResolvedValue({ data: {} });

      await ticketService.createTicket(ticketData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets', expect.objectContaining({
        module_reference: {
          module: 'Support',
          resource_type: null,
          resource_id: null
        }
      }));
    });
  });

  describe('createTicketFromModule', () => {
    it('creates a ticket from module', async () => {
      const ticketData = {
        title: 'Module Ticket',
        description: 'From module',
        module_reference: {
          module: 'integration_library',
          resource_type: 'connector',
          resource_id: 'conn-123'
        }
      };
      const mockResponse = { data: { ticket: { id: 'new-id' } } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.createTicketFromModule(ticketData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/from-module', ticketData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('updateTicket', () => {
    it('updates a ticket', async () => {
      const updateData = { title: 'Updated Title' };
      const mockResponse = { data: { id: 'ticket-123', title: 'Updated Title' } };
      apiClient.patch.mockResolvedValue(mockResponse);

      const result = await ticketService.updateTicket('ticket-123', updateData);

      expect(apiClient.patch).toHaveBeenCalledWith('/support/tickets/ticket-123', updateData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('assignTicket', () => {
    it('assigns a ticket to a user', async () => {
      const mockResponse = { data: { id: 'ticket-123', assigned_to_user_id: 'user-456' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.assignTicket('ticket-123', 'user-456');

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/assign?assignee_id=user-456');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('changeStatus', () => {
    it('changes ticket status', async () => {
      const mockResponse = { data: { id: 'ticket-123', status: 'In Progress' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.changeStatus('ticket-123', 'In Progress');

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/status?new_status=In%20Progress');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('closeTicket', () => {
    it('closes a ticket with closure reason and notes', async () => {
      const closeData = {
        closure_reason: 'resolved',
        closure_notes: 'Issue has been fixed and verified'
      };
      const mockResponse = { data: { id: 'ticket-123', status: 'Closed', closure_reason: 'resolved' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.closeTicket('ticket-123', closeData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/close', closeData);
      expect(result).toEqual(mockResponse.data);
    });

    it('closes a ticket with only closure reason', async () => {
      const closeData = {
        closure_reason: 'duplicate'
      };
      const mockResponse = { data: { id: 'ticket-123', status: 'Closed', closure_reason: 'duplicate' } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.closeTicket('ticket-123', closeData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/ticket-123/close', closeData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('deleteTicket', () => {
    it('deletes a ticket', async () => {
      const mockResponse = { data: { success: true } };
      apiClient.delete.mockResolvedValue(mockResponse);

      const result = await ticketService.deleteTicket('ticket-123');

      expect(apiClient.delete).toHaveBeenCalledWith('/support/tickets/ticket-123');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('previewTicket', () => {
    it('previews a ticket', async () => {
      const ticketData = { title: 'Preview', description: 'Test' };
      const mockResponse = { data: { preview: {}, validation: { is_valid: true } } };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.previewTicket(ticketData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/preview', ticketData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('checkDuplicates', () => {
    it('checks for duplicate tickets', async () => {
      const ticketData = { title: 'Test', description: 'Description', priority: 'Medium' };
      const mockResponse = { 
        data: { 
          suggestions: [], 
          has_blocking_duplicate: false, 
          allow_creation: true 
        } 
      };
      apiClient.post.mockResolvedValue(mockResponse);

      const result = await ticketService.checkDuplicates(ticketData);

      expect(apiClient.post).toHaveBeenCalledWith('/support/tickets/check-duplicates', ticketData);
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('getStats', () => {
    it('fetches ticket statistics', async () => {
      const mockResponse = { data: { total: 100, by_status: {}, by_priority: {} } };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await ticketService.getStats();

      expect(apiClient.get).toHaveBeenCalledWith('/support/stats');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('getAssignees', () => {
    it('fetches assignable users', async () => {
      const mockResponse = { data: [{ id: 'user-1', name: 'Admin' }] };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await ticketService.getAssignees();

      expect(apiClient.get).toHaveBeenCalledWith('/support/assignees');
      expect(result).toEqual(mockResponse.data);
    });
  });

  describe('getModuleConfig', () => {
    it('fetches module configuration', async () => {
      const mockResponse = { 
        data: {
          modules: [
            { name: 'Pre-Built Connectors', resource_types_required: false },
            { name: 'Lab', resource_types_required: true }
          ]
        } 
      };
      apiClient.get.mockResolvedValue(mockResponse);

      const result = await ticketService.getModuleConfig();

      expect(apiClient.get).toHaveBeenCalledWith('/support/modules/config');
      expect(result).toEqual(mockResponse.data);
    });
  });
});
