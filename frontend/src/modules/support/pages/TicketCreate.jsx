import React, { useState, useCallback, useEffect } from 'react';
import {
  Box,
  Typography,
  TextField,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Card,
  CardContent,
  Alert,
  CircularProgress,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { ArrowLeft, Send, Search } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ticketService } from '../services/ticketService';
import DuplicateTicketModal from '../components/DuplicateTicketModal';
import DuplicateSuggestionsModal from '../components/DuplicateSuggestionsModal';

/**
 * TicketCreate - Form for creating new support tickets.
 * 
 * 
 * @returns {JSX.Element} Ticket creation page
 */
const TicketCreate = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  // Determine base path for navigation (support in admin vs regular)
  const basePath = location.pathname.startsWith('/admin') ? '/admin/support' : '/support';
  
  // Check for pending ticket data from duplicate check flow
  const pendingData = location.state?.pendingTicketData;
  const shouldReopenModal = location.state?.reopenDuplicateModal;
  const previousSuggestions = location.state?.duplicateSuggestions;
  const previousBlockingDuplicate = location.state?.blockingDuplicate;
  const previousHasBlockingDuplicate = location.state?.hasBlockingDuplicate;
  const previousAllowCreation = location.state?.allowCreation;
  const previousDuplicateMessage = location.state?.duplicateMessage;
  const shouldReopenLegacyModal = location.state?.reopenLegacyModal;
  const previousExistingTicket = location.state?.existingTicket;
  
  const [formData, setFormData] = useState({
    title: pendingData?.title || '',
    description: pendingData?.description || '',
    priority: pendingData?.priority || 'MEDIUM',
    due_date: pendingData?.due_date || null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [titleError, setTitleError] = useState(null);
  const [descriptionError, setDescriptionError] = useState(null);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [existingTicket, setExistingTicket] = useState(null);
  const [isForceCreating, setIsForceCreating] = useState(false);
  
  // Enhanced duplicate suggestions state
  const [suggestionsModalOpen, setSuggestionsModalOpen] = useState(false);
  const [duplicateSuggestions, setDuplicateSuggestions] = useState([]);
  const [hasBlockingDuplicate, setHasBlockingDuplicate] = useState(false);
  const [blockingDuplicate, setBlockingDuplicate] = useState(null);
  const [allowCreation, setAllowCreation] = useState(true);
  const [duplicateMessage, setDuplicateMessage] = useState('');
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);

  const priorities = [
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
    { value: 'CRITICAL', label: 'Critical' },
  ];

  // Handle form state restoration and modal reopening when returning from duplicate check
  useEffect(() => {
    if (pendingData) {
      setFormData({
        title: pendingData.title || '',
        description: pendingData.description || '',
        priority: pendingData.priority || 'MEDIUM',
        due_date: pendingData.due_date || null,
      });
    }
    
    // Auto-reopen duplicate suggestions modal if returning from ticket view
    if (shouldReopenModal && previousSuggestions) {
      setDuplicateSuggestions(previousSuggestions);
      setHasBlockingDuplicate(previousHasBlockingDuplicate || false);
      setBlockingDuplicate(previousBlockingDuplicate || null);
      setAllowCreation(previousAllowCreation !== undefined ? previousAllowCreation : true);
      setDuplicateMessage(previousDuplicateMessage || '');
      setSuggestionsModalOpen(true);
      
      // Clear the state to prevent reopening on refresh
      navigate(location.pathname, { 
        replace: true, 
        state: { 
          pendingTicketData: pendingData 
        } 
      });
    }
    
    // Auto-reopen legacy duplicate modal if returning from ticket view
    if (shouldReopenLegacyModal && previousExistingTicket) {
      setExistingTicket(previousExistingTicket);
      setDuplicateModalOpen(true);
      
      // Clear the state to prevent reopening on refresh
      navigate(location.pathname, { 
        replace: true, 
        state: { 
          pendingTicketData: pendingData 
        } 
      });
    }
  }, [pendingData, shouldReopenModal, previousSuggestions, previousHasBlockingDuplicate, 
      previousBlockingDuplicate, previousAllowCreation, previousDuplicateMessage, 
      shouldReopenLegacyModal, previousExistingTicket, navigate, location.pathname]);

  const handleChange = (field) => (event) => {
    const value = event.target.value;
    setFormData((prev) => ({ ...prev, [field]: value }));

    if (field === 'title') {
      if (value.length > 200) {
        setTitleError('Title must be 200 characters or less');
      } else {
        setTitleError(null);
      }
    }

    if (field === 'description') {
      if (value.length > 10000) {
        setDescriptionError('Description must be 10,000 characters or less');
      } else {
        setDescriptionError(null);
      }
    }
  };

  const validateForm = () => {
    let isValid = true;

    if (!formData.title.trim()) {
      setTitleError('Title is required');
      isValid = false;
    } else if (formData.title.length > 200) {
      setTitleError('Title must be 200 characters or less');
      isValid = false;
    }

    if (!formData.description.trim()) {
      setDescriptionError('Description is required');
      isValid = false;
    } else if (formData.description.length > 10000) {
      setDescriptionError('Description must be 10,000 characters or less');
      isValid = false;
    }

    return isValid;
  };

  /**
   * Check for duplicates before submission using enhanced API.
   * Shows suggestions modal if similar tickets found.
   */
  const checkDuplicatesBeforeSubmit = useCallback(async () => {
    if (!validateForm()) {
      return;
    }

    setIsCheckingDuplicates(true);
    setError(null);

    try {
      const result = await ticketService.checkDuplicates({
        title: formData.title.trim(),
        description: formData.description.trim(),
        priority: formData.priority,
      });

      if (result.suggestions && result.suggestions.length > 0) {
        // Show enhanced suggestions modal with improved deduplication logic
        setDuplicateSuggestions(result.suggestions);
        setHasBlockingDuplicate(result.has_blocking_duplicate);
        setBlockingDuplicate(result.blocking_duplicate);
        setAllowCreation(result.allow_creation);
        setDuplicateMessage(result.message);
        setSuggestionsModalOpen(true);
      } else {
        // No duplicates found, proceed with creation
        // Use force_create=true since we already performed enhanced duplicate check
        await handleSubmit(null, true);
      }
    } catch (err) {
      // If duplicate check fails, fall back to direct submission
      await handleSubmit(null, false);
    } finally {
      setIsCheckingDuplicates(false);
    }
  }, [formData]);

  const handleSubmit = async (event, forceCreate = false) => {
    if (event) event.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await ticketService.createTicket({
        title: formData.title.trim(),
        description: formData.description.trim(),
        priority: formData.priority,
        due_date: formData.due_date ? formData.due_date.toISOString() : null,
        force_create: forceCreate,
      });

      if (response.is_duplicate && !forceCreate) {
        // Show duplicate modal instead of navigating (fallback)
        setExistingTicket(response.existing_ticket);
        setDuplicateModalOpen(true);
      } else {
        navigate(`${basePath}/tickets/${response.ticket_id || response.ticket?.id}`);
      }
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to create ticket');
    } finally {
      setIsSubmitting(false);
      setIsForceCreating(false);
    }
  };

  const handleViewExisting = () => {
    setDuplicateModalOpen(false);
    if (existingTicket?.id) {
      navigate(`${basePath}/tickets/${existingTicket.id}`, {
        state: { 
          fromDuplicateCheck: true, 
          returnPath: `${basePath}/tickets/new`,
          pendingTicketData: {
            title: formData.title,
            description: formData.description,
            priority: formData.priority,
            due_date: formData.due_date,
          },
          // Pass legacy modal state for restoration
          existingTicket: existingTicket,
        }
      });
    }
  };

  const handleForceCreate = async () => {
    setIsForceCreating(true);
    setDuplicateModalOpen(false);
    setSuggestionsModalOpen(false);
    await handleSubmit(null, true);
  };

  const handleViewSuggestion = (ticketId) => {
    setSuggestionsModalOpen(false);
    if (ticketId) {
      navigate(`${basePath}/tickets/${ticketId}`, {
        state: { 
          fromDuplicateCheck: true, 
          returnPath: `${basePath}/tickets/new`,
          pendingTicketData: {
            title: formData.title,
            description: formData.description,
            priority: formData.priority,
            due_date: formData.due_date,
          },
          // Pass duplicate suggestions state for restoration
          duplicateSuggestions: duplicateSuggestions,
          hasBlockingDuplicate: hasBlockingDuplicate,
          blockingDuplicate: blockingDuplicate,
          allowCreation: allowCreation,
          duplicateMessage: duplicateMessage,
        }
      });
    }
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    // Use enhanced duplicate check before submission
    checkDuplicatesBeforeSubmit();
  };

  const handleCancel = () => {
    navigate(basePath);
  };

  return (
    // ✅ Outer wrapper: fills the viewport height and enables vertical scrolling
    <Box
      sx={{
        height: '100vh',
        overflowY: 'auto',
        backgroundColor: '#F9FAFB',
        // Custom scrollbar styling
        '&::-webkit-scrollbar': {
          width: '6px',
        },
        '&::-webkit-scrollbar-track': {
          background: 'transparent',
        },
        '&::-webkit-scrollbar-thumb': {
          background: '#D1D5DB',
          borderRadius: '3px',
        },
        '&::-webkit-scrollbar-thumb:hover': {
          background: '#9CA3AF',
        },
      }}
    >
      {/* Inner content with padding */}
      <Box sx={{ p: { xs: 2, sm: 3, md: 4 }, pb: { xs: 8, sm: 10 } }}>
        {/* Header */}
        <Box sx={{ mb: 3 }}>
          <Box sx={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'space-between',
            position: 'relative',
          }}>
            <Button
              variant="contained"
              startIcon={<ArrowLeft size={16} />}
              onClick={handleCancel}
              sx={{
                textTransform: 'none',
                backgroundColor: '#6366F1',
                color: '#FFFFFF',
                fontWeight: 700,
                px: 2,
                py: 1,
                minWidth: 'auto',
                borderRadius: '6px',
                '&:hover': { backgroundColor: '#4F46E5' },
              }}
            >
              Back
            </Button>
            <Typography 
              variant="h5" 
              sx={{ 
                fontWeight: 600, 
                color: '#111827', 
                fontSize: { xs: '1.25rem', sm: '1.5rem' },
                position: 'absolute',
                left: '50%',
                transform: 'translateX(-50%)',
              }}
            >
              Create New Ticket
            </Typography>
            <Box sx={{ width: '80px' }} />
          </Box>
        </Box>

        {/* Form Card */}
        <Card
          sx={{
            borderRadius: '8px',
            border: '1px solid #E5E7EB',
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
            backgroundColor: '#FFFFFF',
          }}
        >
          <CardContent sx={{ p: { xs: 2, sm: 3, md: 4 } }}>
            {/* Error Alert */}
            {error && (
              <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
                {error}
              </Alert>
            )}

            <form onSubmit={handleFormSubmit}>
              {/* Title */}
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600, color: '#374151' }}>
                  Title <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Typography variant="caption" sx={{ mb: 1, color: '#6B7280', display: 'block' }}>
                  Tip: Exact or similar titles and descriptions will be checked for duplicates
                </Typography>
                <TextField
                  fullWidth
                  placeholder="Brief summary of the issue"
                  value={formData.title}
                  onChange={handleChange('title')}
                  error={!!titleError}
                  helperText={titleError || `${formData.title.length}/200 characters`}
                  required
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                    },
                  }}
                />
              </Box>

              {/* Description */}
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600, color: '#374151' }}>
                  Description <span style={{ color: '#DC2626' }}>*</span>
                </Typography>
                <Typography variant="caption" sx={{ mb: 1, color: '#6B7280', display: 'block' }}>
                  Tip: Detailed descriptions help identify similar tickets more accurately
                </Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={8}
                  placeholder="Detailed description of the issue, including steps to reproduce if applicable"
                  value={formData.description}
                  onChange={handleChange('description')}
                  error={!!descriptionError}
                  helperText={descriptionError || `${formData.description.length}/10,000 characters`}
                  required
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                    },
                  }}
                />
              </Box>

              {/* Priority */}
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600, color: '#374151' }}>
                  Priority
                </Typography>
                <FormControl fullWidth>
                  <Select
                    value={formData.priority}
                    onChange={handleChange('priority')}
                    displayEmpty
                    sx={{
                      borderRadius: '6px',
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    {priorities.map((p) => (
                      <MenuItem key={p.value} value={p.value}>
                        {p.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>

              {/* Due Date */}
              <Box sx={{ mb: 3 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600, color: '#374151' }}>
                  Due Date
                </Typography>
                <LocalizationProvider dateAdapter={AdapterDateFns}>
                  <DatePicker
                    value={formData.due_date}
                    onChange={(newValue) => setFormData((prev) => ({ ...prev, due_date: newValue }))}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        placeholder: 'Select due date',
                        sx: {
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '6px',
                            backgroundColor: '#FFFFFF',
                          },
                        },
                      },
                    }}
                    minDate={new Date()}
                  />
                </LocalizationProvider>
              </Box>

              {/* Actions */}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, pt: 2, borderTop: '1px solid #E5E7EB' }}>
                <Button
                  variant="text"
                  onClick={handleCancel}
                  disabled={isSubmitting}
                  sx={{
                    textTransform: 'none',
                    borderRadius: '6px',
                    color: '#6B7280',
                    fontWeight: 500,
                    px: 3,
                    '&:hover': { backgroundColor: '#F3F4F6' },
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={isSubmitting || isCheckingDuplicates}
                  endIcon={isSubmitting || isCheckingDuplicates ? <CircularProgress size={16} color="inherit" /> : <Send size={16} />}
                  sx={{
                    textTransform: 'none',
                    borderRadius: '6px',
                    backgroundColor: '#6366F1',
                    fontWeight: 500,
                    px: 3,
                    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
                    '&:hover': { backgroundColor: '#4F46E5', boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)' },
                  }}
                >
                  {isCheckingDuplicates ? 'Checking...' : isSubmitting ? 'Creating...' : 'Create Ticket'}
                </Button>
              </Box>
            </form>
          </CardContent>
        </Card>
      </Box>

      {/* Legacy Duplicate Ticket Modal (fallback) */}
      <DuplicateTicketModal
        open={duplicateModalOpen}
        onClose={() => setDuplicateModalOpen(false)}
        existingTicket={existingTicket}
        onViewExisting={handleViewExisting}
        onForceCreate={handleForceCreate}
        isManualTicket={true}
        isCreating={isForceCreating}
      />

      {/* Enhanced Duplicate Suggestions Modal */}
      <DuplicateSuggestionsModal
        open={suggestionsModalOpen}
        onClose={() => setSuggestionsModalOpen(false)}
        suggestions={duplicateSuggestions}
        hasBlockingDuplicate={hasBlockingDuplicate}
        blockingDuplicate={blockingDuplicate}
        allowCreation={allowCreation}
        message={duplicateMessage}
        onViewTicket={handleViewSuggestion}
        onForceCreate={handleForceCreate}
        isCreating={isForceCreating}
      />
    </Box>
  );
};

export default TicketCreate;