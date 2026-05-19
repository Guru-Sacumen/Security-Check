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
  Chip,
  Avatar,
  TextField,
  InputAdornment,
  Select,
  MenuItem,
  FormControl,
  CircularProgress,
  Button,
  IconButton,
  Tooltip,
} from '@mui/material';
import { Search, Filter, MoreHorizontal, ChevronDown, ChevronsUpDown, ChevronUp, X } from 'lucide-react';
import { ticketService } from '../services/ticketService';
import { useAuth } from '../../../common/hooks/useAuth';
import { logError } from '../../../common/utils/errorHandler';

/**
 * TicketListView - Table view for tickets with filters.
 * 
 * Features:
 * - Search by ID or subject
 * - Filter by Status, Priority, Category
 * - Sortable columns
 * - Click to view ticket details
 * 
 * @param {Object} props - Component props
 * @param {Function} props.onTicketClick - Handler for ticket click
 * @returns {JSX.Element} Ticket list view
 */
const TicketListView = ({ onTicketClick }) => {
  const { user } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 12;
  
  // Static module options - values match new ModuleEnum display format
  const availableModules = [
    { value: 'Pre-Built Connectors', label: 'Pre-Built Connectors' },
    { value: 'Lab', label: 'Lab' },
    { value: 'Automated Testing', label: 'Automated Testing' },
    { value: 'Agentic Monitor', label: 'Agentic Monitor' },
    { value: 'Support', label: 'Support' },
  ];

  // Backward compatibility: Map old DB values to new display values
  const MODULE_DB_TO_DISPLAY = {
    'pre_built_connectors': 'Pre-Built Connectors',
    'lab': 'Lab',
    'automated_testing': 'Automated Testing',
    'agentic_monitor': 'Agentic Monitor',
    'support': 'Support',
  };

  useEffect(() => {
    // Only fetch if user is loaded
    if (user && user.id) {
      fetchTickets();
    }
  }, [statusFilter, priorityFilter, categoryFilter, user]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, priorityFilter, categoryFilter, tickets.length]);

  
  const fetchTickets = async () => {
    // Don't fetch if user is not loaded yet
    if (!user || !user.id) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      // Fetch all tickets without filtering - let component handle filtering
      const response = await ticketService.getTickets({});
      const ticketList = response.tickets || response || [];
      
      // Defensive client-side filtering: Only show tickets user is authorized to see
      // For regular users (non-admin, non-superadmin), filter to only show their own tickets
      const filteredTickets = ticketList.filter(ticket => {
        // Super admin sees all tickets
        if (user.superadmin) {
          return true;
        }
        // For regular users, only show tickets they created
        return ticket.created_by_user_id === user.id || ticket.created_by === user.id;
      });
      
      setTickets(filteredTickets);
    } catch (err) {
      logError('TicketListView.fetchTickets', err);
      if (err.response?.status === 403) {
        setTickets([]);
      } else {
        setTickets([]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Get ticket display ID (use ticket_number from backend)
  const getTicketDisplayId = (ticket) => {
    return ticket.ticket_number || ticket.id;
  };

  // Get priority chip style
  const getPriorityStyle = (priority) => {
    const styles = {
      CRITICAL: { bg: '#FEE2E2', color: '#DC2626', label: 'Critical' },
      HIGH: { bg: '#FEF3C7', color: '#D97706', label: 'High' },
      MEDIUM: { bg: '#DBEAFE', color: '#2563EB', label: 'Medium' },
      LOW: { bg: '#E5E7EB', color: '#6B7280', label: 'Low' },
    };
    return styles[priority] || styles.MEDIUM;
  };

  // Get status chip style
  const getStatusStyle = (status) => {
    const styles = {
      'To Do': { bg: '#FEF3C7', color: '#D97706', icon: '○' },
      'In Progress': { bg: '#DBEAFE', color: '#2563EB', icon: '◐' },
      'Resolved': { bg: '#D1FAE5', color: '#059669', icon: '◉' },
      'Closed': { bg: '#E5E7EB', color: '#6B7280', icon: '●' },
    };
    return styles[status] || styles['To Do'];
  };

  // Format date
  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Format due date with time (JIRA-style)
  const formatDueDate = (dateString) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Get due date status (overdue, due soon, normal)
  const getDueDateStatus = (dueDateString) => {
    if (!dueDateString) return null;
    const now = new Date();
    const dueDate = new Date(dueDateString);
    const diffMs = dueDate - now;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffMs < 0) {
      return { status: 'overdue', color: '#DC2626', icon: '🔴', label: 'Overdue' };
    } else if (diffHours <= 48) {
      return { status: 'due-soon', color: '#D97706', icon: '🟡', label: 'Due Soon' };
    } else {
      return { status: 'normal', color: '#6B7280', icon: '⚪', label: 'On Track' };
    }
  };

  // Get category/module label with backward compatibility
  const getCategoryLabel = (ticket) => {
    if (ticket.module_reference?.module) {
      const moduleValue = ticket.module_reference.module;
      // Handle both old DB values and new display values
      return MODULE_DB_TO_DISPLAY[moduleValue] || moduleValue;
    }
    return ticket.category || 'Support';
  };

  // Filter tickets by search, status, priority, and category
  const filteredTickets = tickets.filter(ticket => {
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchesSearch = (
        ticket.title?.toLowerCase().includes(query) ||
        getTicketDisplayId(ticket).toLowerCase().includes(query)
      );
      if (!matchesSearch) return false;
    }

    // Status filter
    if (statusFilter && ticket.status !== statusFilter) {
      return false;
    }

    // Priority filter
    if (priorityFilter && ticket.priority !== priorityFilter) {
      return false;
    }

    // Category/Module filter with backward compatibility
    if (categoryFilter) {
      const ticketModule = ticket.module_reference?.module;
      const normalizedModule = MODULE_DB_TO_DISPLAY[ticketModule] || ticketModule;
      if (normalizedModule !== categoryFilter) return false;
    }

    return true;
  });

  // Pagination logic
  const totalPages = Math.ceil(filteredTickets.length / PAGE_SIZE);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const endIndex = startIndex + PAGE_SIZE;
  const visibleTickets = filteredTickets.slice(startIndex, endIndex);

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
  };

  const handlePrevPage = () => {
    setCurrentPage((prev) => Math.max(1, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage((prev) => Math.min(totalPages, prev + 1));
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('');
    setPriorityFilter('');
    setCategoryFilter('');
    setCurrentPage(1);
  };

  // Check if any filters are active
  const hasActiveFilters = searchQuery || statusFilter || priorityFilter || categoryFilter;

  
  
  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      {/* Filters Section */}
      <Box sx={{
        display: 'flex',
        alignItems: 'center',
        gap: { xs: 1, sm: 2 },
        mb: { xs: 1.5, sm: 2 },
        p: { xs: 1.5, sm: 2 },
        backgroundColor: '#F3F4F6',
        borderRadius: '8px',
      }}>
        <Filter size={18} color="#6B7280" />
        <Typography variant="body2" sx={{ fontWeight: 600, color: '#374151', fontSize: { xs: '0.75rem', sm: '0.875rem' } }}>
          FILTERS
        </Typography>
      </Box>

      {/* Filter Controls */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: { xs: 1.5, sm: 2 }, alignItems: 'center', mb: { xs: 2, sm: 3 }, justifyContent: 'space-between' }}>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: { xs: 1.5, sm: 2 }, alignItems: 'center', flex: 1 }}>
          {/* Search */}
          <TextField
            placeholder="Search by ID or subject..."
            size="small"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{
              flex: 1,
              minWidth: { xs: '100%', sm: 200 },
              maxWidth: { xs: '100%', sm: 300 },
              '& .MuiOutlinedInput-root': {
                borderRadius: '8px',
                backgroundColor: '#FFFFFF',
                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
              }
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={18} color="#9CA3AF" />
                </InputAdornment>
              ),
            }}
          />

          {/* Status Filter */}
          <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 140 }, flex: { xs: 1, sm: 'initial' } }}>
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              displayEmpty
              sx={{
                borderRadius: '8px',
                backgroundColor: '#F3F4F6',
                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                '& .MuiSelect-select': { py: { xs: 0.75, sm: 1 } },
              }}
            >
              <MenuItem value="">All Status</MenuItem>
              <MenuItem value="To Do">To Do</MenuItem>
              <MenuItem value="In Progress">In Progress</MenuItem>
              <MenuItem value="Resolved">Resolved</MenuItem>
              <MenuItem value="Closed">Closed</MenuItem>
            </Select>
          </FormControl>

          {/* Priority Filter */}
          <FormControl size="small" sx={{ minWidth: { xs: 108, sm: 124 }, flex: { xs: 1, sm: 'initial' } }}>
            <Select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              displayEmpty
              sx={{
                borderRadius: '8px',
                backgroundColor: '#F3F4F6',
                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                '& .MuiSelect-select': { py: { xs: 0.75, sm: 1 } },
              }}
            >
              <MenuItem value="">All Priorities</MenuItem>
              <MenuItem value="CRITICAL">Critical</MenuItem>
              <MenuItem value="HIGH">High</MenuItem>
              <MenuItem value="MEDIUM">Medium</MenuItem>
              <MenuItem value="LOW">Low</MenuItem>
            </Select>
          </FormControl>

          {/* Module Filter */}
          <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 180 }, flex: { xs: 1, sm: 'initial' } }}>
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              displayEmpty
              sx={{
                borderRadius: '8px',
                backgroundColor: '#F3F4F6',
                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                '& .MuiSelect-select': { py: { xs: 0.75, sm: 1 } },
              }}
            >
              <MenuItem value="">All Modules</MenuItem>
              {availableModules.map(module => (
                <MenuItem key={module.value} value={module.value}>
                  {module.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>

        {/* Reset Filters Button */}
        {hasActiveFilters && (
          <Tooltip title="Clear all filters">
            <Button
              variant="outlined"
              size="small"
              onClick={handleResetFilters}
              startIcon={<X size={16} />}
              sx={{
                borderRadius: '8px',
                textTransform: 'none',
                fontWeight: 600,
                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                borderColor: '#D1D5DB',
                color: '#6B7280',
                px: { xs: 1.5, sm: 2 },
                py: { xs: 0.5, sm: 0.75 },
                minWidth: 'auto',
                '&:hover': {
                  borderColor: '#9CA3AF',
                  backgroundColor: '#F9FAFB',
                },
              }}
            >
              Reset
            </Button>
          </Tooltip>
        )}
      </Box>

      {/* Table */}
      <TableContainer
        component={Paper}
        sx={{
          borderRadius: '8px',
          boxShadow: 'none',
          border: '1px solid #E5E7EB',
          overflowX: 'auto',
          maxWidth: '100%',
        }}
      >
        <Table stickyHeader>
          <TableHead>
            <TableRow sx={{ backgroundColor: '#F9FAFB', borderBottom: '2px solid #E5E7EB' }}>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', whiteSpace: 'nowrap', minWidth: { xs: 70, sm: 80 }, py: 1.5 }}>Id</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', minWidth: { xs: 150, sm: 200 }, py: 1.5 }}>Subject</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', display: { xs: 'none', md: 'table-cell' }, minWidth: 120, py: 1.5 }}>Category</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', minWidth: { xs: 80, sm: 100 }, py: 1.5 }}>Priority</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', display: { xs: 'none', sm: 'table-cell' }, minWidth: 100, py: 1.5 }}>Status</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', display: { xs: 'none', lg: 'table-cell' }, minWidth: 100, py: 1.5 }}>Due Date</TableCell>
              <TableCell sx={{ fontWeight: 600, color: '#374151', fontSize: '0.8125rem', display: { xs: 'none', md: 'table-cell' }, minWidth: 100, py: 1.5 }}>Updated</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredTickets.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: { xs: 3, sm: 4 }, color: '#6B7280', fontSize: { xs: '0.8125rem', sm: '0.875rem' } }}>
                  No tickets found
                </TableCell>
              </TableRow>
            ) : (
              visibleTickets.map((ticket) => {
                const priorityStyle = getPriorityStyle(ticket.priority);
                const statusStyle = getStatusStyle(ticket.status);
                const categoryLabel = getCategoryLabel(ticket);

                return (
                  <TableRow
                    key={ticket.id}
                    onClick={() => onTicketClick(ticket.id)}
                    sx={{
                      cursor: 'pointer',
                      '&:hover': { backgroundColor: '#F9FAFB' },
                    }}
                  >
                    {/* ID */}
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{
                          color: '#7C3AED',
                          fontWeight: 500,
                          fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {getTicketDisplayId(ticket)}
                      </Typography>
                    </TableCell>

                    {/* Subject */}
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{
                          color: '#111827',
                          fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                          maxWidth: { xs: 150, sm: 250, md: 400 },
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ticket.title}
                      </Typography>
                    </TableCell>

                    {/* Category */}
                    <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>
                      <Typography
                        variant="body2"
                        sx={{
                          color: '#6B7280',
                          fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                        }}
                      >
                        {categoryLabel}
                      </Typography>
                    </TableCell>

                    {/* Priority */}
                    <TableCell>
                      <Chip
                        label={priorityStyle.label}
                        size="small"
                        sx={{
                          backgroundColor: priorityStyle.bg,
                          color: priorityStyle.color,
                          fontWeight: 500,
                          fontSize: { xs: '0.7rem', sm: '0.75rem' },
                          height: { xs: '22px', sm: '24px' },
                          borderRadius: '4px',
                        }}
                      />
                    </TableCell>

                    {/* Status */}
                    <TableCell sx={{ display: { xs: 'none', sm: 'table-cell' } }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box
                          sx={{
                            width: { xs: 6, sm: 8 },
                            height: { xs: 6, sm: 8 },
                            borderRadius: '50%',
                            backgroundColor: statusStyle.color,
                          }}
                        />
                        <Typography
                          variant="body2"
                          sx={{
                            color: statusStyle.color,
                            fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                            fontWeight: 500,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ticket.status}
                        </Typography>
                      </Box>
                    </TableCell>

                    {/* Due Date */}
                    <TableCell sx={{ display: { xs: 'none', lg: 'table-cell' } }}>
                      {ticket.due_date && ticket.due_date !== null && ticket.due_date !== '' ? (() => {
                        const dueDateStatus = getDueDateStatus(ticket.due_date);
                        return (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <span style={{ fontSize: '0.75rem' }}>{dueDateStatus.icon}</span>
                            <Typography
                              variant="body2"
                              sx={{
                                color: dueDateStatus.color,
                                fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatDate(ticket.due_date)}
                            </Typography>
                          </Box>
                        );
                      })() : (
                        <Typography
                          variant="body2"
                          sx={{
                            color: '#D1D5DB',
                            fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                            whiteSpace: 'nowrap',
                          }}
                        >
                          No due date
                        </Typography>
                      )}
                    </TableCell>

                    {/* Updated */}
                    <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>
                      <Typography
                        variant="body2"
                        sx={{
                          color: '#6B7280',
                          fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatDate(ticket.updated_at || ticket.created_at)}
                      </Typography>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* List Footer - Pagination */}
      {totalPages > 0 && (
        <Box
          sx={{
            position: 'sticky',
            bottom: 0,
            backgroundColor: '#FAFAFA',
            mt: 3,
            pb: 2,
            display: 'flex',
            justifyContent: 'center',
            borderTop: '1px solid #E5E7EB',
            pt: 2,
            zIndex: 100,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            size="small"
            onClick={handlePrevPage}
            disabled={currentPage === 1}
            sx={{
              textTransform: 'none',
              borderRadius: '999px',
              fontWeight: 600,
              borderColor: '#D1D5DB',
              backgroundColor: '#D1D5DB',
              color: '#111827',
              minWidth: 'auto',
              px: 2,
              '&:hover': {
                borderColor: '#9CA3AF',
                backgroundColor: '#C7CDD6',
              },
              '&.Mui-disabled': {
                borderColor: '#E5E7EB',
                backgroundColor: '#E5E7EB',
                color: '#9CA3AF',
              },
            }}
          >
            Previous
          </Button>
          
          {/* Page Numbers */}
          {(() => {
            const pageNumbers = [];
            
            // Show max 5 page numbers
            const startPage = Math.max(1, currentPage - 2);
            const endPage = Math.min(totalPages, startPage + 4);
            
            for (let i = startPage; i <= endPage; i++) {
              pageNumbers.push(i);
            }
            
            return pageNumbers.map(pageNum => (
              <Button
                key={pageNum}
                variant={pageNum === currentPage ? 'contained' : 'outlined'}
                size="small"
                onClick={() => handlePageChange(pageNum)}
                sx={{
                  textTransform: 'none',
                  borderRadius: '50%',
                  fontWeight: 600,
                  minWidth: 36,
                  width: 36,
                  height: 36,
                  p: 0,
                  ...(pageNum === currentPage ? {
                    backgroundColor: '#4F46E5',
                    color: '#FFFFFF',
                    borderColor: '#4F46E5',
                    '&:hover': {
                      backgroundColor: '#4338CA',
                    },
                  } : {
                    borderColor: '#D1D5DB',
                    backgroundColor: '#D1D5DB',
                    color: '#111827',
                    '&:hover': {
                      borderColor: '#9CA3AF',
                      backgroundColor: '#C7CDD6',
                    },
                  }),
                }}
              >
                {pageNum}
              </Button>
            ));
          })()}
          
          <Button
            variant="outlined"
            size="small"
            onClick={handleNextPage}
            disabled={currentPage === totalPages}
            sx={{
              textTransform: 'none',
              borderRadius: '999px',
              fontWeight: 600,
              borderColor: '#D1D5DB',
              backgroundColor: '#D1D5DB',
              color: '#111827',
              minWidth: 'auto',
              px: 2,
              '&:hover': {
                borderColor: '#9CA3AF',
                backgroundColor: '#C7CDD6',
              },
              '&.Mui-disabled': {
                borderColor: '#E5E7EB',
                backgroundColor: '#E5E7EB',
                color: '#9CA3AF',
              },
            }}
          >
            Next
          </Button>
        </Box>
        </Box>
      )}
    </Box>
  );
};

export default TicketListView;
