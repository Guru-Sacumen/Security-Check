import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  Divider,
  CircularProgress,
  Alert,
  Avatar,
  Chip,
  Tabs,
  Tab,
  TextField,
  Select,
  MenuItem,
  FormControl,
  IconButton,
  Tooltip,
  Snackbar,
  Menu,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import {
  ArrowLeft,
  MessageSquare,
  Paperclip,
  Activity,
  ChevronDown,
  Edit2,
  Check,
  X,
} from 'lucide-react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import CommentThread from '../components/CommentThread';
import FileAttachmentList from '../components/FileAttachmentList';
import TicketActivityTimeline from '../components/TicketActivityTimeline';
import ClosureReasonGuide from '../components/ClosureReasonGuide';
import { ticketService } from '../services/ticketService';
import { commentService } from '../services/commentService';
import { attachmentService } from '../services/attachmentService';
import { activityService } from '../services/activityService';
import { useAuth } from '../../../common/hooks/useAuth';
import useNotifications from '@/common/hooks/useNotifications';
import { logError } from '../../../common/utils/errorHandler';

const TicketDetail = () => {
  const { ticketId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { forceRefresh } = useNotifications();
  
  // Determine base path for navigation (support in admin vs regular)
  const basePath = location.pathname.startsWith('/admin') ? '/admin/support' : '/support';

  const fromDuplicateCheck = location.state?.fromDuplicateCheck;
  const returnPath = location.state?.returnPath;
  const pendingTicketData = location.state?.pendingTicketData;
  const duplicateSuggestions = location.state?.duplicateSuggestions;
  const hasBlockingDuplicate = location.state?.hasBlockingDuplicate;
  const blockingDuplicate = location.state?.blockingDuplicate;
  const allowCreation = location.state?.allowCreation;
  const duplicateMessage = location.state?.duplicateMessage;
  const existingTicket = location.state?.existingTicket;

  const [ticket, setTicket] = useState(null);
  const [comments, setComments] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(0);
  const [activityPage, setActivityPage] = useState(1);
  const [hasMoreActivity, setHasMoreActivity] = useState(false);

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [assignees, setAssignees] = useState([]);
  const [assigneeMenuAnchor, setAssigneeMenuAnchor] = useState(null);

  // Closure dialog state
  const [closureDialogOpen, setClosureDialogOpen] = useState(false);
  const [selectedClosureReason, setSelectedClosureReason] = useState('');
  const [closureNotes, setClosureNotes] = useState('');
  const [isClosing, setIsClosing] = useState(false);

  const currentUserId = user?.id || '';
  const isSuperAdmin = user?.superadmin === true;
  const userRole = user?.role || '';
  const isAdmin = userRole === 'admin';
  const isTicketCreator =
    ticket?.created_by === currentUserId ||
    ticket?.created_by_user_id === currentUserId ||
    String(ticket?.created_by) === String(currentUserId) ||
    String(ticket?.created_by_user_id) === String(currentUserId);
  const isTicketClosed = ticket?.status === 'Closed' || ticket?.status_category === 'CLOSED';

  const canEdit = !isSuperAdmin && (isAdmin || isTicketCreator);
  const canChangeStatus = isSuperAdmin && !isTicketClosed;
  const canChangePriority = !isSuperAdmin && (isAdmin || isTicketCreator) && !isTicketClosed;

  const fetchTicket = async () => {
    try {
      const data = await ticketService.getTicket(ticketId);
      setTicket(data);
    } catch (err) {
      logError('TicketDetail.fetchTicket', err);
      setError(err.message || 'Failed to load ticket');
    }
  };

  const fetchComments = async () => {
    try {
      const data = await commentService.getComments(ticketId);
      setComments(data.comments || data || []);
    } catch (err) {
      logError('TicketDetail.fetchComments', err);
    }
  };

  const fetchAttachments = async () => {
    try {
      const data = await attachmentService.getAttachments(ticketId);
      setAttachments(data.attachments || data || []);
    } catch (err) {
      logError('TicketDetail.fetchAttachments', err);
    }
  };

  const fetchActivity = async (page = 1) => {
    try {
      const data = await activityService.getActivity(ticketId, { page, page_size: 20 });
      if (page === 1) {
        setActivity(data.events || []);
      } else {
        setActivity((prev) => [...prev, ...(data.events || [])]);
      }
      setHasMoreActivity(data.has_more || false);
      setActivityPage(page);
    } catch (err) {
      logError('TicketDetail.fetchActivity', err);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      setIsLoading(true);
      await fetchTicket();
      await Promise.all([fetchComments(), fetchAttachments(), fetchActivity()]);
      setIsLoading(false);
    };
    loadData();
  }, [ticketId, user]);

  const handleAddComment = async (commentData) => {
    try {
      await commentService.createComment(ticketId, commentData);
      await fetchComments();
      await fetchActivity();
    } catch (err) {
      logError('TicketDetail.handleAddComment', err);
      setSnackbar({ open: true, message: 'Failed to add comment', severity: 'error' });
    }
  };

  const handleEditComment = async (commentId, updateData) => {
    try {
      await commentService.updateComment(ticketId, commentId, updateData);
      await fetchComments();
    } catch (err) {
      logError('TicketDetail.handleEditComment', err);
      setSnackbar({ open: true, message: 'Failed to edit comment', severity: 'error' });
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await commentService.deleteComment(ticketId, commentId);
      await fetchComments();
      await fetchActivity();
    } catch (err) {
      logError('TicketDetail.handleDeleteComment', err);
      setSnackbar({ open: true, message: 'Failed to delete comment', severity: 'error' });
    }
  };

  const handleUploadAttachment = async (file, onProgress) => {
    await attachmentService.uploadAttachment(ticketId, file, onProgress);
    await fetchAttachments();
    await fetchActivity();
  };

  const handleDownloadAttachment = async (attachmentId) => {
    try {
      const { blob, filename } = await attachmentService.downloadAttachment(attachmentId);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      logError('TicketDetail.handleDownloadAttachment', err);
      setSnackbar({ open: true, message: 'Failed to download attachment', severity: 'error' });
    }
  };

  const handleDeleteAttachment = async (attachmentId) => {
    try {
      await attachmentService.deleteAttachment(ticketId, attachmentId);
      await fetchAttachments();
      await fetchActivity();
    } catch (err) {
      logError('TicketDetail.handleDeleteAttachment', err);
      setSnackbar({ open: true, message: 'Failed to delete attachment', severity: 'error' });
    }
  };

  const handleLoadMoreActivity = () => fetchActivity(activityPage + 1);

  const handleStartEditTitle = () => {
    if (!canEdit) return;
    setEditTitle(ticket.title);
    setIsEditingTitle(true);
  };

  const handleStartEditDescription = () => {
    if (!canEdit) return;
    setEditDescription(ticket.description || '');
    setIsEditingDescription(true);
  };

  const handleCancelEditTitle = () => { setIsEditingTitle(false); setEditTitle(''); };
  const handleCancelEditDescription = () => { setIsEditingDescription(false); setEditDescription(''); };

  const handleSaveTitle = async () => {
    if (!editTitle.trim()) { setSnackbar({ open: true, message: 'Title cannot be empty', severity: 'error' }); return; }
    setIsSaving(true);
    try {
      await ticketService.updateTicket(ticketId, { title: editTitle.trim() });
      await fetchTicket();
      await fetchActivity();
      await forceRefresh(); // Trigger notification refresh after title update
      setIsEditingTitle(false);
      setSnackbar({ open: true, message: 'Title updated successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handleSaveTitle', err);
      setSnackbar({ open: true, message: err.message || 'Failed to update title', severity: 'error' });
    } finally { setIsSaving(false); }
  };

  const handleSaveDescription = async () => {
    setIsSaving(true);
    try {
      await ticketService.updateTicket(ticketId, { description: editDescription.trim() });
      await fetchTicket();
      await fetchActivity();
      await forceRefresh(); // Trigger notification refresh after description update
      setIsEditingDescription(false);
      setSnackbar({ open: true, message: 'Description updated successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handleSaveDescription', err);
      setSnackbar({ open: true, message: err.message || 'Failed to update description', severity: 'error' });
    } finally { setIsSaving(false); }
  };

  const handleCloseTicket = () => {
    setClosureDialogOpen(true);
    setSelectedClosureReason('');
    setClosureNotes('');
  };

  const handleCloseDialog = () => {
    setClosureDialogOpen(false);
    setSelectedClosureReason('');
    setClosureNotes('');
  };

  const handleClosureReasonSelect = (reason) => {
    setSelectedClosureReason(reason);
  };

  const handleConfirmClose = async () => {
    if (!selectedClosureReason) {
      setSnackbar({ open: true, message: 'Please select a closure reason', severity: 'error' });
      return;
    }

    // Validate closure reason
    const reasonsRequiringNotes = ['not_reproducible', 'out_of_scope', 'wont_fix'];
    if (reasonsRequiringNotes.includes(selectedClosureReason) && (!closureNotes || closureNotes.trim().length < 10)) {
      setSnackbar({ 
        open: true, 
        message: 'Please provide detailed notes explaining why this ticket is being closed with this reason', 
        severity: 'error' 
      });
      return;
    }

    setIsClosing(true);
    try {
      await ticketService.closeTicket(ticketId, {
        closure_reason: selectedClosureReason,
        closure_notes: closureNotes.trim() || null
      });
      
      await fetchTicket();
      await fetchActivity();
      await forceRefresh(); // Trigger notification refresh after closure
      
      handleCloseDialog();
      setSnackbar({ open: true, message: 'Ticket closed successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handleConfirmClose', err);
      setSnackbar({ open: true, message: err.message || 'Failed to close ticket', severity: 'error' });
    } finally {
      setIsClosing(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (!canChangeStatus) return;
    setIsSaving(true);
    try {
      await ticketService.changeStatus(ticketId, newStatus);
      await fetchTicket();
      await fetchActivity();
      await forceRefresh(); // Trigger notification refresh after status change
      setSnackbar({ open: true, message: 'Status updated successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handleStatusChange', err);
      setSnackbar({ open: true, message: err.message || 'Failed to update status', severity: 'error' });
    } finally { setIsSaving(false); }
  };

  const handlePriorityChange = async (newPriority) => {
    if (!canChangePriority) return;
    setIsSaving(true);
    try {
      await ticketService.updateTicket(ticketId, { priority: newPriority });
      await fetchTicket();
      await fetchActivity();
      await forceRefresh(); // Trigger notification refresh after priority change
      setSnackbar({ open: true, message: 'Priority updated successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handlePriorityChange', err);
      setSnackbar({ open: true, message: err.message || 'Failed to update priority', severity: 'error' });
    } finally { setIsSaving(false); }
  };

  const fetchAssignees = async () => {
    if (!isSuperAdmin) return;
    try { const data = await ticketService.getAssignees(); setAssignees(data || []); } catch (err) { logError('TicketDetail.fetchAssignees', err); }
  };

  const handleAssigneeClick = (event) => {
    if (!isSuperAdmin) return;
    setAssigneeMenuAnchor(event.currentTarget);
    if (assignees.length === 0) fetchAssignees();
  };

  const handleAssigneeClose = () => setAssigneeMenuAnchor(null);

  const handleAssigneeChange = async (assigneeId) => {
    setAssigneeMenuAnchor(null);
    if (!isSuperAdmin) return;
    setIsSaving(true);
    try {
      await ticketService.assignTicket(ticketId, assigneeId);
      await fetchTicket(); await fetchActivity();
      setSnackbar({ open: true, message: 'Assignee updated successfully', severity: 'success' });
    } catch (err) {
      logError('TicketDetail.handleAssigneeChange', err);
      setSnackbar({ open: true, message: err.response?.data?.detail || err.message || 'Failed to update assignee', severity: 'error' });
    } finally { setIsSaving(false); }
  };

  const MODULE_DB_TO_DISPLAY = {
    pre_built_connectors: 'Pre-Built Connectors',
    lab: 'Lab',
    automated_testing: 'Automated Testing',
    agentic_monitor: 'Agentic Monitor',
    support: 'Support',
  };

  const getModuleLabel = () => {
    if (!ticket?.module_reference?.module) return null;
    return MODULE_DB_TO_DISPLAY[ticket.module_reference.module] || ticket.module_reference.module;
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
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

  const getPriorityInfo = (priority) => {
    const map = {
      CRITICAL: { color: '#DC2626' },
      HIGH: { color: '#D97706' },
      MEDIUM: { color: '#2563EB' },
      LOW: { color: '#6B7280' },
    };
    return map[priority] || map.MEDIUM;
  };

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">{error}</Alert>
        <Button onClick={() => navigate(basePath)} sx={{ mt: 2 }}>Back to Board</Button>
      </Box>
    );
  }

  if (!ticket) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="warning">Ticket not found</Alert>
        <Button onClick={() => navigate(basePath)} sx={{ mt: 2 }}>Back to Board</Button>
      </Box>
    );
  }

  const priorityInfo = getPriorityInfo(ticket.priority);

  const PRIORITY_OPTIONS = [
    { value: 'LOW',      color: '#10B981', label: 'Low' },
    { value: 'MEDIUM',   color: '#3B82F6', label: 'Medium' },
    { value: 'HIGH',     color: '#F59E0B', label: 'High' },
    { value: 'CRITICAL', color: '#EF4444', label: 'Critical' },
  ];

  return (
    /* ✅ Page-level scrollable wrapper */
    <Box
      sx={{
        height: '100vh',
        overflowY: 'auto',
        backgroundColor: '#F9FAFB',
        '&::-webkit-scrollbar': { width: '6px' },
        '&::-webkit-scrollbar-track': { background: 'transparent' },
        '&::-webkit-scrollbar-thumb': { background: '#D1D5DB', borderRadius: '3px' },
        '&::-webkit-scrollbar-thumb:hover': { background: '#9CA3AF' },
      }}
    >
      <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 }, pb: { xs: 8, sm: 10 }, maxWidth: '1440px', mx: 'auto' }}>

        {/* ── Header ── */}
        <Box
          sx={{
            mb: { xs: 2, md: 3 },
            backgroundColor: '#FFFFFF',
            border: '1px solid #E5E7EB',
            borderRadius: '8px',
            p: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Button
            variant="contained"
            startIcon={<ArrowLeft size={16} />}
            onClick={() => navigate(basePath)}
            sx={{ textTransform: 'none', backgroundColor: '#6366F1', color: '#FFFFFF', fontWeight: 700, px: 2, py: 1, minWidth: 'auto', borderRadius: '6px', '&:hover': { backgroundColor: '#4F46E5' } }}
          >
            Back
          </Button>

          <Button
            variant="outlined"
            size="small"
            onClick={() => {
              if (fromDuplicateCheck && returnPath) {
                const stateToPass = { pendingTicketData };
                if (duplicateSuggestions?.length > 0) {
                  Object.assign(stateToPass, { reopenDuplicateModal: true, duplicateSuggestions, hasBlockingDuplicate, blockingDuplicate, allowCreation, duplicateMessage });
                } else if (existingTicket) {
                  Object.assign(stateToPass, { reopenLegacyModal: true, existingTicket });
                }
                navigate(returnPath, { state: stateToPass });
              } else {
                navigate(basePath);
              }
            }}
            sx={{ textTransform: 'none', borderColor: '#6366F1', color: '#6366F1', fontWeight: 600, borderRadius: '6px', fontSize: { xs: '0.8125rem', sm: '0.875rem' }, px: { xs: 1.5, sm: 2 }, '&:hover': { backgroundColor: '#EEF2FF', borderColor: '#4F46E5' } }}
          >
            Back to Create Ticket
          </Button>
        </Box>

        {/* ✅ Single unified card — ticket body (left) + details panel (right) */}
        <Card
          sx={{
            borderRadius: '12px',
            border: '1px solid #E5E7EB',
            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', lg: 'row' } }}>

            {/* ══ LEFT: Ticket Content ══ */}
            <Box sx={{ flex: { xs: 1, lg: '1 1 65%' }, minWidth: 0, borderRight: { lg: '1px solid #E5E7EB' }, display: 'flex', flexDirection: 'column' }}>
              <CardContent sx={{ p: { xs: 2, sm: 2.5, md: 3 }, pb: '0 !important' }}>

                {/* Title */}
                {isEditingTitle ? (
                  <Box sx={{ mb: 2 }}>
                    <TextField
                      fullWidth value={editTitle} onChange={(e) => setEditTitle(e.target.value)}
                      autoFocus variant="outlined" size="small" disabled={isSaving}
                      sx={{ '& .MuiOutlinedInput-root': { fontSize: { xs: '1.125rem', sm: '1.25rem', md: '1.4rem' }, fontWeight: 600 } }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleSaveTitle(); if (e.key === 'Escape') handleCancelEditTitle(); }}
                    />
                    <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                      <IconButton size="small" onClick={handleSaveTitle} disabled={isSaving} sx={{ bgcolor: '#2563EB', color: 'white', '&:hover': { bgcolor: '#1D4ED8' } }}><Check size={16} /></IconButton>
                      <IconButton size="small" onClick={handleCancelEditTitle} disabled={isSaving} sx={{ bgcolor: '#F3F4F6', '&:hover': { bgcolor: '#E5E7EB' } }}><X size={16} /></IconButton>
                    </Box>
                  </Box>
                ) : (
                  <Box
                    sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 2, cursor: canEdit ? 'pointer' : 'default', p: 1, mx: -1, borderRadius: '4px', '&:hover': canEdit ? { backgroundColor: '#F9FAFB', '& .edit-icon': { opacity: 1 } } : {} }}
                    onClick={handleStartEditTitle}
                  >
                    <Typography variant="h6" sx={{ fontWeight: 600, color: '#111827', flex: 1, fontSize: { xs: '1rem', sm: '1.0625rem', md: '1.15rem' }, wordWrap: 'break-word' }}>
                      {ticket.title}
                    </Typography>
                    {canEdit && <Tooltip title="Click to edit"><Edit2 size={16} className="edit-icon" style={{ opacity: 0.5, color: '#6B7280', marginTop: 4, transition: 'opacity 0.2s' }} /></Tooltip>}
                  </Box>
                )}

                <Divider sx={{ my: 2 }} />

                {/* Description */}
                <Typography variant="subtitle2" sx={{ color: '#6B7280', mb: 1, fontWeight: 500, fontSize: { xs: '0.8125rem', sm: '0.875rem' } }}>
                  Description
                </Typography>
                {isEditingDescription ? (
                  <Box sx={{ mb: 2 }}>
                    <TextField
                      fullWidth multiline rows={6} value={editDescription} onChange={(e) => setEditDescription(e.target.value)}
                      autoFocus variant="outlined" disabled={isSaving} placeholder="Add a description..."
                      sx={{ '& .MuiOutlinedInput-root': { fontSize: { xs: '0.875rem', sm: '0.9375rem' } } }}
                    />
                    <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                      <IconButton size="small" onClick={handleSaveDescription} disabled={isSaving} sx={{ bgcolor: '#2563EB', color: 'white', '&:hover': { bgcolor: '#1D4ED8' } }}><Check size={16} /></IconButton>
                      <IconButton size="small" onClick={handleCancelEditDescription} disabled={isSaving} sx={{ bgcolor: '#F3F4F6', '&:hover': { bgcolor: '#E5E7EB' } }}><X size={16} /></IconButton>
                    </Box>
                  </Box>
                ) : (
                  <Box
                    sx={{ cursor: canEdit ? 'pointer' : 'default', p: 1.5, mx: -1.5, borderRadius: '4px', minHeight: '80px', mb: 2, '&:hover': canEdit ? { backgroundColor: '#F9FAFB', '& .edit-icon': { opacity: 1 } } : {} }}
                    onClick={handleStartEditDescription}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                      <Typography variant="body1" sx={{ color: ticket.description ? '#4B5563' : '#9CA3AF', lineHeight: 1.7, whiteSpace: 'pre-wrap', flex: 1, fontSize: { xs: '0.875rem', sm: '0.9375rem' }, wordWrap: 'break-word' }}>
                        {ticket.description || 'Click to add a description...'}
                      </Typography>
                      {canEdit && <Tooltip title="Click to edit"><Edit2 size={16} className="edit-icon" style={{ opacity: 0.5, color: '#6B7280', transition: 'opacity 0.2s' }} /></Tooltip>}
                    </Box>
                  </Box>
                )}
              </CardContent>

              {/* Tabs */}
              <Divider />
              <Tabs
                value={activeTab} onChange={(e, v) => setActiveTab(v)} variant="scrollable" scrollButtons="auto"
                sx={{
                  borderBottom: '1px solid #E5E7EB', px: { xs: 1, sm: 2 },
                  '& .MuiTab-root': { textTransform: 'none', fontWeight: 500, minHeight: { xs: 44, sm: 48 }, fontSize: { xs: '0.8125rem', sm: '0.875rem' }, color: '#6B7280', px: { xs: 1, sm: 2 }, '&.Mui-selected': { color: '#2563EB' } },
                  '& .MuiTabs-indicator': { backgroundColor: '#2563EB' },
                }}
              >
                <Tab icon={<MessageSquare size={16} />} iconPosition="start" label={`Comments (${comments.length})`} sx={{ gap: 1 }} />
                <Tab icon={<Paperclip size={16} />} iconPosition="start" label={`Attachments (${attachments.length})`} sx={{ gap: 1 }} />
                <Tab icon={<Activity size={16} />} iconPosition="start" label="Activity" sx={{ gap: 1 }} />
              </Tabs>

              <CardContent sx={{ p: { xs: 1.5, sm: 2, md: 3 } }}>
                {activeTab === 0 && <CommentThread comments={comments} onAddComment={handleAddComment} onEditComment={handleEditComment} onDeleteComment={handleDeleteComment} currentUserId={currentUserId} isSuperAdmin={isSuperAdmin} isDisabled={isTicketClosed} />}
                {activeTab === 1 && <FileAttachmentList attachments={attachments} onUpload={handleUploadAttachment} onDownload={handleDownloadAttachment} onDelete={handleDeleteAttachment} canUpload={!isTicketClosed} canDelete={!isTicketClosed && (isSuperAdmin || ticket.created_by_user_id === currentUserId)} />}
                {activeTab === 2 && <TicketActivityTimeline events={activity} hasMore={hasMoreActivity} onLoadMore={handleLoadMoreActivity} />}
              </CardContent>
            </Box>

            {/* ══ RIGHT: Details Panel ══ */}
            <Box sx={{ flex: { xs: 1, lg: '0 0 300px' }, borderTop: { xs: '1px solid #E5E7EB', lg: 'none' }, backgroundColor: '#FAFAFA' }}>
              <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600, color: '#111827', mb: 2.5, fontSize: { xs: '0.9375rem', sm: '1rem' } }}>
                  Details
                </Typography>

                {/* Row helper */}
                {[
                  {
                    label: 'Status',
                    content: canChangeStatus ? (
                      <FormControl size="small" sx={{ minWidth: 110 }}>
                        <Select value={ticket.status} onChange={(e) => handleStatusChange(e.target.value)} disabled={isSaving}
                          sx={{ borderRadius: '4px', backgroundColor: '#3B82F6', color: '#FFFFFF', fontSize: '0.8rem', '& .MuiSelect-select': { py: 0.5, px: 1.5 }, '& .MuiOutlinedInput-notchedOutline': { border: 'none' }, '&:hover': { backgroundColor: '#2563EB' } }}
                          IconComponent={() => <ChevronDown size={14} style={{ marginRight: 4, color: '#FFFFFF' }} />}
                        >
                          {['Backlog','To Do','In Progress','Resolved'].map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                        </Select>
                      </FormControl>
                    ) : (
                      <Tooltip title={ticket?.status === 'Closed' ? 'Closed tickets cannot be reopened' : !canChangeStatus ? 'You do not have permission to change status' : ''}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Chip label={ticket.status} size="small" sx={{ backgroundColor: ticket?.status === 'Closed' ? '#9CA3AF' : '#3B82F6', color: '#FFFFFF', fontWeight: 500, fontSize: '0.75rem', height: '24px' }} />
                          {ticket?.status === 'Closed' && (
                            <Typography variant="caption" sx={{ color: '#9CA3AF', fontSize: '0.75rem' }}>(Final)</Typography>
                          )}
                        </Box>
                      </Tooltip>
                    ),
                  },
                  {
                    label: 'Assignee',
                    content: (
                      <Box onClick={handleAssigneeClick} sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: isSuperAdmin ? 'pointer' : 'default', '&:hover': isSuperAdmin ? { opacity: 0.8 } : {} }}>
                        {ticket.assigned_to_name ? (
                          <><Avatar sx={{ width: 26, height: 26, fontSize: '0.75rem', bgcolor: '#3B82F6' }}>{ticket.assigned_to_name?.charAt(0)?.toUpperCase()}</Avatar>
                          <Typography variant="body2" sx={{ color: '#111827', fontSize: '0.875rem' }}>{ticket.assigned_to_name}</Typography></>
                        ) : <Typography variant="body2" sx={{ color: '#9CA3AF', fontSize: '0.875rem' }}>Unassigned</Typography>}
                      </Box>
                    ),
                  },
                  {
                    label: 'Reporter',
                    content: (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Avatar sx={{ width: 26, height: 26, fontSize: '0.75rem', bgcolor: '#DC2626' }}>{ticket.created_by_name?.charAt(0)?.toUpperCase() || 'U'}</Avatar>
                        <Typography variant="body2" sx={{ color: '#111827', fontSize: '0.875rem' }}>{ticket.created_by_name || 'Unknown'}</Typography>
                      </Box>
                    ),
                  },
                  {
                    label: 'Labels',
                    content: getModuleLabel()
                      ? <Chip label={getModuleLabel()} size="small" sx={{ backgroundColor: '#DBEAFE', color: '#1D4ED8', fontWeight: 500, fontSize: '0.8125rem', height: '26px' }} />
                      : ticket.status_category
                      ? <Chip label={ticket.status_category} size="small" sx={{ backgroundColor: '#F3E8FF', color: '#7C3AED', fontWeight: 500, fontSize: '0.8125rem', height: '26px' }} />
                      : <Typography variant="body2" sx={{ color: '#9CA3AF', fontSize: '0.875rem' }}>None</Typography>,
                  },
                  {
                    label: 'Priority',
                    content: canChangePriority ? (
                      <FormControl size="small" sx={{ minWidth: 80 }}>
                        <Select value={ticket.priority} onChange={(e) => handlePriorityChange(e.target.value)} disabled={isSaving}
                          sx={{ fontSize: '0.85rem', backgroundColor: '#FFFFFF', borderRadius: '6px', '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' }, '& .MuiSelect-select': { py: 0.75, px: 1, display: 'flex', alignItems: 'center', gap: 0.5, fontWeight: 500 } }}
                        >
                          {PRIORITY_OPTIONS.map(p => (
                            <MenuItem key={p.value} value={p.value} sx={{ fontSize: '0.85rem' }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: p.color }} />
                                {p.label}
                              </Box>
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    ) : (
                      <Tooltip title={ticket?.status === 'Closed' ? 'Priority cannot be changed for closed tickets' : !canChangePriority ? 'You do not have permission to change priority' : ''}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <Box sx={{ width: 0, height: 0, borderLeft: '5px solid transparent', borderRight: '5px solid transparent', borderBottom: `8px solid ${priorityInfo.color}` }} />
                          <Typography variant="body2" sx={{ color: ticket?.status === 'Closed' ? '#9CA3AF' : priorityInfo.color, fontWeight: 600, fontSize: '0.85rem' }}>{ticket.priority}</Typography>
                          {ticket?.status === 'Closed' && (
                            <Typography variant="caption" sx={{ color: '#9CA3AF', fontSize: '0.75rem' }}>(Locked)</Typography>
                          )}
                        </Box>
                      </Tooltip>
                    ),
                  },
                ].map(({ label, content }) => (
                  <Box key={label} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.5, minHeight: 36, gap: 1 }}>
                    <Typography variant="body2" sx={{ color: '#6B7280', fontWeight: 500, minWidth: 80, fontSize: '0.875rem' }}>{label}:</Typography>
                    <Box sx={{ display: 'flex', justifyContent: 'flex-end', flex: 1 }}>{content}</Box>
                  </Box>
                ))}

                {/* Assignee menu (Super Admin only) */}
                {isSuperAdmin && (
                  <Menu anchorEl={assigneeMenuAnchor} open={Boolean(assigneeMenuAnchor)} onClose={handleAssigneeClose} PaperProps={{ sx: { mt: 1, minWidth: 180, borderRadius: '6px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' } }}>
                    {assignees.length === 0 ? (
                      <MenuItem disabled><CircularProgress size={14} sx={{ mr: 1 }} />Loading...</MenuItem>
                    ) : assignees.map((a) => (
                      <MenuItem key={a.id} onClick={() => handleAssigneeChange(a.id)} selected={ticket.assigned_to_user_id === a.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.75, fontSize: '0.85rem' }}>
                        <Avatar sx={{ width: 20, height: 20, fontSize: '0.65rem', bgcolor: '#3B82F6' }}>{a.full_name?.charAt(0)?.toUpperCase()}</Avatar>
                        {a.full_name}
                      </MenuItem>
                    ))}
                  </Menu>
                )}

                <Divider sx={{ my: 2 }} />

                {/* Created / Updated / Due Date */}
                {[
                  { label: 'Created', value: formatDate(ticket.created_at) },
                  { label: 'Updated', value: formatDate(ticket.updated_at) },
                ].map(({ label, value }) => (
                  <Box key={label} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, gap: 1 }}>
                    <Typography variant="body2" sx={{ color: '#6B7280', fontWeight: 500, minWidth: 80, fontSize: '0.875rem' }}>{label}:</Typography>
                    <Typography variant="body2" sx={{ color: '#111827', fontSize: '0.875rem', textAlign: 'right', flex: 1 }}>{value}</Typography>
                  </Box>
                ))}

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Typography variant="body2" sx={{ color: '#6B7280', fontWeight: 500, minWidth: 80, fontSize: '0.875rem' }}>Due Date:</Typography>
                  {ticket.due_date ? (() => {
                    const now = new Date();
                    const dueDate = new Date(ticket.due_date);
                    const diffMs = dueDate - now;
                    const diffHours = diffMs / (1000 * 60 * 60);
                    const s = diffMs < 0 ? { color: '#DC2626', icon: '🔴' } : diffHours <= 48 ? { color: '#D97706', icon: '🟡' } : { color: '#6B7280', icon: '⚪' };
                    return (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flex: 1, justifyContent: 'flex-end' }}>
                        <span style={{ fontSize: '0.875rem' }}>{s.icon}</span>
                        <Typography variant="body2" sx={{ color: s.color, fontWeight: 600, fontSize: '0.875rem' }}>
                          {dueDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                      </Box>
                    );
                  })() : (
                    <Typography variant="body2" sx={{ color: '#9CA3AF', fontSize: '0.875rem', fontStyle: 'italic', textAlign: 'right', flex: 1 }}>No due date</Typography>
                  )}
                </Box>

                {/* Action Buttons */}
                <Box sx={{ mt: 3, pt: 2, borderTop: '1px solid #E5E7EB' }}>
                  {canChangeStatus && ticket.status !== 'Closed' && (
                    <Button
                      variant="contained"
                      color="error"
                      size="small"
                      onClick={handleCloseTicket}
                      disabled={isSaving}
                      sx={{
                        textTransform: 'none',
                        fontWeight: 600,
                        fontSize: '0.875rem',
                        px: 2,
                        py: 1,
                        backgroundColor: '#DC2626',
                        '&:hover': { backgroundColor: '#B91C1C' },
                        '&:disabled': { backgroundColor: '#FCA5A5' }
                      }}
                    >
                      Close Ticket
                    </Button>
                  )}
                  {ticket.status === 'Closed' && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ color: '#059669', fontWeight: 600, fontSize: '0.875rem' }}>
                        ✓ Closed
                      </Typography>
                      {ticket.closure_reason && (
                        <Chip
                          label={getClosureReasonLabel(ticket.closure_reason)}
                          size="small"
                          sx={{
                            backgroundColor: '#E0F2FE',
                            color: '#0369A1',
                            fontSize: '0.75rem',
                            height: '22px'
                          }}
                        />
                      )}
                    </Box>
                  )}
                </Box>
              </Box>
            </Box>

          </Box>
        </Card>
      </Box>

      {/* Snackbar */}
      <Snackbar open={snackbar.open} autoHideDuration={4000} onClose={() => setSnackbar({ ...snackbar, open: false })} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert onClose={() => setSnackbar({ ...snackbar, open: false })} severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* Closure Dialog */}
      <Dialog 
        open={closureDialogOpen} 
        onClose={handleCloseDialog} 
        maxWidth="md" 
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '12px',
            maxHeight: '80vh'
          }
        }}
      >
        <DialogTitle sx={{ pb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 600, color: '#111827' }}>
            Close Ticket - {ticket?.ticket_number}
          </Typography>
          <Typography variant="body2" sx={{ color: '#6B7280', mt: 1 }}>
            Select a closure reason to maintain audit trail and help with future analytics.
          </Typography>
        </DialogTitle>
        
        <DialogContent sx={{ pb: 2 }}>
          <ClosureReasonGuide
            selectedReason={selectedClosureReason}
            onReasonSelect={handleClosureReasonSelect}
            ticket={ticket}
          />
          
          {/* Closure Notes */}
          <Box sx={{ mt: 3 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600, color: '#374151', mb: 1 }}>
              Closure Notes (Optional)
            </Typography>
            <TextField
              fullWidth
              multiline
              rows={3}
              placeholder="Add any additional context about why this ticket is being closed..."
              value={closureNotes}
              onChange={(e) => setClosureNotes(e.target.value)}
              disabled={isClosing}
              sx={{
                '& .MuiOutlinedInput-root': {
                  fontSize: '0.875rem'
                }
              }}
            />
            <Typography variant="caption" sx={{ color: '#6B7280', mt: 1, display: 'block' }}>
              Notes are required for certain closure reasons and help maintain audit trail.
            </Typography>
          </Box>
        </DialogContent>
        
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button 
            onClick={handleCloseDialog} 
            disabled={isClosing}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button 
            onClick={handleConfirmClose} 
            variant="contained"
            disabled={!selectedClosureReason || isClosing}
            sx={{
              textTransform: 'none',
              backgroundColor: '#DC2626',
              '&:hover': { backgroundColor: '#B91C1C' },
              '&:disabled': { backgroundColor: '#FCA5A5' }
            }}
          >
            {isClosing ? 'Closing...' : 'Close Ticket'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default TicketDetail;
