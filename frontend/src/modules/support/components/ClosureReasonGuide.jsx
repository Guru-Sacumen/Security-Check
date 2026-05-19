/**
 * ClosureReasonGuide Component
 * 
 * Provides guidance and help text for ticket closure reasons to promote
 * status-based closure over deletion, following industry best practices.
 */
import React, { useState } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Chip,
  Tooltip,
  IconButton,
  Collapse,
  Alert,
} from '@mui/material';
import {
  HelpCircle,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  AlertTriangle,
  Info,
} from 'lucide-react';

/**
 * Closure reason configurations with guidance
 */
const CLOSURE_REASONS = {
  RESOLVED: {
    value: 'resolved',
    label: 'Resolved',
    description: 'Issue has been successfully fixed or completed',
    useCase: 'Use when the original problem has been solved',
    examples: [
      'Bug fixed and verified',
      'Feature implemented successfully',
      'User requirement fulfilled',
      'Problem resolved permanently'
    ],
    color: '#059669',
    bgColor: '#D1FAE5',
    icon: CheckCircle,
    priority: 1
  },
  NOT_REPRODUCIBLE: {
    value: 'not_reproducible',
    label: 'Not Reproducible',
    description: 'Issue could not be reproduced or verified',
    useCase: 'Use when the issue cannot be duplicated under any circumstances',
    examples: [
      'Unable to reproduce the reported behavior',
      'Issue occurs only in unique, non-reproducible conditions',
      'Environment-specific issue not accessible',
      'Insufficient information to reproduce'
    ],
    color: '#D97706',
    bgColor: '#FEF3C7',
    icon: AlertTriangle,
    priority: 4
  },
  DUPLICATE: {
    value: 'duplicate',
    label: 'Duplicate',
    description: 'This ticket duplicates an existing issue',
    useCase: 'Use when another ticket already addresses the same problem',
    examples: [
      'Same issue already reported in ticket #123',
      'Duplicate of existing feature request',
      'Already being tracked in another ticket',
      'Identical problem already documented'
    ],
    color: '#7C3AED',
    bgColor: '#EDE9FE',
    icon: Info,
    priority: 2
  },
  OUT_OF_SCOPE: {
    value: 'out_of_scope',
    label: 'Out of Scope',
    description: 'Issue falls outside the current project scope',
    useCase: 'Use when the request is not within project boundaries',
    examples: [
      'Feature belongs to different product',
      'Issue requires external system changes',
      'Outside current sprint/project scope',
      'Requires third-party vendor involvement'
    ],
    color: '#6B7280',
    bgColor: '#F3F4F6',
    icon: AlertTriangle,
    priority: 5
  },
  USER_CANCELLED: {
    value: 'user_cancelled',
    label: 'User Cancelled',
    description: 'Request cancelled by the original requester',
    useCase: 'Use when user no longer needs this issue resolved',
    examples: [
      'User found alternative solution',
      'No longer requires this feature',
      'Issue resolved by other means',
      'User withdrew request'
    ],
    color: '#0891B2',
    bgColor: '#E0F2FE',
    icon: CheckCircle,
    priority: 3
  },
  WONT_FIX: {
    value: 'wont_fix',
    label: 'Won\'t Fix',
    description: 'Issue acknowledged but will not be fixed',
    useCase: 'Use when issue is valid but fixing is not feasible',
    examples: [
      'Fix would require complete system redesign',
      'Issue affects legacy system being deprecated',
      'Cost of fix exceeds benefit',
      'Technical limitation cannot be overcome'
    ],
    color: '#DC2626',
    bgColor: '#FEE2E2',
    icon: AlertTriangle,
    priority: 6
  },
  DEFERRED: {
    value: 'deferred',
    label: 'Deferred',
    description: 'Issue postponed to future release/sprint',
    useCase: 'Use when issue is valid but not currently prioritized',
    examples: [
      'Low priority for current release',
      'Requires more research before implementation',
      'Deferred to next quarter',
      'Awaiting resource availability'
    ],
    color: '#EA580C',
    bgColor: '#FED7AA',
    icon: Info,
    priority: 7
  }
};

/**
 * ClosureReasonGuide Component
 * 
 * @param {Object} props - Component props
 * @param {string} props.selectedReason - Currently selected closure reason
 * @param {Function} props.onReasonSelect - Callback when reason is selected
 * @param {Object} props.ticket - Ticket object for context-aware recommendations
 * @param {boolean} props.compact - Show compact version for inline use
 */
