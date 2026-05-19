import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
// DISABLED: Temporarily remove auth dependency for testing
// import { useAuth } from '../../common/hooks/useAuth';
import { useSuperAdminPermissions } from '../../common/hooks/useSuperAdminPermissions';
import domainService from '../../modules/AdminPanel/services/domainService';

// Material-UI imports
import {
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Typography,
  Box,
  Card,
  CardContent,
  Switch,
  Chip,
  IconButton,
  InputAdornment,
  Pagination,
  Alert,
  Snackbar,
  Select,
  MenuItem,
  FormControl,
  InputLabel
} from '@mui/material';

// Lucide React icons
import {
  Plus as AddIcon,
  Edit as EditIcon,
  Trash2 as DeleteIcon,
  Search as SearchIcon,
  RefreshCw as RefreshIcon,
  Shield as ShieldIcon,
  ShieldOff as ShieldOffIcon,
  AlertTriangle as WarningIcon
} from 'lucide-react';

// Add CSS animation for spin effect
const spinAnimation = `
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

const DomainManagement = () => {
  const { hasPermission } = useSuperAdminPermissions();
  const navigate = useNavigate();
  // Temporarily remove auth dependency for testing
  // const { user, isAuthenticated, hasPermission } = useAuth();
  
  const [domains, setDomains] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalDomains, setTotalDomains] = useState(0);
  const [pageSize] = useState(10);
  const [activeOnly, setActiveOnly] = useState('all'); // 'all', 'active', 'inactive'
  
  // Dialog states
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingDomain, setEditingDomain] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [domainToDelete, setDomainToDelete] = useState(null);
  
  // Form states
  const [newDomain, setNewDomain] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Toast states
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });
  
  // Checkbox selection state
  const [selectedDomains, setSelectedDomains] = useState(new Set());
  const [loadingAction, setLoadingAction] = useState(null);

  // Handle filter change
  const handleFilterChange = (event) => {
    setActiveOnly(event.target.value);
  };

  // Fetch domains
  const fetchDomains = async () => {
    try {
      setLoading(true);
      const skip = (currentPage - 1) * pageSize;
      const activeOnlyParam = activeOnly === 'active' ? true : activeOnly === 'inactive' ? false : undefined;
      const response = await domainService.getRestrictedDomains(skip, pageSize, activeOnlyParam);
      setDomains(response.domains);
      setTotalDomains(response.total);
    } catch (error) {
      setToast({ open: true, message: 'Failed to load restricted domains', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // DISABLED: Remove auth dependency for testing
    // if (isAuthenticated && user?.superadmin) {
      fetchDomains();
    // }
  }, [currentPage, activeOnly]); // Removed auth dependencies

  // Show toast message
  const showToast = (message, severity = 'success') => {
    setToast({ open: true, message, severity });
  };

  // Extract error message from error object
  const getErrorMessage = (error) => {
    if (error.response?.data?.detail) {
      const detail = error.response.data.detail;
      if (Array.isArray(detail)) {
        // Handle Pydantic validation errors
        return detail[0]?.msg || 'Validation error';
      } else if (typeof detail === 'string') {
        return detail;
      } else if (detail?.msg) {
        return detail.msg;
      }
    }
    return error.message || 'An error occurred';
  };

  // Handle create domain
  const handleCreateDomain = async (e) => {
    e.preventDefault();
    
    if (!newDomain.trim()) {
      showToast('Domain is required', 'error');
      return;
    }
    
    try {
      setIsSubmitting(true);
      await domainService.createRestrictedDomain({ domain: newDomain.trim() });
      showToast('Domain restricted successfully');
      setNewDomain('');
      setIsCreateDialogOpen(false);
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to restrict domain', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle update domain
  const handleUpdateDomain = async (e) => {
    e.preventDefault();
    
    if (!editingDomain) return;
    
    try {
      setIsSubmitting(true);
      await domainService.updateRestrictedDomain(editingDomain.id, editingDomain);
      showToast('Domain updated successfully');
      setIsEditDialogOpen(false);
      setEditingDomain(null);
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to update domain', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle delete domain
  const handleDeleteDomain = async () => {
    try {
      await domainService.deleteRestrictedDomain(domainToDelete.id);
      showToast('Domain restriction removed successfully');
      setDeleteDialogOpen(false);
      setDomainToDelete(null);
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to remove domain restriction', 'error');
    }
  };

  // Handle toggle domain status
  const handleToggleDomainStatus = async (domain) => {
    // Show popup before switching
    const action = domain.is_active ? 'deactivating' : 'activating';
    showToast(`Switching ${action} restriction for ${domain.domain}...`, 'info');
    
    try {
      await domainService.updateRestrictedDomain(domain.id, {
        is_active: !domain.is_active
      });
      showToast(`Domain ${domain.is_active ? 'deactivated' : 'activated'} successfully`);
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to update domain status', 'error');
    }
  };

  // Handle checkbox change
  const handleCheckboxChange = (domainId) => {
    const newSelected = new Set(selectedDomains);
    if (newSelected.has(domainId)) {
      newSelected.delete(domainId);
    } else {
      newSelected.add(domainId);
    }
    setSelectedDomains(newSelected);
  };

  // Handle select all
  const handleSelectAll = () => {
    if (selectedDomains.size === filteredDomains.length) {
      setSelectedDomains(new Set());
    } else {
      setSelectedDomains(new Set(filteredDomains.map((domain) => domain.id)));
    }
  };

  // Handle bulk enable/disable
  const handleBulkStatusUpdate = async (isActive) => {
    if (selectedDomains.size === 0) return;

    setLoadingAction(isActive ? 'enable' : 'disable');
    try {
      const updates = Array.from(selectedDomains).map(domainId => 
        domainService.updateRestrictedDomain(domainId, { is_active: isActive })
      );
      await Promise.all(updates);
      
      showToast(`${selectedDomains.size} domain(s) ${isActive ? 'enabled' : 'disabled'} successfully`);
      setSelectedDomains(new Set());
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to update domains', 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  // Handle bulk delete
  const handleBulkDelete = async () => {
    if (selectedDomains.size === 0) return;

    if (!confirm(`Are you sure you want to remove restrictions for ${selectedDomains.size} domain(s)? Users will be able to register with email addresses from these domains.`)) {
      return;
    }

    setLoadingAction('delete');
    try {
      const deletes = Array.from(selectedDomains).map(domainId => 
        domainService.deleteRestrictedDomain(domainId)
      );
      await Promise.all(deletes);
      
      showToast(`${selectedDomains.size} domain restriction(s) removed successfully`);
      setSelectedDomains(new Set());
      fetchDomains();
    } catch (error) {
      showToast(error.response?.data?.detail || 'Failed to remove domain restrictions', 'error');
    } finally {
      setLoadingAction(null);
    }
  };

  // Filter domains based on search
  const filteredDomains = domains.filter(domain =>
    domain.domain.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Pagination
  const totalPages = Math.ceil(totalDomains / pageSize);

  // Temporarily allow access for testing (bypass authentication)
  // if (!isAuthenticated) {
  //   return (
  //     <Box sx={{ p: 3, textAlign: 'center' }}>
  //       <Typography variant="h6" color="error" gutterBottom>
  //         Authentication Required
  //       </Typography>
  //       <Typography variant="body1" gutterBottom>
  //         You need to be logged in to access Domain Management.
  //       </Typography>
  //       <Button 
  //         variant="contained" 
  //         onClick={() => navigate('/login')}
  //         sx={{ mt: 2 }}
  //       >
  //         Go to Login
  //       </Button>
  //     </Box>
  //   );
  // }
  
  // Original check: if (!isAuthenticated || !user?.superadmin) {
  //   return null;
  // }

  return (
    <Box sx={{ p: 2 }}>
      <style>{spinAnimation}</style>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Box>
          <Typography variant="h5" fontWeight="bold" gutterBottom>
            Domain Management
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage restricted email domains for user registration
          </Typography>
        </Box>
        {hasPermission?.("manage_domains") && (
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              variant="contained"
              size="small"
              startIcon={<AddIcon />}
              onClick={() => setIsCreateDialogOpen(true)}
            >
              Restrict Domain
            </Button>
          </Box>
        )}
      </Box>

        <CardContent sx={{ p: 2 }}>
          <Box sx={{ display: 'flex', gap: 2, mb: 2 ,mt:4}}>
            <TextField
              size="small"
              placeholder="Search domains..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              sx={{ width: '50%' }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
            <Box sx={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
              <FormControl size="small" sx={{ minWidth: 120 }}>
                <InputLabel id="filter-label">Filter</InputLabel>
                <Select
                  labelId="filter-label"
                  value={activeOnly}
                  label="Filter"
                  onChange={handleFilterChange}
                  renderValue={(value) => (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {value === 'active' ? <ShieldIcon fontSize="small" /> : 
                       value === 'inactive' ? <ShieldOffIcon fontSize="small" /> : 
                       <ShieldIcon fontSize="small" height={"20px"} />}
                      <span>
                        {value === 'active' ? 'Active Only' : 
                         value === 'inactive' ? 'Inactive Only' : 
                         'Show All'}
                      </span>
                    </Box>
                  )}
                >
                  <MenuItem value="all">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <ShieldIcon fontSize="small" height={"20px"}  />
                      <span>Show All</span>
                    </Box>
                  </MenuItem>
                  <MenuItem value="active">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <ShieldIcon fontSize="small" height={"20px"}  />
                      <span>Active Only</span>
                    </Box>
                  </MenuItem>
                  <MenuItem value="inactive">
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <ShieldOffIcon fontSize="small" height={"20px"}  />
                      <span>Inactive Only</span>
                    </Box>
                  </MenuItem>
                </Select>
              </FormControl>
              <IconButton
                size="small"
                onClick={fetchDomains}
                disabled={loading}
              >
                {loading ? (
                  <RefreshIcon style={{ animation: 'spin 1s linear infinite' }} height={"20px"}/>
                ) : (
                  <RefreshIcon  height={"20px"}/>
                )}
              </IconButton>
            </Box>
          </Box>

          {/* Selection Controls */}
          <div className="relative mb-4 mt-5">
            <div className="flex items-center justify-between ml-[15px]">
              <div className="flex items-center gap-5">
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={
                      selectedDomains.size === filteredDomains.length &&
                      filteredDomains.length > 0
                    }
                    onChange={handleSelectAll}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    style={{ width: "18px", height: "18px" }}
                  />
                  <span className="text-sm text-gray-600">Select All</span>
                </span>

                {selectedDomains.size > 0 && hasPermission?.("manage_domains") && (
                  <>
                    <button
                      onClick={() => handleBulkStatusUpdate(true)}
                      disabled={loadingAction === 'enable'}
                      className="flex items-center gap-1 px-2 py-1 bg-green-50 text-green-700 rounded hover:bg-green-100 disabled:opacity-50 text-sm"
                    >
                      <ShieldIcon className="w-4 h-4" />
                      {loadingAction === 'enable' ? 'Enabling...' : 'Enable'}
                    </button>
                    <button
                      onClick={() => handleBulkStatusUpdate(false)}
                      disabled={loadingAction === 'disable'}
                      className="flex items-center gap-1 px-2 py-1 bg-red-50 text-red-700 rounded hover:bg-red-100 disabled:opacity-50 text-sm"
                    >
                      <ShieldOffIcon className="w-4 h-4" />
                      {loadingAction === 'disable' ? 'Disabling...' : 'Disable'}
                    </button>
                  </>
                )}
              </div>
              
              {/* Remove button on the right side */}
              {selectedDomains.size > 0 && hasPermission?.("manage_domains") && (
                <button
                  onClick={handleBulkDelete}
                  disabled={loadingAction === 'delete'}
                  className="flex items-center gap-1 px-2 py-1 bg-orange-50 text-orange-700 rounded hover:bg-orange-100 disabled:opacity-50 text-sm"
                >
                  <DeleteIcon className="w-4 h-4" />
                  {loadingAction === 'delete' ? 'Removing...' : 'Remove'}
                </button>
              )}
            </div>

            {/* Center section for selected count */}
            <div className="absolute left-1/2 transform -translate-x-1/2 -top-0">
              {selectedDomains.size > 0 && (
                <span className="text-sm text-gray-600 font-medium">
                  {filteredDomains.filter(domain => selectedDomains.has(domain.id)).length} selected
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
              <RefreshIcon style={{ animation: 'spin 1s linear infinite', marginRight: 8 }} />
              <Typography>Loading domains...</Typography>
            </Box>
          ) : (
            <>
              <div className="rounded-lg overflow-hidden mt-6 ">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <tbody className="bg-white divide-y divide-gray-200">
                      {filteredDomains.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-gray-500">
                            {searchTerm ? 'No domains found matching your search' : 'No restricted domains found'}
                          </td>
                        </tr>
                      ) : (
                        filteredDomains.map((domain) => (
                          <tr key={domain.id} className="hover:bg-gray-50 group">
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                checked={selectedDomains.has(domain.id)}
                                onChange={() => handleCheckboxChange(domain.id)}
                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                style={{ width: "16px", height: "16px" }}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <WarningIcon className="w-4 h-4 text-red-500" />
                                <span className="font-medium text-gray-900 text-sm">{domain.domain}</span>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${
                                  domain.is_active 
                                    ? 'bg-red-100 text-red-800' 
                                    : 'bg-gray-100 text-gray-800'
                                }`}
                              >
                                {domain.is_active ? 'Restricted' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-500">
                              {new Date(domain.created_at).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-4">
                                <Switch
                                  size="small"
                                  checked={domain.is_active}
                                  onChange={() => handleToggleDomainStatus(domain)}
                                  disabled={loading || !hasPermission?.("manage_domains")}
                                />
                                {hasPermission?.("manage_domains") && (
                                  <div className="flex items-center gap-2 ml-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                    <IconButton
                                      size="small"
                                      onClick={() => {
                                        setEditingDomain(domain);
                                        setIsEditDialogOpen(true);
                                      }}
                                      className="p-1 hover:bg-gray-100 text-blue-600 hover:text-blue-700"
                                    >
                                      <EditIcon height="20px" />
                                    </IconButton>
                                    <IconButton
                                      size="small"
                                      onClick={() => {
                                        setDomainToDelete(domain);
                                        setDeleteDialogOpen(true);
                                      }}
                                      className="p-1 hover:bg-gray-100 text-red-600 hover:text-red-700"
                                    >
                                      <DeleteIcon height="20px" />
                                    </IconButton>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {totalPages > 1 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 2 }}>
                  <Typography variant="body2" color="text.secondary">
                    Showing {filteredDomains.length} of {totalDomains} domains
                  </Typography>
                  <Pagination
                    count={totalPages}
                    page={currentPage}
                    onChange={(e, value) => setCurrentPage(value)}
                    color="primary"
                    size="small"
                  />
                </Box>
              )}
            </>
          )}
        </CardContent>

      {/* Create Domain Dialog */}
      <Dialog open={isCreateDialogOpen} onClose={() => setIsCreateDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>Restrict Email Domain</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Add a domain to the restricted list. Users with email addresses from this domain 
            will not be able to register or request access.
          </Typography>
          <form onSubmit={handleCreateDomain}>
            <TextField
              autoFocus
              margin="dense"
              label="Domain Name"
              type="text"
              fullWidth
              variant="outlined"
              size="small"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="example.com"
              required
              helperText="Enter the domain name (e.g., gmail.com, yahoo.com)"
            />
          </form>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setIsCreateDialogOpen(false)} size="small">
            Cancel
          </Button>
          <Button onClick={handleCreateDomain} variant="contained" size="small" disabled={isSubmitting}>
            {isSubmitting ? 'Adding...' : 'Restrict Domain'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Domain Dialog */}
      <Dialog open={isEditDialogOpen} onClose={() => setIsEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>Edit Restricted Domain</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Update the domain restriction settings.
          </Typography>
          {editingDomain && (
            <form onSubmit={handleUpdateDomain}>
              <TextField
                autoFocus
                margin="dense"
                label="Domain Name"
                type="text"
                fullWidth
                variant="outlined"
                size="small"
                value={editingDomain.domain}
                onChange={(e) => setEditingDomain({
                  ...editingDomain,
                  domain: e.target.value
                })}
                required
              />
              <Box sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
                <Switch
                  size="small"
                  checked={editingDomain.is_active}
                  onChange={(e) => setEditingDomain({
                    ...editingDomain,
                    is_active: e.target.checked
                  })}
                />
                <Typography variant="body2">Active Restriction</Typography>
              </Box>
            </form>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => {
            setIsEditDialogOpen(false);
            setEditingDomain(null);
          }} size="small">
            Cancel
          </Button>
          <Button onClick={handleUpdateDomain} variant="contained" size="small" disabled={isSubmitting}>
            {isSubmitting ? 'Updating...' : 'Update Domain'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>Remove Domain Restriction</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Typography variant="body2">
            Are you sure you want to remove the restriction for "{domainToDelete?.domain}"? 
            Users will be able to register with email addresses from this domain.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteDialogOpen(false)} size="small">
            Cancel
          </Button>
          <Button onClick={handleDeleteDomain} color="error" variant="contained" size="small">
            Remove Restriction
          </Button>
        </DialogActions>
      </Dialog>

      {/* Toast Notification */}
      <Snackbar
        open={toast.open}
        autoHideDuration={6000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}

      >
        <Alert
          onClose={() => setToast({ ...toast, open: false })}
          severity={toast.severity}
          sx={{ width: '100%' }}
          
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default DomainManagement;
