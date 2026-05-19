import React, { useEffect, useState, useRef } from 'react';
import {
  Box,
  Typography,
  Breadcrumbs,
  Link,
  Button,
  Card,
  CardContent,
  TextField,
  Chip,
  CircularProgress,
  Paper,
  Grid,
  IconButton,
  Tooltip,
  Avatar,
  Dialog,
  DialogTitle,
  DialogContent
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Refresh as RefreshIcon,
  ContentCopy as CopyIcon,
  Delete as DeleteIcon,
  DeleteOutline as DeleteOutlineIcon,
  PersonRemove as PersonRemoveIcon,
  Save as SaveIcon,
  ContentCopy as ContentCopyIcon,
  Done as DoneIcon,
  Settings as SettingsIcon,
  People as PeopleIcon,
  ElectricalServices as ElectricalServicesIcon,
  Person as PersonIcon,
  Science as ScienceIcon,
  Business as Building2,
  Edit as EditIcon,
  Close as CloseIcon,
  Add as AddIcon,
} from '@mui/icons-material';
import UserManagement from './UserManagement';
import AdminUsersManagement from './AdminUsersManagement';
import EnhancedConnectorManagement from './EnhancedConnectorManagement';
import TenantLabView from './TenantLabView';
import CompanyForm from './CompanyForm';
import { useNavigate } from 'react-router-dom';
import { logError } from '../../../common/utils/errorHandler';
import { useSuperAdminPermissions } from '../../../common/hooks/useSuperAdminPermissions';