const ClosureReasonGuide = ({
  selectedReason,
  onReasonSelect,
  ticket,
  compact = false
}) => {
  const [expandedReason, setExpandedReason] = useState(null);
  const [showRecommendation, setShowRecommendation] = useState(true);

  /**
   * Get recommended closure reason based on ticket context
   */
  const getRecommendedReason = (ticketData) => {
    if (!ticketData) return null;

    const title = (ticketData.title || '').toLowerCase();
    const description = (ticketData.description || '').toLowerCase();

    if (title.includes('duplicate') || description.includes('duplicate')) {
      return 'DUPLICATE';
    }
    
    if (title.includes('cancel') || description.includes('cancel')) {
      return 'USER_CANCELLED';
    }
    
    if (ticketData.priority === 'LOW' && title.includes('enhancement')) {
      return 'DEFERRED';
    }
    
    return 'RESOLVED';
  };

  /**
   * Validate closure reason selection
   */
  const validateClosureReason = (reason, notes) => {
    const reasonData = CLOSURE_REASONS[reason.toUpperCase()];
    if (!reasonData) return false;
    
    const reasonsRequiringNotes = ['NOT_REPRODUCIBLE', 'OUT_OF_SCOPE', 'WONT_FIX'];
    if (reasonsRequiringNotes.includes(reason) && (!notes || notes.trim().length < 10)) {
      return {
        valid: false,
        message: `Please provide detailed notes explaining why this ticket is being marked as "${reasonData.label}"`
      };
    }
    
    return { valid: true };
  };

  const recommendedReason = getRecommendedReason(ticket);
  const sortedReasons = Object.values(CLOSURE_REASONS).sort((a, b) => a.priority - b.priority);

  /**
   * Compact version for inline use
   */
  if (compact) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#374151' }}>
          Closure Reason
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {sortedReasons.map((reason) => (
            <Chip
              key={reason.value}
              label={reason.label}
              onClick={() => onReasonSelect?.(reason.value)}
              variant={selectedReason === reason.value ? 'filled' : 'outlined'}
              size="small"
              sx={{
                backgroundColor: selectedReason === reason.value ? reason.bgColor : 'transparent',
                borderColor: reason.color,
                color: selectedReason === reason.value ? reason.color : reason.color,
                fontWeight: selectedReason === reason.value ? 600 : 400,
                '&:hover': {
                  backgroundColor: reason.bgColor,
                }
              }}
            />
          ))}
        </Box>
        {recommendedReason && recommendedReason !== selectedReason && showRecommendation && (
          <Alert 
            severity="info" 
            sx={{ mt: 1 }}
            action={
              <IconButton size="small" onClick={() => setShowRecommendation(false)}>
                ×
              </IconButton>
            }
          >
            <Typography variant="caption">
              Recommended: <strong>{CLOSURE_REASONS[recommendedReason].label}</strong>
            </Typography>
          </Alert>
        )}
      </Box>
    );
  }

  /**
   * Full version with detailed guidance
   */
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="h6" sx={{ fontWeight: 600, color: '#111827' }}>
          Choose Closure Reason
        </Typography>
        <Tooltip title="Select the most appropriate reason for closing this ticket. This maintains audit trail and helps with analytics.">
          <HelpCircle size={16} style={{ color: '#6B7280' }} />
        </Tooltip>
      </Box>

      {/* Recommendation */}
      {recommendedReason && recommendedReason !== selectedReason && showRecommendation && (
        <Alert 
          severity="info" 
          sx={{ mb: 1 }}
          action={
            <IconButton size="small" onClick={() => setShowRecommendation(false)}>
              ×
            </IconButton>
          }
        >
          <Typography variant="body2">
            Based on the ticket content, we recommend: <strong>{CLOSURE_REASONS[recommendedReason].label}</strong>
          </Typography>
        </Alert>
      )}

      {/* Closure Reasons Grid */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        {sortedReasons.map((reason) => {
          const Icon = reason.icon;
          const isExpanded = expandedReason === reason.value;
          const isSelected = selectedReason === reason.value;
          const isRecommended = recommendedReason === reason.value;

          return (
            <Card
              key={reason.value}
              sx={{
                cursor: 'pointer',
                border: isSelected ? `2px solid ${reason.color}` : '1px solid #E5E7EB',
                backgroundColor: isSelected ? reason.bgColor : '#FFFFFF',
                '&:hover': {
                  backgroundColor: isSelected ? reason.bgColor : '#F9FAFB',
                  borderColor: reason.color,
                },
                position: 'relative'
              }}
              onClick={() => onReasonSelect?.(reason.value)}
            >
              <CardContent sx={{ p: 2 }}>
                {/* Header */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                  <Icon size={16} style={{ color: reason.color }} />
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#111827' }}>
                    {reason.label}
                  </Typography>
                  {isRecommended && (
                    <Chip
                      label="Recommended"
                      size="small"
                      sx={{
                        backgroundColor: '#EBF5FF',
                        color: '#1E40AF',
                        fontSize: '0.7rem',
                        height: 20
                      }}
                    />
                  )}
                </Box>

                {/* Description */}
                <Typography variant="body2" sx={{ color: '#6B7280', fontSize: '0.875rem', mb: 1 }}>
                  {reason.description}
                </Typography>

                {/* Expand/Collapse Button */}
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <IconButton size="small" onClick={(e) => {
                    e.stopPropagation();
                    setExpandedReason(isExpanded ? null : reason.value);
                  }}>
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </IconButton>
                </Box>

                {/* Expanded Details */}
                <Collapse in={isExpanded}>
                  <Box sx={{ mt: 2, pt: 2, borderTop: '1px solid #E5E7EB' }}>
                    <Typography variant="caption" sx={{ color: '#059669', fontWeight: 600, display: 'block', mb: 1 }}>
                      When to use:
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#6B7280', display: 'block', mb: 2 }}>
                      {reason.useCase}
                    </Typography>
                    
                    <Typography variant="caption" sx={{ color: '#059669', fontWeight: 600, display: 'block', mb: 1 }}>
                      Examples:
                    </Typography>
                    <Box component="ul" sx={{ m: 0, pl: 2 }}>
                      {reason.examples.map((example, index) => (
                        <Typography
                          key={index}
                          component="li"
                          variant="caption"
                          sx={{ color: '#6B7280', mb: 0.5 }}
                        >
                          {example}
                        </Typography>
                      ))}
                    </Box>
                  </Box>
                </Collapse>
              </CardContent>
            </Card>
          );
        })}
      </Box>

      {/* Best Practices Note */}
      <Alert severity="success" sx={{ mt: 2 }}>
        <Typography variant="body2">
          <strong>Best Practice:</strong> Closing tickets with specific reasons maintains audit trail 
          and provides better analytics than deletion. All closed tickets remain searchable and can be 
          reopened if needed.
        </Typography>
      </Alert>
    </Box>
  );
};

export default ClosureReasonGuide;
