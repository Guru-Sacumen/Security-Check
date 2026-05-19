import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Typography,
  Button,
  CircularProgress,
  Alert,
  ToggleButton,
  ToggleButtonGroup,
  Snackbar,
  TextField,
  InputAdornment,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  DndContext,
  DragOverlay,
  closestCenter,
  pointerWithin,
  rectIntersection,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus, LayoutGrid, List, Search, ChevronsUpDown } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import TicketCard from '../components/TicketCard';
import DroppableColumn from '../components/DroppableColumn';
import TicketListView from './TicketListView';
import DashboardStats from '../components/DashboardStats';
import { boardService } from '../services/boardService';
import { useAuth } from '../../../common/hooks/useAuth';

/**
 * SupportPortal - Main Support Portal page with Board View and List View.
 * 
 * Features:
 * - Toggle between Board View (Kanban) and List View (Table)
 * - Board View: 3 columns (To Do, In Progress, Completed)
 * - List View: Filterable table with all tickets
 * - New Ticket button
 * - Drag-and-drop for Super Admin only
 * 
 * @returns {JSX.Element} Support Portal page
 */
const SupportPortal = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  // Determine base path for navigation (support in admin vs regular)
  const basePath = location.pathname.startsWith('/admin') ? '/admin/support' : '/support';

  const [viewMode, setViewMode] = useState('board');
  const [boardData, setBoardData] = useState(null);
  const [dashboardStats, setDashboardStats] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTicket, setActiveTicket] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const TICKETS_PER_PAGE = 6; // 6 tickets per column per page

  // Check if user is Super Admin (can drag tickets)
  const isSuperAdmin = user?.superadmin === true || user?.superadmin === 'true';

  // dnd-kit sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Custom collision detection that prioritizes columns over tickets
  const customCollisionDetection = (args) => {
    // First check for pointer within droppable areas
    const pointerCollisions = pointerWithin(args);

    // Filter to only get column collisions (not ticket collisions)
    const columnCollisions = pointerCollisions.filter(
      collision => collision.data?.droppableContainer?.data?.current?.type === 'column'
    );

    // If we have column collisions, use those
    if (columnCollisions.length > 0) {
      return columnCollisions;
    }

    // If pointer is within a ticket, find which column that ticket belongs to
    if (pointerCollisions.length > 0) {
      const ticketCollision = pointerCollisions.find(
        collision => collision.data?.droppableContainer?.data?.current?.type === 'ticket'
      );
      if (ticketCollision) {
        const ticketData = ticketCollision.data?.droppableContainer?.data?.current?.ticket;
        if (ticketData?.status) {
          // Find the column with this status
          const columnCollision = args.droppableContainers.find(
            container => container.data?.current?.type === 'column' &&
              container.data?.current?.status === ticketData.status
          );
          if (columnCollision) {
            return [{ id: columnCollision.id, data: columnCollision }];
          }
        }
      }
    }

    // Fallback to rect intersection for broader detection
    return rectIntersection(args);
  };

  const fetchBoardData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [boardData, statsData] = await Promise.all([
        boardService.getBoardData({}),
        boardService.getDashboardStats()
      ]);
      setBoardData(boardData);
      setDashboardStats(statsData);
    } catch (err) {
      setError(err.message || 'Failed to load board data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBoardData();
  }, [user]); // Add user dependency to refresh data when user changes (e.g., exiting impersonation)

  const handleViewChange = (event, newView) => {
    if (newView !== null) {
      setViewMode(newView);
    }
  };

  const handleTicketClick = (ticketId) => {
    navigate(`${basePath}/tickets/${ticketId}`);
  };

  const handleNewTicket = () => {
    navigate(`${basePath}/tickets/new`);
  };

  // Drag and Drop Handlers
  const handleDragStart = (event) => {
    const { active } = event;
    const ticket = findTicketById(active.id);
    setActiveTicket(ticket);
  };

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    setActiveTicket(null);

    if (!over) return;

    const ticketId = active.id;

    // Determine the target status - could be dropping on a column or on a ticket
    let newStatus;
    if (over.data?.current?.type === 'column') {
      // Dropped on a column
      newStatus = over.data.current.status;
    } else if (over.data?.current?.type === 'ticket') {
      // Dropped on a ticket - find which column that ticket belongs to
      const targetTicket = over.data.current.ticket;
      newStatus = targetTicket?.status;
    } else {
      // Fallback: check if over.id matches a column status
      const matchingColumn = boardData?.columns?.find(col => col.status === over.id);
      if (matchingColumn) {
        newStatus = matchingColumn.status;
      } else {
        // over.id might be a ticket ID, find its column
        for (const col of boardData?.columns || []) {
          if (col.tickets?.some(t => t.id === over.id)) {
            newStatus = col.status;
            break;
          }
        }
      }
    }

    if (!newStatus) return;

    // Find current status
    const currentColumn = boardData?.columns?.find(col =>
      col.tickets?.some(t => t.id === ticketId)
    );
    const currentStatus = currentColumn?.status;

    if (currentStatus === newStatus) return;

    // Optimistic update
    const previousBoardData = { ...boardData };
    const updatedColumns = boardData.columns.map(col => {
      if (col.status === currentStatus) {
        return {
          ...col,
          tickets: col.tickets.filter(t => t.id !== ticketId),
          ticket_count: col.ticket_count - 1,
        };
      }
      if (col.status === newStatus) {
        const ticket = currentColumn.tickets.find(t => t.id === ticketId);
        return {
          ...col,
          tickets: [...col.tickets, { ...ticket, status: newStatus }],
          ticket_count: col.ticket_count + 1,
        };
      }
      return col;
    });

    setBoardData({ ...boardData, columns: updatedColumns });

    try {
      await boardService.updateTicketStatus(ticketId, newStatus);
      setSnackbar({
        open: true,
        message: `Ticket moved to ${newStatus}`,
        severity: 'success',
      });
    } catch (err) {
      // Rollback on error
      setBoardData(previousBoardData);
      setSnackbar({
        open: true,
        message: err.response?.data?.detail || 'Failed to update ticket status',
        severity: 'error',
      });
    }
  };

  const handleDragCancel = () => {
    setActiveTicket(null);
  };

  const findTicketById = (id) => {
    for (const column of boardData?.columns || []) {
      const ticket = column.tickets?.find(t => t.id === id);
      if (ticket) return ticket;
    }
    return null;
  };

  if (isLoading && !boardData) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ 
      minHeight: '100vh',
      backgroundColor: '#FAFAFA',
      overflowY: 'auto',
      overflowX: 'hidden',
      '&::-webkit-scrollbar': {
        width: '8px',
      },
      '&::-webkit-scrollbar-track': {
        background: '#F1F5F9',
        borderRadius: '4px',
      },
      '&::-webkit-scrollbar-thumb': {
        background: '#CBD5E1',
        borderRadius: '4px',
        '&:hover': {
          background: '#94A3B8',
        },
      },
    }}>
      {/* Header */}
      <Box sx={{ 
        px: 4,
        pt: 3,
        pb: { xs: 1.5, sm: 2, md: 2.5 },
        borderBottom: '1px solid #E2E8F0',
      }}>
        {/* Header */}
        <Box sx={{ 
          display: 'flex', 
          flexDirection: { xs: 'column', sm: 'row' },
          justifyContent: 'space-between', 
          alignItems: { xs: 'stretch', sm: 'center' }, 
          mb: { xs: 2, sm: 2.5, md: 3 },
          gap: { xs: 1.5, sm: 0 },
        }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h4" sx={{ 
            fontWeight: 700, 
            color: '#0F172A', 
            mb: { xs: 0.5, sm: 0.75 },
            fontSize: { xs: '1.25rem', sm: '1.5rem', md: '1.75rem' },
            letterSpacing: '-0.025em',
          }}>
            Support Portal
          </Typography>
          <Typography variant="body2" sx={{ 
            color: '#64748B',
            fontSize: { xs: '0.75rem', sm: '0.8125rem', md: '0.875rem' },
            fontWeight: 400,
          }}>
            Raise tickets, track issues, and access execution reports.
          </Typography>
        </Box>
        {!isSuperAdmin && (
          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={handleNewTicket}
            sx={{
              textTransform: 'none',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #7C3AED 0%, #6D28D9 100%)',
              px: { xs: 2, sm: 2.5 },
              py: { xs: 1, sm: 1.25 },
              fontWeight: 600,
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
              width: { xs: '100%', sm: 'auto' },
              boxShadow: '0 4px 14px 0 rgba(124, 58, 237, 0.35)',
              '&:hover': { 
                background: 'linear-gradient(135deg, #6D28D9 0%, #5B21B6 100%)',
                boxShadow: '0 6px 20px 0 rgba(124, 58, 237, 0.45)',
                transform: 'translateY(-1px)',
              },
              transition: 'all 0.2s ease',
            }}
          >
            New Ticket
          </Button>
        )}
      </Box>
      </Box>

      {/* Scrollable Content Area */}
      <Box sx={{ px: 4, pb: { xs: 10, sm: 11 } }}>
        {/* Error Alert */}
        {error && (
          <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        {/* Dashboard Statistics */}
        {dashboardStats && (
          <Box sx={{ mb: 0 }}>
            <DashboardStats stats={dashboardStats} hideTitle />
            {/* Toggle BELOW statistics */}
            <Box
              sx={{
                mt: { xs: 2, sm: 2.5 },
                mb: { xs: 2, sm: 2.5 },
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'stretch', sm: 'center' },
                justifyContent: 'space-between',
                gap: { xs: 1, sm: 1.5 },
              }}
            >
              {/* Left side: Toggle button */}
              <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
            <ToggleButtonGroup
                value={viewMode}
                exclusive
                onChange={handleViewChange}
                sx={{
                  backgroundColor: 'transparent',
                  borderRadius: '10px',
                  border: 'none',
                  boxShadow: 'none',
                  gap: 1,
                  width: { xs: '100%', sm: 'auto' },
                  '& .MuiToggleButton-root': {
                    border: '1px solid #E2E8F0',
                    textTransform: 'none',
                    px: { xs: 2, sm: 2.5 },
                    py: 1,
                    fontSize: { xs: '0.8125rem', sm: '0.875rem' },
                    fontWeight: 500,
                    color: '#64748B',
                    flex: { xs: 1, sm: 'initial' },
                    borderRadius: '10px',
                    backgroundColor: '#FFFFFF',
                    '&.Mui-selected': {
                      backgroundColor: '#7C3AED',
                      color: '#FFFFFF',
                      borderColor: '#7C3AED',
                      '&:hover': {
                        backgroundColor: '#6D28D9',
                      },
                    },
                    '&:hover': {
                      backgroundColor: '#F1F5F9',
                    },
                  },
                }}
              >
                <ToggleButton value="board">
                  <LayoutGrid size={16} style={{ marginRight: 6 }} />
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>Board View</Box>
                  <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>Board</Box>
                </ToggleButton>
                <ToggleButton value="list">
                  <List size={16} style={{ marginRight: 6 }} />
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>List View</Box>
                  <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>List</Box>
                </ToggleButton>
              </ToggleButtonGroup>
              </Box>

              {/* Right side: Search */}
              <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                {/* Search Bar - Only show in board view */}
                {viewMode === 'board' && (
                  <TextField
                    placeholder="Search tickets by title..."
                    size="small"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    sx={{
                      width: { xs: '100%', sm: '300px' },
                      backgroundColor: '#FFFFFF',
                      borderRadius: '10px',
                      '& .MuiOutlinedInput-root': {
                        borderRadius: '10px',
                        '& fieldset': {
                          borderColor: '#E2E8F0',
                        },
                        '&:hover fieldset': {
                          borderColor: '#CBD5E1',
                        },
                        '&.Mui-focused fieldset': {
                          borderColor: '#7C3AED',
                        },
                      },
                    }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <Search size={18} color="#64748B" />
                        </InputAdornment>
                      ),
                    }}
                  />
                )}
              </Box>
            </Box>
          </Box>
        )}

        {/* Board View */}
        {viewMode === 'board' && (
        <DndContext
          sensors={sensors}
          collisionDetection={customCollisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: { xs: 1.5, sm: 2, md: 2.5 },
              width: '100%',
              pb: { xs: 2, sm: 3, md: 4 },
              '@media (max-width:900px)': {
                gridTemplateColumns: '1fr',
                gap: { xs: 1, sm: 1.5 },
              },
              '@media (max-width:600px)': {
                gridTemplateColumns: '1fr',
                gap: 1,
              },
            }}
          >
            {boardData?.columns?.filter(col =>
              isSuperAdmin ?
                ['Backlog', 'To Do', 'In Progress', 'Resolved'].includes(col.status) :
                ['To Do', 'In Progress', 'Resolved'].includes(col.status)
            ).map((column) => (
              <DroppableColumn
                key={column.status}
                column={column}
                onTicketClick={handleTicketClick}
                onAddTicket={handleNewTicket}
                isDragDisabled={!isSuperAdmin}
                searchQuery={searchQuery}
                currentPage={currentPage}
              />
            ))}
          </Box>

          {/* Drag Overlay */}
          <DragOverlay>
            {activeTicket ? (
              <TicketCard
                ticket={activeTicket}
                isDragging={true}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

        {/* List View */}
        {viewMode === 'list' && (
          <TicketListView onTicketClick={handleTicketClick} />
        )}
      </Box>

      {/* Board View Footer - Pagination - Outside scrollable area */}
      {viewMode === 'board' && boardData?.columns && (
        <Box sx={{ 
          position: 'fixed',
          bottom: 0,
          left: 'var(--sidebar-w)',
          right: 0,
          backgroundColor: '#FAFAFA',
          px: 4,
          py: 1.5,
          display: 'flex', 
          justifyContent: 'center',
          borderTop: '1px solid #E2E8F0',
          zIndex: 1100,
        }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                size="small"
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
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
                // Calculate total pages based on the column with most tickets
                const maxTicketsInColumn = Math.max(...boardData.columns.map(col => col.tickets?.length || 0));
                const totalPages = Math.ceil(maxTicketsInColumn / 6); // 6 tickets per column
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
                    onClick={() => setCurrentPage(pageNum)}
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
                onClick={() => setCurrentPage(prev => {
                  const maxTicketsInColumn = Math.max(...boardData.columns.map(col => col.tickets?.length || 0));
                  const totalPages = Math.ceil(maxTicketsInColumn / 6); // 6 tickets per column
                  return Math.min(totalPages, prev + 1);
                })}
                disabled={(() => {
                  const maxTicketsInColumn = Math.max(...boardData.columns.map(col => col.tickets?.length || 0));
                  const totalPages = Math.ceil(maxTicketsInColumn / 6); // 6 tickets per column
                  return currentPage >= totalPages;
                })()}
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

      {/* Snackbar - Fixed at bottom */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        message={snackbar.message}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{
          position: 'fixed',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
        }}
      />
    </Box>
  );
};

export default SupportPortal;