const TenantDetailView = ({ 
  selectedCompany, 
  isSuper, 
  detailTab, 
  users, 
  usersPagination,
  fetchUsersList,
  fetchAdminUsersList,
  adminUser, 
  connectorLoading, 
  tenantLoading, 
  lastRefreshedAt, 
  companyNameDraft, 
  onBackToCompanies, 
  onBackToLanding, 
  onRefreshTenantData, 
  onCopyTenantId, 
  onDetailTabChange, 
  onCompanyNameDraftChange, 
  onSaveName, 
  onDeleteCompany, 
  onRemoveAdmin,
  onUsersUpdate,
  onCompaniesUpdate,
  onCompanyInfoUpdate,
  onConnectorsUpdate,
  onShowSuccess,
  onShowError,
  currentTenant,
  token,
  catalogById,
  // Connector management props
  purchasedCatalog,
  marketplaceCatalog,
  filteredPurchasedCatalog,
  filteredMarketplaceCatalog,
  selectedMarketConns,
  selectedPurchasedConns,
  connectorRequests,
  filteredConnectorRequests,
  connectorBusy,
  requestBusyId,
  connectorSubTab,
  connectorSearch,
  connectorTypeFilter,
  connectorSort,
  connectorDensity,
  notificationSearch,
  notificationStatusFilter,
  notificationSort,
  connectorTypeOptions,
  canManageConnectors,
  onConnectorSubTabChange,
  onConnectorSearchChange,
  onConnectorTypeFilterChange,
  onConnectorSortChange,
  onConnectorDensityChange,
  onNotificationSearchChange,
  onNotificationStatusFilterChange,
  onNotificationSortChange,
  onToggleMarketplaceSelection,
  onTogglePurchasedSelection,
  onSelectAllFilteredMarketplace,
  onSelectAllFilteredPrebuilt,
  onClearMarketplaceSelection,
  onClearPrebuiltSelection,
  onPurchaseSelectedConnectors,
  onMoveSelectedToMarketplace,
  onConnectorRequestDecision,
  onToggleRequestSelection,
  onSelectAllPendingRequests,
  onClearSelectedRequests,
  onBulkConnectorRequestDecision,
  selectedRequestIds,
  onRefreshData,
  onMarketplaceUpdate
}) => {
  const { hasPermission } = useSuperAdminPermissions();
  const [copied, setCopied] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [isEditingCompanyName, setIsEditingCompanyName] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const editFieldRef = useRef(null);

  // Handle edit company dialog
  const handleEditCompany = () => {
    setShowEditDialog(true);
  };

  const handleCloseEditDialog = () => {
    setShowEditDialog(false);
  };

  // Validation function
  const validateCompanyName = (name) => {
    if (!name || name.trim() === '') {
      return 'Company name is required';
    }
    if (name.trim().length < 2) {
      return 'Company name must be at least 2 characters';
    }
    if (name.trim().length > 100) {
      return 'Company name must be less than 100 characters';
    }
    if (!/^[a-zA-Z0-9\s\-_.&]+$/.test(name.trim())) {
      return 'Company name can only contain letters, numbers, spaces, hyphens, dots, underscores, and ampersands';
    }
    return '';
  };

  // Handle company name change when selectedCompany updates
  useEffect(() => {
    if (selectedCompany && !isEditingCompanyName) {
      onCompanyNameDraftChange(selectedCompany.name || '');
    }
  }, [selectedCompany?.name, isEditingCompanyName, onCompanyNameDraftChange]);

  // Handle company name change with validation
  const handleCompanyNameChange = (value) => {
    onCompanyNameDraftChange(value);
    const error = validateCompanyName(value);
    setValidationErrors(prev => ({
      ...prev,
      companyName: error
    }));
  };

  // Handle company name edit
  const handleCompanyNameEdit = () => {
    if (isSuper) {
      setIsEditingCompanyName(true);
      onCompanyNameDraftChange(selectedCompany?.name || '');
      setValidationErrors(prev => ({ ...prev, companyName: '' }));
    }
  };

  // Handle save company name
  const handleSaveCompanyName = () => {
    const error = validateCompanyName(companyNameDraft);
    if (!error) {
      onSaveName();
      setIsEditingCompanyName(false);

    } else {
      setValidationErrors(prev => ({ ...prev, companyName: error }));
    }
  };

  // Handle cancel company name edit
  const handleCancelCompanyNameEdit = () => {
    setIsEditingCompanyName(false);
    onCompanyNameDraftChange(selectedCompany?.name || '');
    setValidationErrors(prev => ({ ...prev, companyName: '' }));
  };

  // Handle click outside to close edit mode
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (isEditingCompanyName && editFieldRef.current && !editFieldRef.current.contains(event.target)) {
        handleCancelCompanyNameEdit();
      }
    };

    if (isEditingCompanyName) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isEditingCompanyName, selectedCompany?.name]);

  // Check if form is valid
  const isFormValid = () => {
    return !validationErrors.companyName && companyNameDraft && companyNameDraft.trim().length > 0;
  };

  const handleCopyTenantId = () => {
    if (onCopyTenantId) {
      onCopyTenantId();
      setCopied(true);
      // Reset copied state after 2 seconds
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Box sx={{ px: 4 }}>
      {/* Modern Header Section */}
      <CardContent>
        {/* Breadcrumbs - Only for super admin */}
        {isSuper && (
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
            <Breadcrumbs>
              <Link 
                component="button" 
                variant="body2" 
                onClick={onBackToCompanies}
                sx={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: 1, 
                  textDecoration: 'underline',
                  color: '#8b5cf6',
                  fontWeight: 600,
                  backgroundColor: 'rgba(139, 92, 246, 0.05)',
                  px: 2,
                  py: 0.5,
                  borderRadius: '6px',
                  transition: 'all 0.2s ease',
                  '&:hover': { 
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    transform: 'translateY(-1px)'
                  }
                }}
              >
                <ArrowBackIcon fontSize="small" />
                Companies
              </Link>
              <Typography variant="body2" color="text.primary" fontWeight={500}>
                {selectedCompany?.name || 'Your Company'}
              </Typography>
            </Breadcrumbs>
            <Box sx={{ display: 'flex', gap: 1 }}>
              {hasPermission?.("update_companies") && (
              <Tooltip title="Edit company details">
                <IconButton 
                  color="primary"
                  onClick={handleEditCompany}
                  sx={{ 
                    p: 1.5,
                    '&:hover': {
                      backgroundColor: 'rgba(25, 118, 210, 0.04)',
                      transform: 'translateY(-1px)',
                      boxShadow: '0 4px 12px rgba(25, 118, 210, 0.15)'
                    },
                    transition: 'all 0.2s ease'
                  }}
                >
                  <SettingsIcon />
                </IconButton>
              </Tooltip>
              )}
              {hasPermission?.("delete_companies") && (
              <Tooltip title="Delete Company">
                <IconButton 
                  color="error" 
                  onClick={onDeleteCompany}
                  sx={{ 
                    p: 1.5,
                    '&:hover': {
                      backgroundColor: 'rgba(239, 68, 68, 0.1)',
                      transform: 'scale(1.05)'
                    },
                    transition: 'all 0.2s ease'
                  }}
                >
                  <DeleteOutlineIcon />
                </IconButton>
              </Tooltip>
            )}
            </Box>
          </Box>
        )}

        {/* Edit button for org admin */}
        {!isSuper && hasPermission?.("update_companies") && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 3 }}>
            <Tooltip title="Edit company details">
              <IconButton 
                color="primary"
                onClick={handleEditCompany}
                sx={{ 
                  p: 1.5,
                  '&:hover': {
                    backgroundColor: 'rgba(25, 118, 210, 0.04)',
                    transform: 'translateY(-1px)',
                    boxShadow: '0 4px 12px rgba(25, 118, 210, 0.15)'
                  },
                  transition: 'all 0.2s ease'
                }}
              >
                <SettingsIcon />
              </IconButton>
            </Tooltip>
          </Box>
        )}
        
        {/* Company Header with Icon */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mb: 4, ml:5 }}>
          <Box sx={{
            width: 56,
            height: 56,
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 20px rgba(139, 92, 246, 0.2)'
          }}>
            <Building2 size={28} style={{ color: '#ffffff' }} />
          </Box>
          <Box sx={{ flex: 1 }}>
            {isEditingCompanyName && isSuper ? (
              <Box ref={editFieldRef} sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                <TextField
                  value={companyNameDraft}
                  onChange={(e) => handleCompanyNameChange(e.target.value)}
                  placeholder="Enter company name"
                  variant="outlined"
                  size="small"
                  error={!!validationErrors.companyName}
                  helperText={validationErrors.companyName}
                  sx={{
                    flex: 1,
                    maxWidth: 400,
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '8px',
                      '&:hover fieldset': {
                        borderColor: '#8b5cf6',
                      },
                      '&.Mui-focused fieldset': {
                        borderColor: '#8b5cf6',
                        borderWidth: '2px',
                      },
                      '&.Mui-error fieldset': {
                        borderColor: '#ef4444',
                        borderWidth: '2px',
                      },
                    },
                  }}
                />
                <Button
                  variant="contained"
                  size="small"
                  startIcon={<SaveIcon />}
                  onClick={handleSaveCompanyName}
                  disabled={!isFormValid()}
                  sx={{
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    '&:hover': {
                      background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                    },
                    borderRadius: '8px',
                  }}
                >
                  Save
                </Button>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<CloseIcon />}
                  onClick={handleCancelCompanyNameEdit}
                  sx={{
                    borderColor: '#6b7280',
                    color: '#6b7280',
                    '&:hover': {
                      borderColor: '#4b5563',
                      backgroundColor: 'rgba(107, 114, 128, 0.05)',
                    },
                    borderRadius: '8px',
                  }}
                >
                  Cancel
                </Button>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
                <Typography 
                  variant="h6" 
                  fontWeight={600} 
                  sx={{ 
                    color: '#1f2937'
                  }}
                >
                  {selectedCompany?.name || 'Your Company'}
                </Typography>
                {isSuper && hasPermission?.("update_companies") && (
                  <Tooltip title="Edit company name">
                    <IconButton
                      size="small"
                      onClick={handleCompanyNameEdit}
                      sx={{
                        p: 0.5,
                        '&:hover': {
                          backgroundColor: 'rgba(25, 118, 210, 0.04)',
                        },
                      }}
                    >
                      <EditIcon fontSize="small" sx={{ color: '#6b7280' }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Box>
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
                  Tenant ID:
                </Typography>
                <Chip 
                  label={selectedCompany?.id || currentTenant} 
                  variant="outlined" 
                  size="small"
                  sx={{ 
                    fontFamily: 'monospace', 
                    fontSize: '0.8rem', 
                    fontWeight: 600,
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    borderColor: '#8b5cf6',
                    color: '#8b5cf6'
                  }}
                />
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, position: 'relative' }}>
                  <IconButton 
                    size="small" 
                    onClick={handleCopyTenantId} 
                    sx={{ 
                      p: 0.75,
                      '&:hover': { backgroundColor: 'rgba(139, 92, 246, 0.1)' },
                      transition: 'all 0.2s ease'
                    }}
                    title={copied ? "Copied!" : "Copy tenant ID"}
                  >
                    {copied ? (
                      <DoneIcon fontSize="small" sx={{ color: '#10b981' }} />
                    ) : (
                      <ContentCopyIcon fontSize="small" sx={{ color: '#6b7280' }} />
                    )}
                  </IconButton>
                  {copied && (
                    <Box
                      sx={{
                        position: 'absolute',
                        top: '50%',
                        left: 32,
                        transform: 'translateY(-50%)',
                        backgroundColor: '#10b981',
                        color: 'white',
                        px: 1.5,
                        py: 0.5,
                        borderRadius: 1,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                        zIndex: 10,
                        animation: 'fadeIn 0.2s ease-in',
                        '&::after': {
                          content: '""',
                          position: 'absolute',
                          top: '50%',
                          left: -4,
                          transform: 'translateY(-50%)',
                          width: 0,
                          height: 0,
                          borderTop: '4px solid transparent',
                          borderBottom: '4px solid transparent',
                          borderRight: '4px solid #10b981',
                        }
                      }}
                    >
                      copied!
                    </Box>
                  )}
                </Box>
              </Box>
            </Box>
          </Box>
          
          {/* Show refresh controls only for super admin */}
          {isSuper && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
              <Button
                variant="outlined"
                size="medium"
                startIcon={<RefreshIcon />}
                onClick={onRefreshTenantData}
                disabled={tenantLoading}
                sx={{
                  borderColor: '#8b5cf6',
                  color: '#8b5cf6',
                  '&:hover': {
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    borderColor: '#7c3aed'
                  },
                  transition: 'all 0.2s ease'
                }}
              >
                Refresh
              </Button>
              {lastRefreshedAt && (
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.75rem' }}>
                  Last refreshed: {new Date(lastRefreshedAt).toLocaleString()}
                </Typography>
              )}
            </Box>
          )}
        </Box>
      </CardContent>
      <CardContent>

      {/* Modern Tabs Section */}
      <Box className="detail-tabs-shell" sx={{ 
        mb: 3,
        display: 'flex',
        justifyContent: 'flex-start'
      }}>
        <Box sx={{
          display: 'inline-flex',
          height: 45,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '20px',
          backgroundColor: '#a1a1a180',
          padding: '3px 4px',
          gap: '0px',
          color: '#ffffff'
        }}>
          <Box sx={{ display: 'flex', gap: '0px' }}>
            <Box
              onClick={() => onDetailTabChange('admin')}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                whitespace: 'nowrap',
                borderRadius: '17px',
                px: 2,
                py: 1,
                fontSize: '0.875rem',
                fontWeight: 500,
                transition: 'all 0.2s ease',
                cursor: 'pointer',
                backgroundColor: detailTab === 'admin' ? '#ffffff' : 'transparent',
                color: detailTab === 'admin' ? '#202124' : '#5f6368',
                boxShadow: detailTab === 'admin' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                '&:hover': {
                  backgroundColor: detailTab === 'admin' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                  color: detailTab === 'admin' ? '#202124' : '#3c4043'
                },
                '&:focus-visible': {
                  outline: 'none',
                  boxShadow: detailTab === 'admin' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                }
              }}
            >
              <SettingsIcon sx={{ fontSize: 18, mr: 1.5, color: detailTab === 'admin' ? '#202124' : '#5f6368' }} />
              Admin Details
            </Box>
            <Box
              onClick={() => onDetailTabChange('users')}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                whitespace: 'nowrap',
                borderRadius: '17px',
                px: 2,
                py: 1,
                fontSize: '0.875rem',
                fontWeight: 500,
                transition: 'all 0.2s ease',
                cursor: 'pointer',
                backgroundColor: detailTab === 'users' ? '#ffffff' : 'transparent',
                color: detailTab === 'users' ? '#202124' : '#5f6368',
                boxShadow: detailTab === 'users' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                '&:hover': {
                  backgroundColor: detailTab === 'users' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                  color: detailTab === 'users' ? '#202124' : '#3c4043'
                },
                '&:focus-visible': {
                  outline: 'none',
                  boxShadow: detailTab === 'users' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                }
              }}
            >
              <PeopleIcon sx={{ fontSize: 18, mr: 1.5, color: detailTab === 'users' ? '#202124' : '#5f6368' }} />
              Users
            </Box>
            {isSuper && (
              <Box
                onClick={() => onDetailTabChange('connectors')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  whitespace: 'nowrap',
                  borderRadius: '17px',
                  px: 2,
                  py: 1,
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  backgroundColor: detailTab === 'connectors' ? '#ffffff' : 'transparent',
                  color: detailTab === 'connectors' ? '#202124' : '#5f6368',
                  boxShadow: detailTab === 'connectors' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                  '&:hover': {
                    backgroundColor: detailTab === 'connectors' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                    color: detailTab === 'connectors' ? '#202124' : '#3c4043'
                  },
                  '&:focus-visible': {
                    outline: 'none',
                    boxShadow: detailTab === 'connectors' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                  }
                }}
              >
                <ElectricalServicesIcon sx={{ fontSize: 18, mr: 1.5, color: detailTab === 'connectors' ? '#202124' : '#5f6368' }} />
                Connectors
              </Box>
            )}
            {isSuper && (
              <Box
                onClick={() => onDetailTabChange('lab')}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  whitespace: 'nowrap',
                  borderRadius: '17px',
                  px: 2,
                  py: 1,
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  backgroundColor: detailTab === 'lab' ? '#ffffff' : 'transparent',
                  color: detailTab === 'lab' ? '#202124' : '#5f6368',
                  boxShadow: detailTab === 'lab' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                  '&:hover': {
                    backgroundColor: detailTab === 'lab' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                    color: detailTab === 'lab' ? '#202124' : '#3c4043'
                  },
                  '&:focus-visible': {
                    outline: 'none',
                    boxShadow: detailTab === 'lab' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                  }
                }}
              >
                <ScienceIcon sx={{ fontSize: 18, mr: 1.5, color: detailTab === 'lab' ? '#202124' : '#5f6368' }} />
                Lab
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      {/* Admin Details Tab */}
      {detailTab === 'admin' && (
        <Box className="tenant-detail-content " sx={{ p: 2,ml:4 }}>
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <Card className="tenant-detail-card" sx={{ 
                p: 0, 
                borderRadius: '0.5rem', 
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.06)',
                border: '1px solid #e5e7eb'
              }}>
                <CardContent sx={{ p: 2 }}>            
                  
                  {/* Admin Users Management */}
                  <AdminUsersManagement
                    fetchAdminUsersList={fetchAdminUsersList}
                    currentTenant={selectedCompany?.id || currentTenant}
                    token={token}
                    onShowSuccess={onShowSuccess}
                    onShowError={onShowError}
                  />
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </Box>
      )}

      {/* Users Tab */}
      {detailTab === 'users' && (
        <Box sx={{ p: 2,ml:4 }} className="border rounded-md">
          {tenantLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
              <CircularProgress />
            </Box>
          ) : (
            <UserManagement
              users={users}
              usersPagination={usersPagination}
              fetchUsersList={fetchUsersList}
              onUpdate={onUsersUpdate}
              onRefreshUsers={onRefreshTenantData}
              currentTenant={selectedCompany?.id || currentTenant}
              token={token}
              onShowSuccess={onShowSuccess}
              onShowError={onShowError}
              adminUser={adminUser}
              isSuper={isSuper}
            />
          )}
        </Box>
      )}

      {/* Connectors Tab */}
      {isSuper && detailTab === 'connectors' && (
        <Box sx={{ p: 2,ml:4}} className="border rounded-md">
          {connectorLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
              <CircularProgress />
            </Box>
          ) : (
            <EnhancedConnectorManagement
              users={users}
              purchasedCatalog={purchasedCatalog}
              marketplaceCatalog={marketplaceCatalog}
              filteredPurchasedCatalog={filteredPurchasedCatalog}
              filteredMarketplaceCatalog={filteredMarketplaceCatalog}
              selectedMarketConns={selectedMarketConns}
              selectedPurchasedConns={selectedPurchasedConns}
              connectorRequests={connectorRequests}
              filteredConnectorRequests={filteredConnectorRequests}
              connectorLoading={connectorLoading}
              connectorBusy={connectorBusy}
              requestBusyId={requestBusyId}
              connectorSubTab={connectorSubTab}
              connectorSearch={connectorSearch}
              connectorTypeFilter={connectorTypeFilter}
              connectorSort={connectorSort}
              connectorDensity={connectorDensity}
              notificationSearch={notificationSearch}
              notificationStatusFilter={notificationStatusFilter}
              notificationSort={notificationSort}
              connectorTypeOptions={connectorTypeOptions}
              canManageConnectors={canManageConnectors}
              currentTenant={selectedCompany?.id || currentTenant}
              token={token}
              catalogById={catalogById}
              onConnectorSubTabChange={onConnectorSubTabChange}
              onConnectorSearchChange={onConnectorSearchChange}
              onConnectorTypeFilterChange={onConnectorTypeFilterChange}
              onConnectorSortChange={onConnectorSortChange}
              onConnectorDensityChange={onConnectorDensityChange}
              onNotificationSearchChange={onNotificationSearchChange}
              onNotificationStatusFilterChange={onNotificationStatusFilterChange}
              onNotificationSortChange={onNotificationSortChange}
              onToggleMarketplaceSelection={onToggleMarketplaceSelection}
              onTogglePurchasedSelection={onTogglePurchasedSelection}
              onSelectAllFilteredMarketplace={onSelectAllFilteredMarketplace}
              onSelectAllFilteredPrebuilt={onSelectAllFilteredPrebuilt}
              onClearMarketplaceSelection={onClearMarketplaceSelection}
              onClearPrebuiltSelection={onClearPrebuiltSelection}
              onPurchaseSelectedConnectors={onPurchaseSelectedConnectors}
              onMoveSelectedToMarketplace={onMoveSelectedToMarketplace}
              onConnectorRequestDecision={onConnectorRequestDecision}
              onToggleRequestSelection={onToggleRequestSelection}
              onSelectAllPendingRequests={onSelectAllPendingRequests}
              onClearSelectedRequests={onClearSelectedRequests}
              onBulkConnectorRequestDecision={onBulkConnectorRequestDecision}
              selectedRequestIds={selectedRequestIds}
              onConnectorsUpdate={onConnectorsUpdate}
              onRefreshData={onRefreshData}
              onMarketplaceUpdate={onMarketplaceUpdate}
            />
          )}
        </Box>
      )}

      {/* Lab Tab */}
      {isSuper && detailTab === 'lab' && (
        <Box sx={{ p: 2,ml:4 }} className="border rounded-md">
          <TenantLabView
            tenantId={selectedCompany?.id || currentTenant}
            token={token}
          />
        </Box>
      )}
      </CardContent>

      {/* Edit Company Dialog */}
      <Dialog
        open={showEditDialog}
        onClose={handleCloseEditDialog}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            width: "900px",
            maxWidth: "95vw",
          }
        }}
      >
        <DialogTitle>
          Edit Company: {selectedCompany?.name || ''}
          <IconButton
            aria-label="close"
            onClick={handleCloseEditDialog}
            sx={{
              position: "absolute",
              right: 8,
              top: 8,
              color: (theme) => theme.palette.grey[500],
            }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent>
          {selectedCompany && (
            <CompanyForm
              setCompanies={onCompaniesUpdate}
              setCompanyInfo={onCompanyInfoUpdate}
              token={token}
              connectorCatalog={[]} // This might need to be passed from parent
              editMode={true}
              companyData={selectedCompany}
              isSuper={isSuper}
              onSuccess={(tenantId) => {
                handleCloseEditDialog();
                onRefreshTenantData?.();
                onShowSuccess('Company updated. The company details have been successfully updated.');
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default TenantDetailView;
