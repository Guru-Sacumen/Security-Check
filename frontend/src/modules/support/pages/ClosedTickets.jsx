import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  CircularProgress,
  Alert,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Pagination,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { ticketService } from '../services/ticketService';
import { useAuth } from '../../../common/hooks/useAuth';

/**
 * ClosedTickets - Page for viewing closed tickets (Super Admin only).
 * 
 * Features:
 * - List closed tickets with filtering options
 * - Navigate to ticket details
 * - Pagination support
 * - Error handling and loading states
 */
const ClosedTickets = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize] = useState(10);
  const [filters, setFilters] = useState({
    closure_reason: '',
    date_from: '',
    date_to: '',
  });

  useEffect(() => {
    if (!user?.superadmin) {
      setError('Access denied. Super Admin access required.');
      setIsLoading(false);
      return;
    }
    fetchClosedTickets();
  }, [page, filters, user]);

  const fetchClosedTickets = async () => {
    if (!user?.superadmin) return;
    
    setIsLoading(true);
    setError(null);
    try {
      const params = {
        page,
        page_size: pageSize,
        ...filters,
      };
      // Remove empty filter values
      Object.keys(params).forEach(key => {
        if (params[key] === '' || params[key] === null || params[key] === undefined) {
          delete params[key];
        }
      });

      const response = await ticketService.getClosedTickets(params);
      const ticketList = response.tickets || [];
      setTickets(ticketList);
      setTotal(response.total || 0);
    } catch (err) {
      setError(err.message || 'Failed to load closed tickets');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFilterChange = (field, value) => {
    setFilters(prev => ({ ...prev, [field]: value }));
    setPage(1); // Reset to first page when filter changes
  };

  const handlePageChange = (event, newPage) => {
    setPage(newPage);
  };

  const handleTicketClick = (ticketId) => {
    navigate(`/admin/support/tickets/${ticketId}`, { state: { fromClosedTickets: true } });
  };

  const getClosureReasonLabel = (reason) => {
    const labels = {
      resolved: 'Resolved',
      not_reproducible: 'Not Reproducible',
      duplicate: 'Duplicate',
      out_of_scope: 'Out of Scope',
      user_cancelled: 'User Cancelled',
      wont_fix: 'Won\'t Fix',
      deferred: 'Deferred',
    };
    return labels[reason] || reason;
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  if (!user?.superadmin) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">
          Access denied. Super Admin access required to view closed tickets.
        </Alert>
      </Box>
    );
  }

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 400 }}>
        <CircularProgress />
        <Typography sx={{ ml: 2 }}>Loading closed tickets...</Typography>
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">
          Error: {error}
        </Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 2 }}>
        Closed Tickets
      </Typography>
      
      <Typography variant="body1" sx={{ mb: 3, color: '#666' }}>
        View and manage tickets that have been closed
      </Typography>

      {/* Filters */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel>Closure Reason</InputLabel>
          <Select
            value={filters.closure_reason}
            onChange={(e) => handleFilterChange('closure_reason', e.target.value)}
            label="Closure Reason"
          >
            <MenuItem value="">All Reasons</MenuItem>
            <MenuItem value="resolved">Resolved</MenuItem>
            <MenuItem value="duplicate">Duplicate</MenuItem>
            <MenuItem value="not_reproducible">Not Reproducible</MenuItem>
            <MenuItem value="out_of_scope">Out of Scope</MenuItem>
            <MenuItem value="user_cancelled">User Cancelled</MenuItem>
            <MenuItem value="wont_fix">Won't Fix</MenuItem>
            <MenuItem value="deferred">Deferred</MenuItem>
          </Select>
        </FormControl>
      </Box>

      {/* Tickets Table */}
      {tickets.length === 0 ? (
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <Typography variant="h6" color="textSecondary">
            No closed tickets found
          </Typography>
        </Box>
      ) : (
        <>
          <TableContainer component={Paper} sx={{ mb: 2 }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Ticket ID</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Priority</TableCell>
                  <TableCell>Closure Reason</TableCell>
                  <TableCell>Created By</TableCell>
                  <TableCell>Closed By</TableCell>
                  <TableCell>Closed Date</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {tickets.map((ticket) => (
                  <TableRow
                    key={ticket.id}
                    hover
                    sx={{ cursor: 'pointer' }}
                    onClick={() => handleTicketClick(ticket.id)}
                  >
                    <TableCell>{ticket.ticket_number}</TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {ticket.title}
                      </Typography>
                      {ticket.description && (
                        <Typography variant="caption" color="textSecondary">
                          {ticket.description.substring(0, 100)}...
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{
                          textTransform: 'uppercase',
                          fontWeight: 600,
                          color: ticket.priority === 'High' ? '#d32f2f' : 
                                 ticket.priority === 'Medium' ? '#ed6c02' : 
                                 ticket.priority === 'Low' ? '#2e7d32' : '#9c27b0'
                        }}
                      >
                        {ticket.priority}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {getClosureReasonLabel(ticket.closure_reason)}
                    </TableCell>
                    <TableCell>{ticket.created_by_name || 'Unknown'}</TableCell>
                    <TableCell>{ticket.closed_by_name || 'Unknown'}</TableCell>
                    <TableCell>{formatDate(ticket.closed_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Pagination */}
          {total > pageSize && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
              <Pagination
                count={Math.ceil(total / pageSize)}
                page={page}
                onChange={handlePageChange}
                color="primary"
              />
            </Box>
          )}
        </>
      )}
    </Box>
  );
};

export default ClosedTickets;
