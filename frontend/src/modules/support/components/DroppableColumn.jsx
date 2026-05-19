import React, { useState, useEffect } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Box, Typography, Chip, Button } from '@mui/material';
import { ChevronDown } from 'lucide-react';
import DraggableTicketCard from './DraggableTicketCard';

/**
 * DroppableColumn - Support Portal Kanban column with drop zone for tickets.
 * 
 * Per screenshot design:
 * - White background with colored header bar
 * - Column title with ticket count badge
 * - Vertical scroll for tickets
 * 
 * @param {Object} props - Component props
 * @param {Object} props.column - Column data with status and tickets
 * @param {Function} props.onTicketClick - Ticket click handler
 * @param {Function} props.onAddTicket - Add ticket handler
 * @param {boolean} props.isDragDisabled - Whether dragging is disabled
 * @returns {JSX.Element} Droppable column component
 */
const DroppableColumn = ({
  column,
  onTicketClick,
  onAddTicket,
  isDragDisabled = false,
  searchQuery = '',
  currentPage = 1
}) => {
    const { setNodeRef, isOver } = useDroppable({
    id: column.status,
    data: {
      type: 'column',
      status: column.status,
    },
  });

  // Filter tickets by search query
  const allTickets = column.tickets || [];
  const filteredTickets = searchQuery
    ? allTickets.filter(ticket => 
        ticket.title?.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allTickets;

  // Calculate pagination for this column
  const TICKETS_PER_COLUMN = 6; // Fixed 6 tickets per column per page
  const startIndex = (currentPage - 1) * TICKETS_PER_COLUMN;
  const endIndex = startIndex + TICKETS_PER_COLUMN;
  const paginatedTickets = filteredTickets.slice(startIndex, endIndex);

  const ticketIds = paginatedTickets.map(t => t.id);
  const ticketCount = column.ticket_count || column.tickets?.length || 0;

  const getStatusColor = (status) => {
    switch (status) {
      case 'Backlog': return '#F3F4F6'; // Light gray
      case 'To Do': return '#FEF3C7'; // Yellow
      case 'In Progress': return '#DBEAFE'; // Blue
      case 'Resolved': return '#D1FAE5'; // Green
      default: return '#F3F4F6';
    }
  };
  const getStatusTextColor = (status) => {
    switch (status) {
      case 'Backlog': return '#4B5563'; // Gray
      case 'To Do': return '#92400E'; // Dark yellow
      case 'In Progress': return '#1E40AF'; // Dark blue
      case 'Resolved': return '#065F46'; // Dark green
      default: return '#4B5563';
    }
  };

  // Get column header style based on status
  const getColumnStyle = (status) => {
    const styles = {
      'Backlog': {
        headerBg: 'linear-gradient(135deg, #F1F5F9 0%, #E2E8F0 100%)',
        headerColor: '#475569',
        borderColor: '#CBD5E1',
        accentColor: '#94A3B8',
      },
      'To Do': {
        headerBg: 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)',
        headerColor: '#92400E',
        borderColor: '#FCD34D',
        accentColor: '#F59E0B',
      },
      'In Progress': {
        headerBg: 'linear-gradient(135deg, #DBEAFE 0%, #BFDBFE 100%)',
        headerColor: '#1E40AF',
        borderColor: '#93C5FD',
        accentColor: '#3B82F6',
      },
      'Resolved': {
        headerBg: 'linear-gradient(135deg, #D1FAE5 0%, #A7F3D0 100%)',
        headerColor: '#065F46',
        borderColor: '#6EE7B7',
        accentColor: '#10B981',
      },
      'Completed': {
        headerBg: 'linear-gradient(135deg, #D1FAE5 0%, #A7F3D0 100%)',
        headerColor: '#065F46',
        borderColor: '#6EE7B7',
        accentColor: '#10B981',
      },
      'Closed': {
        headerBg: 'linear-gradient(135deg, #F1F5F9 0%, #E2E8F0 100%)',
        headerColor: '#374151',
        borderColor: '#D1D5DB',
        accentColor: '#6B7280',
      },
    };
    return styles[status] || styles['To Do'];
  };

  const columnStyle = getColumnStyle(column.status);

  return (
    <Box
      ref={setNodeRef}
      sx={{
        backgroundColor: isOver ? '#F0F9FF' : '#FFFFFF',
        borderRadius: '16px',
        border: `1px solid ${isOver ? '#3B82F6' : '#E2E8F0'}`,
        display: 'flex',
        flexDirection: 'column',
        transition: 'all 0.25s ease',
        width: '100%',
        boxShadow: isOver 
          ? '0 8px 25px -5px rgba(59, 130, 246, 0.25)' 
          : '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)',
        '&:hover': {
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.08), 0 4px 6px -1px rgba(0, 0, 0, 0.04)',
        },
      }}
    >
      {/* Column Header */}
      <Box
        sx={{
          px: { xs: 1.5, sm: 2 },
          py: { xs: 1.5, sm: 1.75 },
          background: columnStyle.headerBg,
          borderBottom: `1px solid ${columnStyle.borderColor}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.25, sm: 1.5 } }}>
          <Box
            sx={{
              width: 4,
              height: 20,
              borderRadius: 2,
              backgroundColor: columnStyle.accentColor,
            }}
          />
          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 700,
              color: columnStyle.headerColor,
              fontSize: { xs: '0.875rem', sm: '0.9375rem' },
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              letterSpacing: '-0.01em',
            }}
          >
            {column.title || column.status}
          </Typography>
          <Chip
            label={ticketCount}
            size="small"
            sx={{
              height: '24px',
              minWidth: '24px',
              fontSize: '0.75rem',
              fontWeight: 700,
              backgroundColor: 'rgba(255, 255, 255, 0.85)',
              color: columnStyle.headerColor,
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
              '& .MuiChip-label': {
                px: 0.875,
              },
            }}
          />
        </Box>
      </Box>

      {/* Column Content */}
      <Box
        sx={{
          p: { xs: 1.25, sm: 1.5 },
          backgroundColor: '#FAFBFC',
          minHeight: '200px',
        }}
      >
        <SortableContext items={ticketIds} strategy={verticalListSortingStrategy}>
          {paginatedTickets.length === 0 ? (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '120px',
                color: '#9CA3AF',
              }}
            >
              <Typography variant="body2" sx={{ fontSize: '0.75rem', fontWeight: 500 }}>
                {searchQuery ? 'No tickets found' : `Showing ${paginatedTickets.length} of ${filteredTickets.length} tickets`}
              </Typography>
            </Box>
          ) : (
            <>
              {paginatedTickets.map((ticket) => (
                <DraggableTicketCard
                  key={ticket.id}
                  ticket={ticket}
                  onClick={() => onTicketClick(ticket.id)}
                  isDragDisabled={isDragDisabled}
                />
              ))}
            </>
          )}
        </SortableContext>
      </Box>
    </Box>
  );
};

export default DroppableColumn;
