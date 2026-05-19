import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import adminService from '../services/adminService';
import { useSnackbar } from '../../../contexts/SnackbarContext';
import { useTheme } from '../../../contexts/ThemeContext';
import {
  Box,
  Typography,
  Button,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  CircularProgress,
  Tooltip,
  InputAdornment,
  Grid,
  Avatar,
  Card,
  CardContent,
  ButtonGroup,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Alert,
  Collapse
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Close as CloseIcon,
  Person as PersonIcon,
  Search as SearchIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  Mail as MailIcon,
  Refresh as RefreshIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  VpnKey as VpnKey,
  X as XIcon
} from '@mui/icons-material';
import './enhanced-admin.css';
import { X } from 'lucide-react';
import { logError } from '../../../common/utils/errorHandler';
import { useSuperAdminPermissions } from '../../../common/hooks/useSuperAdminPermissions';


// Helper function to extract error messages from API responses
const extractErrorMessage = (errorText, defaultMessage = 'An error occurred') => {
  try {
    const parsed = JSON.parse(errorText);
    return parsed.detail || parsed.message || defaultMessage;
  } catch {
    return errorText || defaultMessage;
  }
};

function UserManagement({
  users,
  usersPagination,
  fetchUsersList,
  onUpdate,
  onRefreshUsers,
  currentTenant,
  token,
  onShowSuccess,
  onShowError,
  adminUser,
  isSuper
}) {
  const { hasPermission, canActOnUser } = useSuperAdminPermissions();
  const { showInfo } = useSnackbar(); // Keep for info messages only
  const { theme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentPage, setCurrentPage] = useState(parseInt(searchParams.get('usersPage')) || 1);
  const [itemsPerPage] = useState(10);
  const [loading, setLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState({
    email: '',
    fullName: '',
    password: '',
    role: 'user',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, userId: null, userName: '' });
  const [reset2FAConfirm, setReset2FAConfirm] = useState({ open: false, userId: null, userName: '' });
  const [resendInvitationConfirm, setResendInvitationConfirm] = useState({ open: false, userId: null, userName: '' });
  const [searchTerm, setSearchTerm] = useState('');
  const hasInitializedRoleChanges = useRef(false);
  const [copied, setCopied] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [expandedUsers, setExpandedUsers] = useState({});
  const [showQuickActions, setShowQuickActions] = useState(false);
  
  // Identify the primary admin (first created admin for the tenant)
  const primaryAdminId = useMemo(() => {
    const admins = users.filter(u => u.role === 'admin' || u.role === 'ADMIN');
    if (admins.length === 0) return null;
    // Sort by created_at to find the first admin
    const sorted = [...admins].sort((a, b) => {
      const dateA = new Date(a.created_at || 0);
      const dateB = new Date(b.created_at || 0);
      return dateA - dateB;
    });
    return sorted[0].id;
  }, [users]);
  
  // Domain restriction state
  const [domainWarning, setDomainWarning] = useState(null);
  const [showDomainWarningDialog, setShowDomainWarningDialog] = useState(false);

  // Modal styles matching the Domain Restricted modal
  const modalStyles = {
    overlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    },
    modal: {
      background: theme === 'dark' ? '#1a1f2e' : 'white',
      borderRadius: '12px',
      padding: '32px',
      width: '100%',
      maxWidth: '400px',
      position: 'relative',
      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '24px',
    },
    title: {
      fontSize: '20px',
      fontWeight: '600',
      color: theme === 'dark' ? '#ffffff' : '#1f2937',
      margin: 0,
    },
    closeBtn: {
      background: 'none',
      border: 'none',
      cursor: 'pointer',
      padding: '4px',
      color: theme === 'dark' ? '#94a3b8' : '#6b7280',
      borderRadius: '4px',
    },
    message: {
      fontSize: '16px',
      color: theme === 'dark' ? '#e2e8f0' : '#374151',
      margin: '0 0 24px 0',
      lineHeight: '1.5',
    },
    highlight: {
      color: '#dc2626',
      fontWeight: '500',
    },
    actions: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginTop: '32px',
    },
    understandBtn: {
      background: '#dc2626',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
      padding: '12px 24px',
      transition: 'background-color 0.2s ease',
    },
    understandBtnHover: {
      background: '#b91c1c',
    },
  };

  // Function to generate a secure password
  const generatePassword = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
    let password = "";
    // Ensure at least one of each required character type
    password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)];
    password += "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)];
    password += "0123456789"[Math.floor(Math.random() * 10)];
    password += "!@#$%^&*"[Math.floor(Math.random() * 8)];

    // Fill the rest
    for (let i = 4; i < 10; i++) {
      password += chars[Math.floor(Math.random() * chars.length)];
    }

    // Shuffle the password
    password = password.split('').sort(() => Math.random() - 0.5).join('');
    return password;
  };

  // Password validation function
  const validatePassword = (password) => {
    if (!password || !password.trim()) {
      return 'Password is required';
    } else if (password.length < 8) {
      return 'Password must be at least 8 characters';
    } else if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/.test(password)) {
      return 'Password must contain uppercase, lowercase, number, and special character';
    }
    return '';
  };

  // Auto-generate password when opening create form
  const handleAddUser = () => {
    setEditingUser(null);
    setForm({
      email: '',
      fullName: '',
      password: generatePassword(),
      role: 'user',
    });
    setShowCreateForm(true);
      };

  // Restore role changes from localStorage on component mount or when users change significantly
  useEffect(() => {
    if (users.length > 0 && !hasInitializedRoleChanges.current) {
      const roleChanges = JSON.parse(localStorage.getItem('roleChanges') || '{}');
      const hasChanges = Object.keys(roleChanges).some(userId =>
        roleChanges[userId] && users.find(u => u.id === userId)?.role !== roleChanges[userId]
      );

      if (hasChanges) {
        // Apply stored role changes to current users
        const updatedUsers = users.map(user => ({
          ...user,
          role: roleChanges[user.id] || user.role || 'user',
        }));
        onUpdate(updatedUsers);
      }
      hasInitializedRoleChanges.current = true;
    }
  }, [users, onUpdate]);

  // Initialize page from URL on component mount and when URL changes
  useEffect(() => {
    const pageFromUrl = parseInt(searchParams.get('usersPage')) || 1;
    if (pageFromUrl !== currentPage) {
      setCurrentPage(pageFromUrl);
    }
  }, [searchParams, currentPage]);

  // Fetch users when page changes
  useEffect(() => {
    const loadUsers = async () => {
      setLoading(true);
      try {
        await fetchUsersList(currentTenant, currentPage, itemsPerPage);
      } catch (error) {
        logError('Failed to fetch users:', error);
      } finally {
        setLoading(false);
      }
    };

    if (currentTenant && currentPage) {
      loadUsers();
    }
  }, [currentPage, itemsPerPage, currentTenant, fetchUsersList]);

  // Filter users based on search term
  const filteredUsers = useMemo(() => {
    const usersArray = Array.isArray(users) ? users : [];
    
    if (!searchTerm) return usersArray;

    const lowerSearch = searchTerm.toLowerCase();
    return usersArray.filter(user =>
      user.email && user.email.toLowerCase().includes(lowerSearch) ||
      (user.full_name && user.full_name.toLowerCase().includes(lowerSearch)) ||
      (user.role && user.role.toLowerCase().includes(lowerSearch))
    );
  }, [users, searchTerm]);

  // Toggle quick actions for a user
  const toggleQuickActions = (userId) => {
    setExpandedUsers(prev => ({
      ...prev,
      [userId]: !prev[userId]
    }));
  };

  const openDeleteConfirm = (userId, userName) => {
    setDeleteConfirm({ open: true, userId, userName });
  };

  const closeDeleteConfirm = () => {
    setDeleteConfirm({ open: false, userId: null, userName: '' });
  };

  const openReset2FAConfirm = (userId, userName) => {
    setReset2FAConfirm({ open: true, userId, userName });
  };

  const closeReset2FAConfirm = () => {
    setReset2FAConfirm({ open: false, userId: null, userName: '' });
  };

  const openResendInvitationConfirm = (userId, userName) => {
    setResendInvitationConfirm({ open: true, userId, userName });
  };

  const closeResendInvitationConfirm = () => {
    setResendInvitationConfirm({ open: false, userId: null, userName: '' });
  };

  const handleEditUser = (user) => {
    setEditingUser(user);
    setForm({
      email: user.email || '',
      fullName: user.full_name || '',
      password: '', // Don't pre-fill password for editing
      role: user.role || 'user',
    });
    setShowCreateForm(true);
      };

  // Reset form and clear domain warning state
  const resetForm = () => {
    setForm({
      email: '',
      fullName: '',
      password: generatePassword(), // Generate new password for next use
      role: 'user'
    });
    setEditingUser(null);
    setShowCreateForm(false);
        setDomainWarning(null);
    setShowDomainWarningDialog(false);
  };

  // Check domain restriction before attempting to create user
  const checkDomainRestriction = async (email) => {
    try {
      // Extract domain from email
      const domain = email.split('@')[1]?.toLowerCase();
      if (!domain) return false;
      
      // Check if domain is restricted by calling the API endpoint
      const response = await adminService.checkDomainRestriction(email);
      return response.is_restricted;
    } catch (error) {
      // If API call fails, fall back to basic client-side check
      const domain = email.split('@')[1]?.toLowerCase();
      const restrictedDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
      return restrictedDomains.includes(domain);
    }
  };

  const handleDomainWarningConfirm = () => {
    // User acknowledged the warning - close dialog and don't proceed with creation
    setShowDomainWarningDialog(false);
    setDomainWarning(null);
    setLoading(false);
    onShowError(`Email domain '${domainWarning?.domain}' is restricted. Please use your corporate email address.`);
  };

  const handleDomainWarningCancel = () => {
    // User chose to cancel the user creation
    setShowDomainWarningDialog(false);
    setDomainWarning(null);
    setLoading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Clear previous errors
    setPasswordError('');
    
    // Basic field validation
    if (!form.email || !form.fullName) {
      onShowError('Please fill in all required fields');
      return;
    }
    
    // Password validation for new users
    if (!editingUser) {
      const passwordValidationError = validatePassword(form.password);
      if (passwordValidationError) {
        setPasswordError(passwordValidationError);
        onShowError(passwordValidationError);
        return;
      }
    } else if (form.password) {
      // Password validation for editing user when password is provided
      const passwordValidationError = validatePassword(form.password);
      if (passwordValidationError) {
        setPasswordError(passwordValidationError);
        onShowError(passwordValidationError);
        return;
      }
    }

    // For new user creation, check domain restriction
    if (!editingUser) {
      const isDomainRestricted = await checkDomainRestriction(form.email);
      if (isDomainRestricted) {
        const domain = form.email.split('@')[1]?.toLowerCase();
        setDomainWarning({
          domain: domain,
          message: `Email domain '${domain}' is restricted. Please use your corporate email address.`
        });
        setShowDomainWarningDialog(true);
        return; // Don't proceed with API call
      }
    }

    setLoading(true);
    
    try {
      if (editingUser) {
        // Update existing user
        let updateData = {
          full_name: form.fullName,
          role: form.role,
        };
        if (form.password) {
          updateData = {
            ...updateData,
            password: form.password
          }
        }

        // First update user details (if any)
        if (form.fullName || form.role) {
          await adminService.updateUser(currentTenant, editingUser.id, updateData);
        }

        // Then update password separately if provided
        if (form.password) {
          await adminService.updateUserPassword(currentTenant, editingUser.id, form.password);
        }

        onShowSuccess('User updated successfully');

        // Refresh user data from backend to ensure consistency
        if (onRefreshUsers) {
          onRefreshUsers();
        }
      } else {
        // Create new user
        const created = await adminService.createUser(currentTenant, {
          email: form.email,
          fullName: form.fullName,
          password: form.password,
          role: form.role
        });

        // Show success message without password
        onShowSuccess('User created successfully! Password has been sent via email.');

        // Refresh user data from backend to ensure consistency
        if (onRefreshUsers) {
          onRefreshUsers();
        }
      }

      resetForm();
    } catch (err) {
      // Handle domain restriction error specifically
      if (err.response?.data?.error === 'domain_restricted') {
        const errorData = err.response.data;
        setDomainWarning({
          domain: errorData.domain,
          message: errorData.message
        });
        setShowDomainWarningDialog(true);
      } else {
        onShowError(err.message || 'Unable to save user');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (userId) => {
    const user = users.find(u => u.id === userId);
    if (!user) return;

    openDeleteConfirm(userId, user.email || 'Unknown User');
  };

  const confirmDelete = async () => {
    const { userId } = deleteConfirm;
    closeDeleteConfirm();

    try {
      await adminService.deleteUser(currentTenant, userId);
      onShowSuccess('User deleted successfully');

      // Refresh user data from backend to ensure consistency
      if (onRefreshUsers) {
        onRefreshUsers();
      }
    } catch (err) {
      onShowError(err.message || 'Unable to delete user');
    }
  };

  const confirmReset2FA = async () => {
    const { userId } = reset2FAConfirm;
    closeReset2FAConfirm();

    try {
      await adminService.resetUser2FA(currentTenant, userId);
      showSnackbar('2FA reset successfully');

      // Refresh user data from backend to ensure consistency
      if (onRefreshUsers) {
        onRefreshUsers();
      }
    } catch (err) {
      showSnackbar(err.message || 'Unable to reset 2FA', 'error');
    }
  };

  const confirmResendInvitation = async () => {
    const { userId } = resendInvitationConfirm;
    closeResendInvitationConfirm();

    try {
      // Call the resend invitation API
      await adminService.resendInvitation(currentTenant, userId);
      onShowSuccess('Invitation email sent successfully');

      // Refresh user data from backend to ensure consistency
      if (onRefreshUsers) {
        onRefreshUsers();
      }
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Unable to resend invitation');
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      await adminService.updateUser(currentTenant, userId, { role: newRole });
      onShowSuccess(`User role updated to ${newRole.toLowerCase()}`);

      // Refresh user data from backend to ensure consistency
      if (onRefreshUsers) {
        onRefreshUsers();
      }

    } catch (err) {
      onShowError(err.message || 'Failed to update user role');
    }
  };

  // Pagination handlers
  const handlePageChange = (pageNumber) => {
    setCurrentPage(pageNumber);
    // Update URL to reflect new page
    const newParams = new URLSearchParams(searchParams);
    newParams.set('usersPage', pageNumber.toString());
    setSearchParams(newParams);
  };

  const handlePrevPage = () => {
    if (currentPage > 1) {
      const newPage = currentPage - 1;
      setCurrentPage(newPage);
      // Update URL to reflect new page
      const newParams = new URLSearchParams(searchParams);
      newParams.set('usersPage', newPage.toString());
      setSearchParams(newParams);
    }
  };

  const handleNextPage = () => {
    const totalPages = (usersPagination && usersPagination.totalPages) || Math.ceil((filteredUsers || []).length / itemsPerPage);
    if (currentPage < totalPages) {
      const newPage = currentPage + 1;
      setCurrentPage(newPage);
      // Update URL to reflect new page
      const newParams = new URLSearchParams(searchParams);
      newParams.set('usersPage', newPage.toString());
      setSearchParams(newParams);
    }
  };

  // Function to generate compact pagination numbers
  const getPaginationNumbers = (current, total) => {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    const result = [];
    const showEllipsis = '...';

    // Always show first page
    result.push(1);

    // Show ellipsis if current page is far from start
    if (current > 4) {
      result.push(showEllipsis);
    }

    // Show pages around current page
    const start = Math.max(2, current - 2);
    const end = Math.min(total - 1, current + 2);

    for (let i = start; i <= end; i++) {
      result.push(i);
    }

    // Show ellipsis if current page is far from end
    if (current < total - 3) {
      result.push(showEllipsis);
    }

    // Always show last page
    if (total > 1) {
      result.push(total);
    }

    return result;
  };

  const members = (filteredUsers || []).filter(u => u.role === 'user');
  const admins = (filteredUsers || []).filter(u => u.role === 'admin');

  // Use backend pagination data
  const totalPages = (usersPagination && usersPagination.totalPages) || Math.ceil((filteredUsers || []).length / itemsPerPage);
  const currentItems = users; // Backend already returns paginated items

  return (
    <>
      <Box sx={{ p: 1 }}>
        {/* Header Section */}
        <Box sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          mb: 3,
          p: 1,
          // background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          borderRadius: '12px',
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            {/* <Box sx={{
              width: 40,
              height: 40,
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <PersonIcon sx={{ fontSize: 20, color: '#ffffff' }} />
            </Box> */}
            <Box>
              <Typography variant="h5" component="div" sx={{ fontWeight: 600, color: '#1e293b', mb: 0.25 }}>
                User Management
              </Typography>
              <Typography variant="body2" sx={{ color: '#64748b', fontSize: '0.8rem' }}>
                Manage user accounts and permissions
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                     <div
              className="companies-count-pill"
              style={{
                padding: "6px 12px",
                backgroundColor: "#f3f4f6",
                borderRadius: "16px",
                fontSize: "12px",
                fontWeight: "500",
                color: "#6b7280",
                whiteSpace: "nowrap",
              }}
            >
              Showing {((currentPage - 1) * itemsPerPage) + 1}-{Math.min(currentPage * itemsPerPage, (usersPagination && usersPagination.total) || (filteredUsers || []).length)} of {(usersPagination && usersPagination.total) || (filteredUsers || []).length}

            </div>
            <Button
              variant="contained"
              size="small"
              startIcon={<PersonIcon />}
              onClick={() => setShowCreateForm(true)}
              disabled={!hasPermission?.("create_users")}
              sx={{
                background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  transform: 'translateY(-1px)'
                },
                '&:disabled': {
                  background: '#e2e8f0',
                  color: '#94a3b8',
                  transform: 'none',
                  cursor: 'not-allowed'
                },
                transition: 'all 0.2s ease',
                borderRadius: '6px',
                px: 2,
                py: 0.7,
                fontWeight: 600,
                fontSize: '0.75rem'
              }}
            >
              + Add User
            </Button>
          </Box>
        </Box>

        {/* Search and Stats Section */}
        <Box sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          mb: 3,
          gap: 2,
          flexWrap: 'wrap'
        }}>
          {/* Search Box */}
          <Box sx={{ flex: 'none', width: 400 }}>
            <TextField
              placeholder="Search users by email, name, or role..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              fullWidth
              size="small"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" sx={{ color: '#94a3b8' }} />
                  </InputAdornment>
                ),
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: '8px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  '&:hover fieldset': {
                    borderColor: '#cbd5e1',
                  },
                  '&.Mui-focused fieldset': {
                    borderColor: '#3b82f6',
                    borderWidth: '2px'
                  },
                },
              }}
            />
          </Box>

          {/* Statistics Chips */}
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <Chip
              label={`Total ${(filteredUsers || []).length}`}
              size="medium"
              sx={{
                fontSize: '0.8rem',
                fontWeight: 600,
                height: 25,
                backgroundColor: 'rgba(30, 41, 59, 0.1)',
                color: '#1e293b',
                border: '1px solid rgba(30, 41, 59, 0.2)',
                borderRadius: '16px'
              }}
            />
            <Chip
              label={`Admins ${admins.length}`}
              size="medium"
              sx={{
                fontSize: '0.8rem',
                fontWeight: 600,
                height: 25,
                backgroundColor: 'rgba(3, 105, 161, 0.1)',
                color: '#0369a1',
                border: '1px solid rgba(3, 105, 161, 0.2)',
                borderRadius: '16px'
              }}
            />
            <Chip
              label={`Users ${members.length}`}
              size="medium"
              sx={{
                fontSize: '0.8rem',
                fontWeight: 600,
                height: 25,
                backgroundColor: 'rgba(220, 38, 38, 0.1)',
                color: '#dc2626',
                border: '1px solid rgba(220, 38, 38, 0.2)',
                borderRadius: '16px'
              }}
            />
          </Box>
        </Box>



        {/* Empty State */}
        {(filteredUsers || []).length === 0 && (
          <Box sx={{ textAlign: 'center', py: 8 }}>
            <Avatar sx={{
              bgcolor: 'grey.300',
              width: 64,
              height: 64,
              margin: '0 auto 16px',
              fontSize: '2rem'
            }}>
              <PersonIcon sx={{ fontSize: '2rem' }} />
            </Avatar>
            <Typography variant="h6" component="div" gutterBottom>
              {searchTerm ? 'No Users Found' : 'No Users Yet'}
            </Typography>
            <Typography variant="body2" color="text.secondary" component="div" sx={{ mb: 3 }}>
              {searchTerm
                ? 'No users match your search criteria.'
                : 'Create your first user to get started.'
              }
            </Typography>
            {!searchTerm && (
              <Button
                variant="contained"
                startIcon={<PersonIcon />}
                onClick={handleAddUser}
                disabled={!hasPermission?.("create_users")}
                sx={{
                  '&:disabled': {
                    backgroundColor: '#e2e8f0',
                    color: '#94a3b8',
                    cursor: 'not-allowed'
                  }
                }}
              >
                Create First User
              </Button>
            )}
          </Box>
        )}
      </Box>

      {/* Create/Edit User Modal */}
      {showCreateForm && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
        }} onClick={resetForm}>
          <div style={{
            background: theme === 'dark' ? '#1a1f2e' : 'white',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '600px',
            maxHeight: '90vh',
            overflowY: 'auto',
            position: 'relative',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            padding: '32px',
          }} onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '24px',
            }}>
              <h2 style={{
                fontSize: '24px',
                fontWeight: '600',
                color: theme === 'dark' ? '#ffffff' : '#1f2937',
                margin: 0,
              }}>
                {editingUser ? `Editing ${editingUser.full_name || editingUser.email}` : 'Create New User'}
              </h2>
              <button
                onClick={resetForm}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '6px',
                  color: theme === 'dark' ? '#94a3b8' : '#6b7280',
                  borderRadius: '50%',
                  width: '28px',
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background-color 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = theme === 'dark' ? 'rgba(148, 163, 184, 0.1)' : 'rgba(107, 114, 128, 0.1)';
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = 'transparent';
                }}
              >
                <svg 
                  width="14" 
                  height="14" 
                  viewBox="0 0 14 14" 
                  fill="none" 
                  style={{ display: 'block' }}
                >
                  <path 
                    d="M1 1L13 13M13 1L1 13" 
                    stroke="currentColor" 
                    strokeWidth="2" 
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Email Address */}
                <div>
                  <label className="text-sm font-medium text-gray-500 block mb-2">Email Address *</label>
                  <input
                    type="email"
                    placeholder="user@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      editingUser ? 'bg-gray-100 cursor-not-allowed' : 'bg-white'
                    } border-gray-300`}
                    disabled={!!editingUser}
                  />
                </div>

                {/* Full Name */}
                <div>
                  <label className="text-sm font-medium text-gray-500 block mb-2">Full Name *</label>
                  <input
                    type="text"
                    placeholder="Enter full name"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="text-sm font-medium text-gray-500 block mb-2">
                  {editingUser ? "New Password (optional)" : "Password *"}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder={editingUser ? "Enter new password to change" : "Auto-generated password"}
                    value={form.password}
                    onChange={(e) => {
                      setForm({ ...form, password: e.target.value });
                      setPasswordError(''); // Clear error when typing
                    }}
                    className={`w-full px-3 py-2 pr-20 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white ${
                      passwordError ? 'border-red-500' : 'border-gray-300'
                    } ${
                      !editingUser ? 'required' : ''
                    }`}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-2">
                    {!editingUser && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, password: generatePassword() })}
                        className="p-1 text-gray-500 hover:text-gray-700"
                        title="Regenerate password"
                      >
                        <RefreshIcon fontSize="small" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="p-1 text-gray-500 hover:text-gray-700"
                    >
                      {showPassword ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                    </button>
                  </div>
                </div>
                {passwordError && (
                  <p className="text-red-500 text-xs mt-1">{passwordError}</p>
                )}
                <p className="text-xs text-gray-500 mt-1">
                  {!editingUser
                    ? "Password must contain uppercase, lowercase, number, and special character"
                    : "Leave blank to keep current password"
                  }
                </p>
                {!editingUser && (
                  <div className="mt-2">
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                      Auto-generated secure password
                    </span>
                  </div>
                )}
                {editingUser && (
                  <div className="mt-2">
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                      Optional: Enter new password to update
                    </span>
                  </div>
                )}
              </div>

              {/* Role Selection */}
              {(isSuper || adminUser?.role === 'admin') && (
                <div>
                  <label className="text-sm font-medium text-gray-500 block mb-2">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    disabled={editingUser && editingUser.id === adminUser?.id}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white text-sm"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {editingUser ? 'Admins can update user roles as needed.' : 'Choose the role for the new user.'}
                  </p>
                </div>
              )}

              {/* Show current role for non-admin users */}
              {(!isSuper && adminUser?.role !== 'admin') && (
                <div>
                  <label className="text-sm font-medium text-gray-500 block mb-2">Role</label>
                  <select
                    value={form.role}
                    disabled
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-100 text-sm cursor-not-allowed"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    You do not have permission to manage user roles.
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 text-gray-700 bg-gray-100 border border-gray-300 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Saving...' : (editingUser ? 'Update User' : 'Create User')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Users Grid */}
      <Box sx={{ 
        display: 'flex', 
        flexWrap: 'wrap', 
        gap: 2, 
        px: 2 
      }}>
        {filteredUsers.map((user) => (
          <Box
            key={user.id}
            sx={{
              flex: '1 1 calc(25% - 16px)', // 4 columns on large screens
              minWidth: '280px', // Minimum width for cards
              maxWidth: 'calc(33.333% - 16px)', // Max 3 columns on medium screens
            }}
          >
            <Card
              sx={{
                height: '100%',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                boxShadow: 'none',
                backgroundColor: '#ffffff',
                transition: 'all 0.2s ease',
                '&:hover': {
                  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
                  borderColor: '#cbd5e1'
                }
              }}
            >
              <CardContent sx={{ p: 3 }}>
                {/* User Header */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3 }}>
                  <Avatar
                    sx={{
                      width: 40,
                      height: 40,
                      fontSize: '1rem',
                      fontWeight: 600,
                      background: (user.role === 'admin')
                        ? 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)'
                        : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                    }}
                  >
                    {user.full_name ? user.full_name.charAt(0).toUpperCase() : (user.email ? user.email.charAt(0).toUpperCase() : 'U')}
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography
                      variant="body1"
                      sx={{
                        fontWeight: 600,
                        fontSize: '0.9rem',
                        color: '#1e293b',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        mb: 0.25
                      }}
                    >
                      {user.full_name || 'No Name'}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        color: '#64748b',
                        fontSize: '0.8rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {user.email || 'No Email'}
                    </Typography>
                  </Box>
                </Box>

                {/* Role and Status */}
                <Box sx={{ display: 'flex', gap: 1, mb: 3, flexWrap: 'wrap' }}>
                  <Chip
                    label={user.role === 'admin' ? 'Admin' : 'User'}
                    size="small"
                    sx={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      height: 24,
                      backgroundColor: user.role === 'admin' ? 'rgba(139, 92, 246, 0.1)' : 'rgba(59, 130, 246, 0.1)',
                      color: user.role === 'admin' ? '#8b5cf6' : '#3b82f6',
                      border: `1px solid ${user.role === 'admin' ? 'rgba(139, 92, 246, 0.2)' : 'rgba(59, 130, 246, 0.2)'}`,
                      borderRadius: '12px'
                    }}
                  />
                  {user.id === primaryAdminId && (
                    <Chip
                      label="Primary Admin"
                      size="small"
                      sx={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        height: 24,
                        backgroundColor: 'rgba(234, 179, 8, 0.1)',
                        color: '#eab308',
                        border: '1px solid rgba(234, 179, 8, 0.2)',
                        borderRadius: '12px'
                      }}
                    />
                  )}
                  {/* <Chip 
                    label={user.is_active ? 'Active' : 'Inactive'} 
                    size="small"
                    sx={{ 
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      height: 24,
                      backgroundColor: user.is_active ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                      color: user.is_active ? '#22c55e' : '#ef4444',
                      border: `1px solid ${user.is_active ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
                      borderRadius: '12px'
                    }}
                  /> */}
                </Box>

                {/* Action Buttons */}
                <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleEditUser(user)}
                    disabled={!hasPermission?.("update_users") || !canActOnUser?.("update_users", user?.role)}
                    sx={{
                      fontSize: '0.75rem',
                      py: 0.5,
                      flex: 1,
                      borderColor: '#e2e8f0',
                      color: '#64748b',
                      backgroundColor: '#ffffff',
                      borderRadius: '6px',
                      fontWeight: 500,
                      '&:hover': {
                        backgroundColor: '#f8fafc',
                        borderColor: '#cbd5e1'
                      },
                      '&:disabled': {
                        borderColor: '#e2e8f0',
                        color: '#cbd5e1',
                        backgroundColor: '#f8fafc',
                        cursor: 'not-allowed'
                      }
                    }}
                  >
                    Edit
                  </Button>
                  {user.id !== adminUser?.id && user.id !== primaryAdminId && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => handleDelete(user.id)}
                      sx={{
                        fontSize: '0.75rem',
                        py: 0.5,
                        flex: 1,
                        borderColor: '#fecaca',
                        color: '#dc2626',
                        backgroundColor: '#ffffff',
                        borderRadius: '6px',
                        fontWeight: 500,
                        '&:hover': {
                          backgroundColor: '#fef2f2',
                          borderColor: '#f87171'
                        }
                      }}
                    >
                      Delete
                    </Button>
                  )}
                </Box>

                {/* Quick Actions Button */}
                <Box sx={{ display: 'flex', justifyContent: 'flex-start' }}>
                  <Button
                    size="small"
                    variant="text"
                    onClick={() => toggleQuickActions(user.id)}
                    sx={{
                      fontSize: '0.7rem',
                      py: 0.25,
                      color: '#333232',
                      fontWeight: 500,
                      textTransform: 'none',
                      borderRadius: '4px',
                      '&:hover': {
                        backgroundColor: '#f8fafc',
                        color: '#64748b'
                      }
                    }}
                    startIcon={expandedUsers[user.id] ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
                  >
                    Quick Actions ({expandedUsers[user.id] ? 'less' : 'more'})
                  </Button>
                </Box>

                {/* Toggleable Quick Actions */}
                <Collapse in={expandedUsers[user.id]} timeout={300}>
                  <Box sx={{
                    borderTop: '1px solid #f1f5f9',
                    pt: 2,
                    mt: 2,
                    display: 'flex',
                    gap: 1,
                    flexDirection: 'column'
                  }}>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => openResendInvitationConfirm(user.id, user.email || '')}
                        disabled={!hasPermission?.("update_users") || !canActOnUser?.("update_users", user?.role)}
                        sx={{
                          fontSize: '0.7rem',
                          py: 0.25,
                          px: 1,
                          color: '#64748b',
                          fontWeight: 500,
                          '&:hover': {
                            backgroundColor: '#f8fafc',
                            color: '#475569'
                          },
                          '&:disabled': {
                            color: '#cbd5e1',
                            backgroundColor: 'transparent',
                            cursor: 'not-allowed'
                          }
                        }}
                        startIcon={<MailIcon sx={{ fontSize: '0.75rem' }} />}
                      >
                        Reinvite
                      </Button>
                      <Button
                        size="small"
                        variant="text"
                        onClick={() => openReset2FAConfirm(user.id, user.email || '')}
                        disabled={!hasPermission?.("update_users") || !canActOnUser?.("update_users", user?.role)}
                        sx={{
                          fontSize: '0.7rem',
                          py: 0.25,
                          px: 1,
                          color: '#64748b',
                          fontWeight: 500,
                          '&:hover': {
                            backgroundColor: '#f8fafc',
                            color: '#475569'
                          },
                          '&:disabled': {
                            color: '#cbd5e1',
                            backgroundColor: 'transparent',
                            cursor: 'not-allowed'
                          }
                        }}
                        startIcon={<VpnKey fontSize="small" />}
                      >
                        
                        Reset 2FA
                      </Button>
                    </Box>
                  </Box>
                </Collapse>
              </CardContent>
            </Card>
          </Box>
        ))}
      </Box>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="admin-pagination-container">
          <button
            className="admin-pagination-btn prev-btn"
            onClick={handlePrevPage}
            disabled={currentPage === 1}
          >
            Previous
          </button>
          
          <div className="admin-pagination-numbers">
            {getPaginationNumbers(currentPage, totalPages).map((pageNumber, index) => {
              if (pageNumber === '...') {
                return (
                  <span key={`ellipsis-${index}`} className="admin-pagination-ellipsis">
                    ...
                  </span>
                );
              }
              return (
                <button
                  key={pageNumber}
                  className={`admin-pagination-number ${currentPage === pageNumber ? 'active' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handlePageChange(pageNumber);
                  }}
                  type="button"
                >
                  {pageNumber}
                </button>
              );
            })}
          </div>
          
          <button
            className="admin-pagination-btn next-btn"
            onClick={handleNextPage}
            disabled={currentPage === totalPages}
          >
            Next
          </button>
        </div>
      )}

      {/* Empty State */}
      {/* {filteredUsers.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 8 }}>
          <Avatar sx={{
            bgcolor: 'grey.300',
            width: 64,
            height: 64,
            margin: '0 auto 16px',
            fontSize: '2rem'
          }}>
            <PersonIcon sx={{ fontSize: '2rem' }} />
          </Avatar>
          <Typography variant="h6" component="div" gutterBottom>
            {searchTerm ? 'No Users Found' : 'No Users Yet'}
          </Typography>
          <Typography variant="body2" color="text.secondary" component="div" sx={{ mb: 3 }}>
            {searchTerm
              ? 'No users match your search criteria.'
              : 'Create your first user to get started.'
            }
          </Typography>
          {!searchTerm && (
            <Button
              variant="contained"
              startIcon={<PersonIcon />}
              onClick={() => setShowCreateForm(true)}
            >
              Create First User
            </Button>
          )}
        </Box>
      )} */}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteConfirm.open}
        onClose={closeDeleteConfirm}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Confirm Delete User
          <IconButton
            aria-label="close"
            onClick={closeDeleteConfirm}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete the user <strong>{deleteConfirm.userName}</strong>? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDeleteConfirm} color="primary">
            Cancel
          </Button>
          <Button onClick={confirmDelete} color="error" variant="contained">
            Delete User
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reset 2FA Confirmation Dialog */}
      <Dialog
        open={reset2FAConfirm.open}
        onClose={closeReset2FAConfirm}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Confirm Reset 2FA
          <IconButton
            aria-label="close"
            onClick={closeReset2FAConfirm}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            Are you sure you want to reset Google Authenticator for <strong>{reset2FAConfirm.userName}</strong>?
          </Typography>
          <Typography variant="body2" color="text.secondary">
            ⚠️ This action will reset the Google Authenticator setup for this user.
            The user will need to set up Google Authenticator again on their next login.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Please ensure the user is informed before proceeding with this action.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeReset2FAConfirm} color="primary">
            Cancel
          </Button>
          <Button onClick={confirmReset2FA} color="warning" variant="contained">
            Reset 2FA
          </Button>
        </DialogActions>
      </Dialog>

      {/* Resend Invitation Confirmation Dialog */}
      <Dialog
        open={resendInvitationConfirm.open}
        onClose={closeResendInvitationConfirm}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          Confirm Resend Invitation
          <IconButton
            aria-label="close"
            onClick={closeResendInvitationConfirm}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            Are you sure you want to resend the invitation email to <strong>{resendInvitationConfirm.userName}</strong>?
          </Typography>
          <Typography variant="body2" color="text.secondary">
            📧 A new temporary password will be generated and sent to the user's email address.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            The user's current password will be replaced with the new temporary password.
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Please ensure the user is informed before proceeding with this action.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeResendInvitationConfirm} color="primary">
            Cancel
          </Button>
          <Button onClick={confirmResendInvitation} color="success" variant="contained" startIcon={<MailIcon />}>
            Resend Invitation
          </Button>
        </DialogActions>
      </Dialog>

      {/* Domain Restricted Warning Modal */}
      {showDomainWarningDialog && (
        <div style={modalStyles.overlay} onClick={handleDomainWarningCancel}>
          <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <h2 style={modalStyles.title}>Domain Restricted</h2>
              <button style={modalStyles.closeBtn} onClick={handleDomainWarningCancel}>
                <X fontSize="small" />
              </button>
            </div>

            <p style={modalStyles.message}>
              Email domain <span style={modalStyles.highlight}>'{domainWarning?.domain}'</span> is restricted. Please use your corporate email address.
            </p>

            <div style={modalStyles.actions}>
              <button 
                style={modalStyles.understandBtn}
                onClick={handleDomainWarningConfirm}
                onMouseEnter={(e) => e.target.style.background = modalStyles.understandBtnHover.background}
                onMouseLeave={(e) => e.target.style.background = modalStyles.understandBtn.background}
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default UserManagement;
