import React from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  Chip,
  LinearProgress,
} from '@mui/material';
import { 
  AlertTriangle, 
  ExternalLink, 
  Plus,
  X,
  Clock,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import PriorityBadge from './PriorityBadge';
import StatusBadge from './StatusBadge';

/**
 * DuplicateSuggestionsModal - Enhanced modal showing duplicate suggestions during ticket creation.
 * 
 * Features:
 * - Shows top 3-5 similar tickets with similarity scores
 * - Indicates blocking duplicates vs suggestions
 * - Allows viewing existing tickets or creating anyway
 * 
 * @param {Object} props - Component props
 * @param {boolean} props.open - Whether modal is open
 * @param {Function} props.onClose - Close handler
 * @param {Array} props.suggestions - List of similar tickets with scores
 * @param {boolean} props.hasBlockingDuplicate - Whether a blocking duplicate exists
 * @param {Object} props.blockingDuplicate - The blocking duplicate ticket (if any)
 * @param {boolean} props.allowCreation - Whether ticket creation is allowed
 * @param {string} props.message - Message to display
 * @param {Function} props.onViewTicket - Handler for viewing a ticket
 * @param {Function} props.onForceCreate - Handler for force creating despite duplicates
 * @param {boolean} props.isCreating - Whether creation is in progress
 * @returns {JSX.Element} Duplicate suggestions modal
 */
const DuplicateSuggestionsModal = ({ 
  open, 
  onClose, 
  suggestions = [],
  hasBlockingDuplicate = false,
  blockingDuplicate = null,
  allowCreation = true,
  message = '',
  onViewTicket,
  onForceCreate,
  isCreating = false,
}) => {
  const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: 'numeric',
    });
  };

  const getSimilarityColor = (score) => {
    if (score >= 0.85) return '#DC2626'; // Red - high match (blocking)
    if (score >= 0.75) return '#F59E0B'; // Orange - medium match (suggestion)
    if (score >= 0.4) return '#10B981'; // Green - lower match (flexible logic)
    return '#6B7280'; // Gray - very low match
  };

  const getSimilarityLabel = (score) => {
    if (score >= 0.85) return 'High match';
    if (score >= 0.75) return 'Similar';
    if (score >= 0.4) return 'Possible match';
    return 'Low match';
  };

  const getMatchReasonDisplay = (reason, score) => {
    // Enhanced reason display for symmetrical deduplication logic
    if (!reason) {
      return getSimilarityLabel(score);
    }
    
    if (reason.includes('Exact title match')) {
      return 'Exact title match';
    }
    if (reason.includes('Exact description match')) {
      return 'Exact description match';
    }
    if (reason.includes('Similar title')) {
      return 'Similar title';
    }
    if (reason.includes('Similar description')) {
      return 'Similar description';
    }
    if (reason.includes('Partial title match')) {
      return 'Partial title match';
    }
    if (reason.includes('Partial description match')) {
      return 'Partial description match';
    }
    if (reason.includes('Same module')) {
      return 'Same module';
    }
    if (reason.includes('Created recently')) {
      return 'Recent ticket';
    }
    if (reason.includes('Content similarity')) {
      return 'Content similarity';
    }
    return reason; // Return original reason if no specific match
  };

  return (
    <Dialog 
      open={open} 
      onClose={onClose}
      maxWidth="md"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: '12px',
          maxHeight: '80vh',
          m: { xs: 2, sm: 3 },
          width: { xs: 'calc(100% - 32px)', sm: 'calc(100% - 48px)' },
        }
      }}
      scroll="paper"
    >
      <DialogTitle sx={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center',
        borderBottom: '1px solid #E5E7EB',
        pb: 2,
        px: { xs: 2, sm: 3 },
        pt: { xs: 2, sm: 2.5 },
      }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {hasBlockingDuplicate ? (
            <AlertCircle size={20} color="#DC2626" />
          ) : (
            <AlertTriangle size={20} color="#F59E0B" />
          )}
          <Typography variant="h6" sx={{ fontWeight: 600, color: hasBlockingDuplicate ? '#991B1B' : '#92400E' }}>
            {hasBlockingDuplicate ? 'Duplicate Ticket Detected' : 'Similar Tickets Found'}
          </Typography>
        </Box>
        <Button 
          onClick={onClose}
          sx={{ minWidth: 'auto', p: 0.5 }}
        >
          <X size={20} color="#6B7280" />
        </Button>
      </DialogTitle>

      <DialogContent sx={{ py: { xs: 2, sm: 3 }, px: { xs: 2, sm: 3 } }}>
        {/* Message Banner */}
        <Box sx={{ 
          mb: 3, 
          p: 2, 
          backgroundColor: hasBlockingDuplicate ? '#FEF2F2' : '#FFFBEB', 
          borderRadius: '8px',
          border: `1px solid ${hasBlockingDuplicate ? '#FECACA' : '#FDE68A'}`,
        }}>
          <Typography variant="body2" sx={{ color: hasBlockingDuplicate ? '#991B1B' : '#92400E' }}>
            {message || (hasBlockingDuplicate 
              ? 'A similar ticket already exists. Please review the existing ticket before creating a new one.'
              : 'We found some similar tickets. You can view them or continue creating a new ticket.'
            )}
          </Typography>
        </Box>

        {/* Suggestions List */}
        <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600, color: '#374151' }}>
          {suggestions.length > 0 
            ? `${suggestions.length} similar ticket${suggestions.length > 1 ? 's' : ''} found:`
            : 'No similar tickets found'
          }
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: 1.5, sm: 2 } }}>
          {suggestions.map((ticket, index) => (
            <Box 
              key={ticket.id}
              sx={{ 
                p: { xs: 2, sm: 3 }, 
                backgroundColor: index === 0 && hasBlockingDuplicate ? '#FEF2F2' : '#F9FAFB', 
                borderRadius: '8px',
                border: `1px solid ${index === 0 && hasBlockingDuplicate ? '#FECACA' : '#E5E7EB'}`,
                cursor: 'pointer',
                transition: 'all 0.2s',
                '&:hover': {
                  backgroundColor: index === 0 && hasBlockingDuplicate ? '#FEE2E2' : '#F3F4F6',
                  borderColor: '#D1D5DB',
                },
              }}
              onClick={() => onViewTicket(ticket.id)}
            >
              {/* Header Row */}
              <Box sx={{ 
                display: 'flex', 
                flexDirection: { xs: 'column', sm: 'row' },
                justifyContent: 'space-between', 
                alignItems: { xs: 'flex-start', sm: 'flex-start' }, 
                mb: 2,
                gap: { xs: 1.5, sm: 0 },
              }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 }, flexWrap: 'wrap' }}>
                  <Typography 
                    variant="caption" 
                    sx={{ 
                      color: '#6B7280', 
                      fontFamily: 'monospace',
                      fontWeight: 600,
                    }}
                  >
                    {ticket.ticket_number}
                  </Typography>
                  <StatusBadge status={ticket.status} size="small" />
                  <PriorityBadge priority={ticket.priority} size="small" />
                </Box>
                
                {/* Similarity Score */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: { xs: '100%', sm: 'auto' }, justifyContent: { xs: 'flex-start', sm: 'flex-end' } }}>
                  <Box sx={{ width: { xs: 80, sm: 60 }, flex: { xs: 1, sm: 'none' } }}>
                    <LinearProgress 
                      variant="determinate" 
                      value={ticket.similarity_score * 100}
                      sx={{
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: '#E5E7EB',
                        '& .MuiLinearProgress-bar': {
                          backgroundColor: getSimilarityColor(ticket.similarity_score),
                          borderRadius: 3,
                        },
                      }}
                    />
                  </Box>
                  <Chip 
                    label={`${Math.round(ticket.similarity_score * 100)}%`}
                    size="small"
                    sx={{
                      backgroundColor: getSimilarityColor(ticket.similarity_score) + '20',
                      color: getSimilarityColor(ticket.similarity_score),
                      fontWeight: 600,
                      fontSize: '0.7rem',
                      height: 20,
                    }}
                  />
                </Box>
              </Box>

              {/* Title */}
              <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#111827', mb: 1 }}>
                {ticket.title}
              </Typography>

              {/* Match Reason & Date */}
              <Box sx={{ display: 'flex', gap: { xs: 1, sm: 2 }, alignItems: 'center', flexWrap: 'wrap' }}>
                <Chip 
                  label={getMatchReasonDisplay(ticket.match_reason, ticket.similarity_score)}
                  size="small"
                  variant="outlined"
                  sx={{
                    borderColor: '#E5E7EB',
                    color: '#6B7280',
                    fontSize: '0.75rem',
                    height: 24,
                  }}
                />
                
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Clock size={14} color="#9CA3AF" />
                  <Typography variant="caption" sx={{ color: '#6B7280' }}>
                    Created {formatDate(ticket.created_at)}
                  </Typography>
                </Box>

                <Button
                  size="small"
                  startIcon={<ExternalLink size={14} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onViewTicket(ticket.id);
                  }}
                  sx={{
                    ml: { xs: 0, sm: 'auto' },
                    mt: { xs: 1, sm: 0 },
                    textTransform: 'none',
                    color: '#6366F1',
                    fontSize: '0.75rem',
                    width: { xs: '100%', sm: 'auto' },
                  }}
                >
                  View Ticket
                </Button>
              </Box>
            </Box>
          ))}
        </Box>
      </DialogContent>

      <DialogActions sx={{ 
        px: { xs: 2, sm: 3 }, 
        py: 2, 
        borderTop: '1px solid #E5E7EB',
        gap: 1,
        flexDirection: { xs: 'column', sm: 'row' },
        justifyContent: 'space-between',
        alignItems: { xs: 'stretch', sm: 'center' },
      }}>
        <Button
          variant="text"
          onClick={onClose}
          sx={{
            textTransform: 'none',
            color: '#6B7280',
            order: { xs: 3, sm: 1 },
            width: { xs: '100%', sm: 'auto' },
          }}
        >
          Cancel
        </Button>
        
        <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column-reverse', sm: 'row' }, width: { xs: '100%', sm: 'auto' }, order: { xs: 1, sm: 2 } }}>
          {allowCreation && (
            <Button
              variant={hasBlockingDuplicate ? 'outlined' : 'contained'}
              startIcon={<Plus size={16} />}
              onClick={onForceCreate}
              disabled={isCreating}
              sx={{
                textTransform: 'none',
                borderRadius: '8px',
                ...(hasBlockingDuplicate ? {
                  borderColor: '#E5E7EB',
                  color: '#374151',
                  '&:hover': { borderColor: '#D1D5DB', backgroundColor: '#F9FAFB' },
                } : {
                  backgroundColor: '#6366F1',
                  '&:hover': { backgroundColor: '#4F46E5' },
                }),
              }}
            >
              {isCreating ? 'Creating...' : 'Create Anyway'}
            </Button>
          )}
          
          {suggestions.length > 0 && (
            <Button
              variant={hasBlockingDuplicate ? 'contained' : 'outlined'}
              startIcon={<ExternalLink size={16} />}
              onClick={() => onViewTicket(suggestions[0]?.id)}
              sx={{
                textTransform: 'none',
                borderRadius: '8px',
                ...(hasBlockingDuplicate ? {
                  backgroundColor: '#6366F1',
                  '&:hover': { backgroundColor: '#4F46E5' },
                } : {
                  borderColor: '#6366F1',
                  color: '#6366F1',
                  '&:hover': { borderColor: '#4F46E5', backgroundColor: '#EEF2FF' },
                }),
              }}
            >
              View Top Match
            </Button>
          )}
        </Box>
      </DialogActions>
    </Dialog>
  );
};

export default DuplicateSuggestionsModal;
