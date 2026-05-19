import React from 'react';
import { Card, CardContent, Avatar, Typography, Box, Tooltip, Chip } from '@mui/material';
import { User } from 'lucide-react';

/**
 * TicketCard - Support Portal ticket card for Kanban board display.
 * 
 * Per screenshot design:
 * - Ticket ID (TKT-XXXX) with priority badge on right
 * - Title/subject
 * - Category label
 * - Timestamp and assignee at bottom
 * 
 * @param {Object} props - Component props
 * @param {Object} props.ticket - Ticket data
 * @param {Function} props.onClick - Click handler
 * @param {boolean} props.isDragging - Whether card is being dragged
 * @returns {JSX.Element} Ticket card component
 */
const TicketCard = ({ ticket, onClick, isDragging = false }) => {
  const {
    id,
    ticket_number,
    title,
    description,
    priority,
    status,
    assigned_to_name,
    assigned_to_avatar,
    module_reference,
    category,
    created_at,
    updated_at,
  } = ticket;

  const truncateText = (text, maxLength) => {
    if (!text) return '';
    return text.length > maxLength ? `${text.substring(0, maxLength)}...` : text;
  };

  // Use ticket_number from backend (CX-XXXX format)
  const ticketIdShort = ticket_number || id;

  // Get priority badge style
  const getPriorityStyle = (pri) => {
    const styles = {
      CRITICAL: { bg: '#FEE2E2', color: '#DC2626', border: '#FECACA' },
      HIGH: { bg: '#FEF3C7', color: '#D97706', border: '#FDE68A' },
      MEDIUM: { bg: '#DBEAFE', color: '#2563EB', border: '#BFDBFE' },
      LOW: { bg: '#E5E7EB', color: '#6B7280', border: '#D1D5DB' },
    };
    return styles[pri] || styles.MEDIUM;
  };

  const priorityStyle = getPriorityStyle(priority);

  // Get category/module label
  // Backward compatibility: Map old DB values to new display values
  const MODULE_DB_TO_DISPLAY = {
    'pre_built_connectors': 'Pre-Built Connectors',
    'lab': 'Lab',
    'automated_testing': 'Automated Testing',
    'agentic_monitor': 'Agentic Monitor',
    'support': 'Support',
  };

  const getCategoryLabel = () => {
    if (module_reference?.module) {
      const moduleValue = module_reference.module;
      return MODULE_DB_TO_DISPLAY[moduleValue] || moduleValue;
    }
    return 'Support';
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

  // Get due date status (overdue, due soon, normal)
  const getDueDateStatus = (dueDateString) => {
    if (!dueDateString) return null;
    const now = new Date();
    const dueDate = new Date(dueDateString);
    const diffMs = dueDate - now;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffMs < 0) {
      return { color: '#DC2626', icon: '🔴', label: 'Overdue' };
    } else if (diffHours <= 48) {
      return { color: '#D97706', icon: '🟡', label: 'Due Soon' };
    } else {
      return { color: '#6B7280', icon: '⚪', label: 'On Track' };
    }
  };

  // Get avatar background color
  const getAvatarColor = (name) => {
    if (!name) return '#E5E7EB';
    const colors = ['#7C3AED', '#2563EB', '#059669', '#DC2626', '#D97706', '#0891B2'];
    const index = name.charCodeAt(0) % colors.length;
    return colors[index];
  };

  return (
    <Card
      onClick={onClick}
      sx={{
        cursor: 'pointer',
        mb: { xs: 1.25, sm: 1.5 },
        borderRadius: '12px',
        border: '1px solid #E2E8F0',
        boxShadow: isDragging 
          ? '0 20px 40px rgba(0, 0, 0, 0.15), 0 8px 16px rgba(0, 0, 0, 0.1)' 
          : '0 1px 3px rgba(0, 0, 0, 0.04)',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        transform: isDragging ? 'scale(1.02) rotate(1deg)' : 'none',
        '&:hover': {
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08), 0 2px 4px rgba(0, 0, 0, 0.04)',
          borderColor: '#CBD5E1',
          transform: 'translateY(-2px)',
        },
        backgroundColor: '#FFFFFF',
        width: '100%',
      }}
    >
      <CardContent sx={{ p: { xs: 1.75, sm: 2.25 }, '&:last-child': { pb: { xs: 1.75, sm: 2.25 } } }}>
        {/* Header: Ticket ID and Priority Badge */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: { xs: 1, sm: 1.25 }, gap: 1 }}>
          <Typography
            variant="caption"
            sx={{
              color: '#7C3AED',
              fontWeight: 700,
              fontSize: { xs: '0.75rem', sm: '0.8125rem' },
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flex: 1,
              letterSpacing: '0.02em',
            }}
          >
            {ticketIdShort}
          </Typography>
          <Chip
            label={priority}
            size="small"
            sx={{
              height: { xs: '20px', sm: '22px' },
              fontSize: { xs: '0.65rem', sm: '0.7rem' },
              fontWeight: 600,
              backgroundColor: priorityStyle.bg,
              color: priorityStyle.color,
              border: `1px solid ${priorityStyle.border}`,
              borderRadius: '6px',
              flexShrink: 0,
              '& .MuiChip-label': {
                px: { xs: 0.75, sm: 1 },
              },
            }}
          />
        </Box>

        {/* Title */}
        <Typography
          variant="body2"
          sx={{
            fontWeight: 600,
            color: '#0F172A',
            mb: { xs: 0.75, sm: 1 },
            lineHeight: 1.5,
            fontSize: { xs: '0.875rem', sm: '0.9375rem' },
            wordWrap: 'break-word',
            overflowWrap: 'break-word',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            letterSpacing: '-0.01em',
          }}
        >
          {title}
        </Typography>

        {/* Category Label */}
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            backgroundColor: '#F1F5F9',
            borderRadius: '6px',
            px: 1,
            py: 0.375,
            mb: { xs: 1.25, sm: 1.5 },
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: '#475569',
              fontSize: { xs: '0.7rem', sm: '0.75rem' },
              fontWeight: 500,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {getCategoryLabel()}
          </Typography>
        </Box>

        {/* Footer: Date and Assignee */}
        <Box sx={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center', 
          gap: 1,
          pt: 1,
          borderTop: '1px solid #F1F5F9',
        }}>
          <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
            <Typography
              variant="caption"
              sx={{
                color: '#94A3B8',
                fontSize: { xs: '0.7rem', sm: '0.75rem' },
                fontWeight: 500,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {formatDate(updated_at || created_at)}
            </Typography>
            {ticket.due_date && ticket.due_date !== null && ticket.due_date !== '' && (() => {
              const dueDateStatus = getDueDateStatus(ticket.due_date);
              return (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.375 }}>
                  <span style={{ fontSize: '0.625rem' }}>{dueDateStatus.icon}</span>
                  <Typography
                    variant="caption"
                    sx={{
                      color: dueDateStatus.color,
                      fontSize: { xs: '0.65rem', sm: '0.7rem' },
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    Due: {formatDate(ticket.due_date)}
                  </Typography>
                </Box>
              );
            })()}
          </Box>

          {/* Assignee Avatar */}
          {assigned_to_name ? (
            <Tooltip title={assigned_to_name} arrow>
              <Avatar
                src={assigned_to_avatar}
                sx={{
                  width: { xs: 26, sm: 28 },
                  height: { xs: 26, sm: 28 },
                  fontSize: { xs: '0.7rem', sm: '0.75rem' },
                  fontWeight: 600,
                  bgcolor: getAvatarColor(assigned_to_name),
                  flexShrink: 0,
                  border: '2px solid #FFFFFF',
                  boxShadow: '0 2px 4px rgba(0, 0, 0, 0.1)',
                }}
              >
                {assigned_to_name?.charAt(0)?.toUpperCase()}
              </Avatar>
            </Tooltip>
          ) : (
            <Avatar
              sx={{
                width: { xs: 26, sm: 28 },
                height: { xs: 26, sm: 28 },
                bgcolor: '#F1F5F9',
                flexShrink: 0,
                border: '2px solid #FFFFFF',
                boxShadow: '0 2px 4px rgba(0, 0, 0, 0.05)',
              }}
            >
              <User size={14} color="#94A3B8" />
            </Avatar>
          )}
        </Box>
      </CardContent>
    </Card>
  );
};

export default TicketCard;
