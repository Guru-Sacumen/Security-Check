import React, { useState, useMemo, useEffect } from 'react';
import { extractErrorMessage, formatDateTime, csvEscape, downloadCsv } from '../utils/adminUtils';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Chip,
  IconButton,
  Grid,
  Checkbox,
  Button,
  TextField,
  Select,
  MenuItem,
  ButtonGroup,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Pagination
} from '@mui/material';
import {
  Delete as DeleteIcon,
  Description as DescriptionIcon,
  ElectricalServices as ElectricalServicesIcon,
  Store as StoreIcon,
  Close as CloseIcon,
  Visibility as VisibilityIcon,
  ContentCopy as ContentCopyIcon,
  Refresh as RefreshIcon,
  Search as SearchIcon,
  Remove as RemoveIcon,
  Add as AddIcon,
  Info as InfoIcon,
  Launch as LaunchIcon,
  Category as CategoryIcon,
  Link as LinkIcon,
  CalendarToday as CalendarTodayIcon,
  Person as PersonIcon,
  Check as CheckIcon,
  Edit as EditIcon
} from '@mui/icons-material';
import CommonSnackbar from '../../../common/components/CommonSnackbar';
import { EditAssetDialog } from '../../integration/components/EditAssetDialog';
import './enhanced-admin.css';
import { connectorsAdminApi } from '../../Integrationlibrary/services/connectors/admin.api';
import { normalizeApiOrigin, withAuth, authenticatedFetch } from '../../../common/utils/apiUtils';
import { useSuperAdminPermissions } from '../../../common/hooks/useSuperAdminPermissions';


const API_ORIGIN = normalizeApiOrigin();
const API_BASE_URL = `${API_ORIGIN}`;
const MARKETPLACE_PAGE_SIZE = 48;

function EnhancedConnectorManagement({
  users,
  purchasedCatalog = [],
  marketplaceCatalog = [],
  filteredPurchasedCatalog = [],
  filteredMarketplaceCatalog = [],
  selectedMarketConns = new Set(),
  selectedPurchasedConns = new Set(),
  connectorRequests = [],
  filteredConnectorRequests = [],
  connectorLoading = false,
  connectorBusy = false,
  requestBusyId = '',
  connectorSubTab = 'installed',
  connectorSearch = '',
  connectorTypeFilter = 'ALL',
  connectorSort = 'asc',
  connectorDensity = 'comfortable',
  notificationSearch = '',
  notificationStatusFilter = 'ALL',
  notificationSort = 'desc',
  connectorTypeOptions = [],
  canManageConnectors = true,
  currentTenant = '',
  token = '',
  catalogById = new Map(),
  onConnectorSubTabChange = () => {},
  onConnectorSearchChange = () => {},
  onConnectorTypeFilterChange = () => {},
  onConnectorSortChange = () => {},
  onConnectorDensityChange = () => {},
  onNotificationSearchChange = () => {},
  onNotificationStatusFilterChange = () => {},
  onNotificationSortChange = () => {},
  onToggleMarketplaceSelection = () => {},
  onTogglePurchasedSelection = () => {},
  onSelectAllFilteredMarketplace = () => {},
  onSelectAllFilteredPrebuilt = () => {},
  onClearMarketplaceSelection = () => {},
  onClearPrebuiltSelection = () => {},
  onPurchaseSelectedConnectors = () => {},
  onMoveSelectedToMarketplace = () => {},
  onConnectorRequestDecision = () => {},
  onToggleRequestSelection = () => {},
  onSelectAllPendingRequests = () => {},
  onClearSelectedRequests = () => {},
  onBulkConnectorRequestDecision = () => {},
  selectedRequestIds = new Set(),
  onConnectorsUpdate = () => {},
  onRefreshData = () => {},
  onMarketplaceUpdate = () => {},
}) {
  const { hasPermission } = useSuperAdminPermissions();

  // Filter marketplace to exclude already installed connectors
  const effectiveMarketplaceCatalog = useMemo(() => {
    const installedConnectorIds = new Set(purchasedCatalog.map(c => c.id || c.connector_id));
    return marketplaceCatalog.filter(connector => !installedConnectorIds.has(connector.id || connector.connector_id));
  }, [marketplaceCatalog, purchasedCatalog]);
  
  const effectiveConnectorRequests = connectorRequests;
  const [showAddConnectorForm, setShowAddConnectorForm] = useState(false);
  const [selectedConnectorForView, setSelectedConnectorForView] = useState(null);
  const [showEditAssetDialog, setShowEditAssetDialog] = useState(false);
  const [selectedConnectorForEdit, setSelectedConnectorForEdit] = useState(null);
  const [isEditingAssets, setIsEditingAssets] = useState(false);
  const [connectorForm, setConnectorForm] = useState({
    name: '',
    connector_id: '',
    type: '',
    category: '',
    logo_url: '',
    external_url: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [deploymentBusyByConnector, setDeploymentBusyByConnector] = useState({});
  const [failedLogoKeys, setFailedLogoKeys] = useState({});
  const [marketplacePage, setMarketplacePage] = useState(1);
  const [connectorCount, setConnectorCount] = useState(0);

  // Get connector count from localStorage
  useEffect(() => {
    try {
      const count = JSON.parse(localStorage.getItem('connector_count') || '0');
      setConnectorCount(count);
    } catch (error) {
      setConnectorCount(0);
    }
  }, []);

  const resolveAssetUrl = (url) => {
    const value = String(url || '').trim();
    if (!value) return '';
    if (
      value.startsWith('http://') ||
      value.startsWith('https://') ||
      value.startsWith('data:') ||
      value.startsWith('blob:')
    ) {
      return value;
    }
    if (value.startsWith('/api/v1/')) return `${API_ORIGIN}${value}`;
    return `${API_BASE_URL}${value.startsWith('/') ? value : `/${value}`}`;
  };

  const isInvalidLogoValue = (value) => {
    const normalized = String(value || '').trim().toLowerCase();
    return (
      !normalized ||
      normalized === 'null' ||
      normalized === 'undefined' ||
      normalized === 'n/a' ||
      normalized === 'na' ||
      normalized === '-'
    );
  };

  const getConnectorLogoUrl = (item, connectorId) => {
    const directLogo =
      item?.logo_url ||
      item?.logoUrl ||
      item?.connector_logo ||
      item?.connector_logo_url;
    if (!isInvalidLogoValue(directLogo)) return resolveAssetUrl(directLogo);

    const preferredKey = item?.connector_id || connectorId || item?.id;
    let catalogEntry = catalogById.get(preferredKey);

    if (!catalogEntry && preferredKey != null) {
      const normalizedKey = String(preferredKey).trim().toLowerCase();
      for (const [key, value] of catalogById.entries()) {
        if (String(key).trim().toLowerCase() === normalizedKey) {
          catalogEntry = value;
          break;
        }
      }
    }

    const itemName = item?.connector_name || item?.name;
    if (!catalogEntry && itemName) {
      const normalizedName = String(itemName).trim().toLowerCase();
      for (const [, value] of catalogById.entries()) {
        if (String(value?.name || '').trim().toLowerCase() === normalizedName) {
          catalogEntry = value;
          break;
        }
      }
    }

    return resolveAssetUrl(catalogEntry?.logo_url || catalogEntry?.logoUrl);
  };

  const getFallbackBadgeText = (value) => {
    const text = String(value || '').trim();
    if (!text) return '?';
    const firstAlphaNum = text.match(/[A-Za-z0-9]/)?.[0];
    return (firstAlphaNum || '?').toUpperCase();
  };

  const totalMarketplacePages = useMemo(
    () => Math.max(1, Math.ceil((filteredMarketplaceCatalog.length || 0) / MARKETPLACE_PAGE_SIZE)),
    [filteredMarketplaceCatalog.length],
  );

  const pagedMarketplaceCatalog = useMemo(() => {
    const start = (marketplacePage - 1) * MARKETPLACE_PAGE_SIZE;
    return filteredMarketplaceCatalog.slice(start, start + MARKETPLACE_PAGE_SIZE);
  }, [filteredMarketplaceCatalog, marketplacePage]);

  useEffect(() => {
    if (marketplacePage > totalMarketplacePages) {
      setMarketplacePage(totalMarketplacePages);
    }
  }, [marketplacePage, totalMarketplacePages]);

  useEffect(() => {
    setMarketplacePage(1);
  }, [connectorSearch, connectorTypeFilter, connectorSort]);

  // Snackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success'
  });

  // Helper functions for snackbar
  const showSuccess = (message) => {
    setSnackbar({
      open: true,
      message,
      severity: 'success'
    });
  };

  const showError = (message) => {
    setSnackbar({
      open: true,
      message,
      severity: 'error',
    });
  };

  const showInfo = (message) => {
    setSnackbar({
      open: true,
      message,
      severity: 'info',
    });
  };

  const closeSnackbar = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };

  const resetConnectorForm = () => {
    setConnectorForm({
      name: '',
      connector_id: '',
      type: '',
      category: '',
      logo_url: '',
      external_url: '',
    });
    setError('');
    setSuccess('');
    setShowAddConnectorForm(false);
  };

  const handleAddConnector = async (e) => {
    e.preventDefault();
    if (!connectorForm.name || !connectorForm.connector_id) {
      showError('Connector name and ID are required');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      const created = await connectorsAdminApi.addTenantConnector(currentTenant, token, connectorForm);
      onConnectorsUpdate([...(purchasedCatalog || []), created]);
      showSuccess('Connector added successfully');
      resetConnectorForm();
      onRefreshData();
    } catch (err) {
      showError(err.message || 'Unable to add connector');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteConnector = async (connectorId) => {
    try {
      await connectorsAdminApi.deleteTenantConnector(currentTenant, connectorId, token);

      const updatedConnectors = (purchasedCatalog || []).filter((c) => {
        const currentId = c?.connector_id || c?.id;
        return String(currentId) !== String(connectorId);
      });
      onConnectorsUpdate(updatedConnectors);
      // Soft reload: only update marketplace without full component refresh
      onMarketplaceUpdate();
      onRefreshData();
      showSuccess('Connector removed successfully');
    } catch (err) {
      showError(err.message || 'Unable to remove connector');
    }
  };

  const normalizeDeploymentStatus = (value) => {
    const normalized = String(value || '').trim().toUpperCase();
    return normalized === 'DEPLOYED' ? 'DEPLOYED' : 'IN_PROGRESS';
  };

  const handleDeploymentStatusChange = async (connectorId, nextStatus) => {
    if (!currentTenant || !connectorId) return;
    const normalized = normalizeDeploymentStatus(nextStatus);

    // Check if assets exist before allowing DEPLOYED status
    if (normalized === 'DEPLOYED') {
      try {
        const apiUrl = normalizeApiOrigin();
        const url = `${apiUrl}/integration/superadmin/tenants/${currentTenant}/connectors/${encodeURIComponent(
          connectorId,
        )}/assets`;
        const response = await authenticatedFetch(url, withAuth(token));

        if (response.ok) {
          const assetsData = await response.json();
          // Check for assets - the structure might have blob, url, or other fields
          const hasGuide = assetsData.guide && (assetsData.guide.blob || assetsData.guide.url || assetsData.guide.size || assetsData.guide.content_type);
          const hasJson = assetsData.json && (assetsData.json.blob || assetsData.json.url || assetsData.json.size || assetsData.json.content_type);

          // Block if EITHER guide OR json is missing - both are required for DEPLOYED status
          if (!hasGuide || !hasJson) {
            // Missing assets, open edit dialog instead
            const connector = purchasedCatalog.find(
              (c) => String(c.connector_id || c.id) === String(connectorId)
            );
            if (connector) {
              const missingAssets = [];
              if (!hasGuide) missingAssets.push('Guide');
              if (!hasJson) missingAssets.push('JSON');
              showInfo(`Connector assets (${missingAssets.join(' and ')}) must be uploaded before marking as Deployed.`);
              openEditAssetDialog(connector);
              return;
            }
          }
        }
      } catch (err) {
        // If we can't check assets, allow the change but log the error
      }
    }

    setDeploymentBusyByConnector((prev) => ({ ...prev, [connectorId]: true }));
    try {
      await connectorsAdminApi.setConnectorDeploymentStatus(currentTenant, connectorId, token, normalized);
      const updatedConnectors = purchasedCatalog.map((connector) => {
        const currentId = connector.connector_id || connector.id;
        if (String(currentId) !== String(connectorId)) return connector;
        return { ...connector, status: normalized };
      });
      onConnectorsUpdate(updatedConnectors);
      showSuccess(
        `Connector ${connectorId} marked as ${normalized === 'DEPLOYED' ? 'deployed' : 'building'}.`,
      );
    } catch (err) {
      showError(err?.message || 'Unable to update deployment status.');
    } finally {
      setDeploymentBusyByConnector((prev) => ({ ...prev, [connectorId]: false }));
    }
  };

  const updateConnectorAssets = async (guideFile, jsonFile) => {
    if (!selectedConnectorForEdit || !currentTenant) return;

    setIsEditingAssets(true);
    try {
      const formData = new FormData();
      if (guideFile) formData.append('guide_file', guideFile);
      if (jsonFile) formData.append('json_file', jsonFile);

      const connectorId = selectedConnectorForEdit.connector_id || selectedConnectorForEdit.id;
      if (!connectorId) throw new Error('Missing connector id');

      const apiUrl = normalizeApiOrigin();
      const fetchOptions = withAuth(token, {
        method: 'PATCH',
        body: formData,
      });

      const response = await authenticatedFetch(
        `${apiUrl}/integration/superadmin/tenants/${currentTenant}/connectors/${encodeURIComponent(
          connectorId,
        )}/assets`,
        fetchOptions
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({message: response.statusText}));
        throw new Error(errorData.detail || errorData.message || 'Failed to update assets');
      }

      showSuccess('Connector assets updated successfully!');
      setShowEditAssetDialog(false);
      setSelectedConnectorForEdit(null);
      
      // Refresh data
      if (onRefreshData) onRefreshData();
    } catch (err) {
      showError(extractErrorMessage(err) || 'Failed to update connector assets');
    } finally {
      setIsEditingAssets(false);
    }
  };

  const openEditAssetDialog = async (connector) => {
    setSelectedConnectorForEdit({ ...connector });
    
    // Fetch current assets
    try {
      const apiUrl = normalizeApiOrigin();
      const url = `${apiUrl}/integration/superadmin/tenants/${currentTenant}/connectors/${encodeURIComponent(
        connector.id || connector.connector_id,
      )}/assets`;
      
      const response = await authenticatedFetch(
        url,
        withAuth(token)
      );
      
      if (response.ok) {
        const assetsData = await response.json();
        setSelectedConnectorForEdit(prev => ({
          ...prev,
          _currentAssets: assetsData
        }));
      } else {
      }
    } catch (err) {
    }
    
    setShowEditAssetDialog(true);
  };

  const downloadCurrentAsset = async (assetType, downloadUrl) => {
    if (!downloadUrl) return;
    try {
      const apiUrl = normalizeApiOrigin();
      const url = downloadUrl.startsWith('http')
        ? downloadUrl
        : `${apiUrl}${downloadUrl.startsWith('/') ? downloadUrl : `/${downloadUrl}`}`;
      const response = await authenticatedFetch(url, withAuth(token));
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: response.statusText }));
        throw new Error(errorData.detail || errorData.message || 'Failed to download file');
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get('content-disposition') || '';
      const filenameMatch = contentDisposition.match(/filename=\"?([^\";]+)\"?/i);
      
      // Try to get filename from Content-Disposition header first
      let filename = filenameMatch?.[1];
      
      // If no filename in header, generate one with appropriate extension based on content type
      if (!filename) {
        const contentType = response.headers.get('content-type') || '';
        let extension = assetType === 'guide' ? 'md' : 'json';
        
        // Derive extension from content type for guide files
        if (assetType === 'guide') {
          const contentTypeLower = contentType.toLowerCase();
          if (contentTypeLower.includes('application/msword') || contentTypeLower.includes('.doc')) {
            extension = 'doc';
          } else if (contentTypeLower.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document') || contentTypeLower.includes('.docx')) {
            extension = 'docx';
          } else if (contentTypeLower.includes('application/pdf') || contentTypeLower.includes('.pdf')) {
            extension = 'pdf';
          } else if (contentTypeLower.includes('text/plain') || contentTypeLower.includes('.txt')) {
            extension = 'txt';
          } else if (contentTypeLower.includes('text/html') || contentTypeLower.includes('.html')) {
            extension = 'html';
          }
        }
        
        const rawName =
          selectedConnectorForEdit?.name ||
          selectedConnectorForEdit?.connector_name ||
          selectedConnectorForEdit?.connector_id ||
          selectedConnectorForEdit?.id ||
          'connector';
        const safeName = String(rawName)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'connector';
        filename = `${safeName}_${assetType}.${extension}`;
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      showSuccess(`${assetType.toUpperCase()} downloaded successfully`);
    } catch (err) {
      showError(extractErrorMessage(err) || 'Failed to download file');
    }
  };

  const exportConnectorSnapshot = () => {
    const rows = [
      ...purchasedCatalog.map((connector) => [
        'Prebuilt',
        connector.connector_id || connector.id,
        connector.name,
        connector.type || connector.category,
      ]),
      ...marketplaceCatalog.map((connector) => [
        'Marketplace',
        connector.id,
        connector.name,
        connector.type,
      ]),
    ];
    downloadCsv(
      `tenant-${currentTenant || 'unknown'}-connector-snapshot.csv`,
      ['Section', 'Connector ID', 'Name', 'Type'],
      rows,
    );
    showSuccess('Connector snapshot exported successfully');
  };

  const exportRequestsSnapshot = () => {
    const rows = connectorRequests.map((request) => [
      request.id,
      request.connector_id,
      request.requested_by,
      request.status,
      formatDateTime(request.created_at),
    ]);
    downloadCsv(
      `tenant-${currentTenant || 'unknown'}-connector-requests.csv`,
      ['Request ID', 'Connector ID', 'Requested By', 'Status', 'Created At'],
      rows,
    );
    showSuccess('Connector requests exported successfully');
  };

  if (['installed', 'marketplace', 'requests'].includes(connectorSubTab)) {
    return (
      <>
        <div className="enhanced-connector-management">
          <div className="connector-management-header" >
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                mb: 3,
                width: "100%",
              }}
              className="connector-governance-shell"
            >
              <Box className="connector-governance-copy">
                <Typography variant="h5" fontWeight={700}>
                  Connector Governance
                </Typography>

                <Typography variant="body2" color="text.secondary" className="connector-governance-subtext">
                  Manage tenant prebuilt entitlements and approval activity.
                </Typography>
              </Box>

              <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
                <Box sx={{ display: "flex", gap: 2 }}>
                  <Card variant="outlined" className="connector-stat-card connector-stat-prebuilt" sx={{ px: 2, py: 1, textAlign: "center" }}>
                    <Typography variant="caption">PREBUILT</Typography>
                    <Typography variant="h6">{purchasedCatalog.length}</Typography>
                  </Card>

                  <Card variant="outlined" className="connector-stat-card connector-stat-marketplace" sx={{ px: 2, py: 1, textAlign: "center" }}>
                    <Typography variant="caption">MARKETPLACE</Typography>
                    <Typography variant="h6">{connectorCount}</Typography>
                  </Card>

                  <Card variant="outlined" className="connector-stat-card connector-stat-pending" sx={{ px: 2, py: 1, textAlign: "center" }}>
                    <Typography variant="caption">PENDING</Typography>
                    <Typography variant="h6">
                      {connectorRequests.filter(r => r.status === "PENDING").length}
                    </Typography>
                  </Card>
                </Box>
              </Box>

            </Box>

          </div>

          {/* Modern Tabs Section */}
          <Box className="connector-tabs-shell" sx={{ 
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
                  onClick={() => onConnectorSubTabChange('installed')}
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
                    backgroundColor: connectorSubTab === 'installed' ? '#ffffff' : 'transparent',
                    color: connectorSubTab === 'installed' ? '#202124' : '#5f6368',
                    boxShadow: connectorSubTab === 'installed' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                    '&:hover': {
                      backgroundColor: connectorSubTab === 'installed' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                      color: connectorSubTab === 'installed' ? '#202124' : '#3c4043'
                    },
                    '&:focus-visible': {
                      outline: 'none',
                      boxShadow: connectorSubTab === 'installed' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                    }
                  }}
                >
                  <ElectricalServicesIcon sx={{ fontSize: 18, mr: 1.5, color: connectorSubTab === 'installed' ? '#202124' : '#5f6368' }} />
                  Installed Connectors ({purchasedCatalog.length})
                </Box>

                <Box
                  onClick={() => onConnectorSubTabChange('requests')}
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
                    backgroundColor: connectorSubTab === 'requests' ? '#ffffff' : 'transparent',
                    color: connectorSubTab === 'requests' ? '#202124' : '#5f6368',
                    boxShadow: connectorSubTab === 'requests' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
                    '&:hover': {
                      backgroundColor: connectorSubTab === 'requests' ? '#ffffff' : 'rgba(0, 0, 0, 0.03)',
                      color: connectorSubTab === 'requests' ? '#202124' : '#3c4043'
                    },
                    '&:focus-visible': {
                      outline: 'none',
                      boxShadow: connectorSubTab === 'requests' ? '0 1px 2px rgba(0, 0, 0, 0.1), 0 1px 3px rgba(0, 0, 0, 0.08), 0 0 0 2px #8b5cf6' : '0 0 0 2px #8b5cf6'
                    }
                  }}
                >
                  <DescriptionIcon sx={{ fontSize: 18, mr: 1.5, color: connectorSubTab === 'requests' ? '#202124' : '#5f6368' }} />
                  Requests ({effectiveConnectorRequests.filter(r => r.status === 'PENDING').length})
                </Box>
              </Box>
            </Box>
          </Box>

          {connectorSubTab === 'installed' && (
            <Box className="connector-tab-section connector-tab-installed">
              {/* Installed Connectors Grid */}
              <Box
                className="connector-tab-grid connector-tab-grid-installed"
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                  gap: 1.75,
                  width: '100%',
                }}
              >
                {purchasedCatalog.length === 0 ? (
                  <Box sx={{ 
                    width: '100%',
                    textAlign: 'center', 
                    py: 8 
                  }}>
                    <Typography variant="h6" gutterBottom>
                      No Connectors Installed
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Browse the marketplace to install connectors.
                    </Typography>
                  </Box>
                ) : (
                  purchasedCatalog.map((connector) => {
                    const connectorName = connector.name || connector.connector_name || 'Unknown Connector';
                    const connectorType = connector.type || connector.category || 'Unknown Type';
                    const connectorStatus = normalizeDeploymentStatus(connector.status);
                    const connectorId = connector.connector_id || connector.id || 'unknown';
                    const isDeployed = connectorStatus === 'DEPLOYED';
                    
                    return (
                    <Box key={connectorId}>
                      <Card
                        variant="outlined"
                        className="connector-tab-card connector-tab-card-installed"
                        sx={{
                          height: '100%',
                          minHeight: 132,
                          borderColor: '#b8cbe0',
                          borderRadius: '12px',
                          boxShadow: 'none',
                          position: 'relative',
                          '&:hover': {
                            borderColor: '#799cc8',
                            boxShadow: '0 8px 18px rgba(50, 76, 120, 0.16)',
                            transform: 'translateY(-1px)',
                          },
                          transition: 'all 0.17s ease',
                        }}
                      >
                        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                          <Box sx={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 0.75 }}>
                            <Tooltip title={hasPermission?.("update_companies") ? "Edit Connector Assets" : "You don't have permission to edit connectors"}>
                              <IconButton
                                size="small"
                                color="warning"
                                onClick={() => openEditAssetDialog(connector)}
                                disabled={!hasPermission?.("update_companies")}
                                sx={{ 
                                  p: 0.5, 
                                  border: '1px solid #fbbf24', 
                                  borderRadius: '6px', 
                                  width: 28, 
                                  height: 28,
                                  '&:disabled': {
                                    borderColor: '#e5e7eb',
                                    color: '#9ca3af'
                                  }
                                }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={hasPermission?.("delete_companies") ? "Remove Connector" : "You don't have permission to delete connectors"}>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => handleDeleteConnector(connectorId)}
                                disabled={!hasPermission?.("delete_companies")}
                                sx={{ 
                                  p: 0.5, 
                                  border: '1px solid #f5c6cb', 
                                  borderRadius: '6px', 
                                  width: 28, 
                                  height: 28,
                                  '&:disabled': {
                                    borderColor: '#e5e7eb',
                                    color: '#9ca3af'
                                  }
                                }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Box>

                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0, mb: 1.25 }}>
                            <Box sx={{ flex: 1, minWidth: 0, pr: 7.5 }}>
                              <Typography
                                variant="body1"
                                className="connector-tab-card-title"
                                sx={{
                                  fontWeight: 700,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  fontSize: '0.9rem'
                                }}
                              >
                                {connectorName}
                              </Typography>
                              <Chip
                                label={`${connectorType} · ${connector.version_name || 'v1.0.0'}`}
                                size="small"
                                sx={{
                                  mt: 0.5,
                                  maxWidth: 'calc(100% - 8px)',
                                  border: '1px solid #d1deef',
                                  background: '#ecf2fa',
                                  color: '#334155',
                                  fontWeight: 700,
                                  fontSize: '0.78rem',
                                }}
                              />
                            </Box>
                          </Box>

                          <Box sx={{ mt: 0.5, display: 'flex', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
                            <Select
                              size="small"
                              value={connectorStatus}
                              disabled={!canManageConnectors || !!deploymentBusyByConnector[connectorId] || !hasPermission?.("update_companies")}
                              onChange={(e) => handleDeploymentStatusChange(connectorId, e.target.value)}
                              sx={{
                                minWidth: 150,
                                fontSize: '0.8rem',
                                '& .MuiOutlinedInput-notchedOutline': {
                                  borderColor: isDeployed ? '#86efac' : '#fcd34d',
                                },
                                '& .MuiSelect-select': {
                                  py: 0.7,
                                  fontWeight: 600,
                                  color: isDeployed ? '#166534' : '#92400e',
                                  backgroundColor: isDeployed ? '#f0fdf4' : '#fffbeb',
                                },
                              }}
                            >
                              <MenuItem value="IN_PROGRESS">Building</MenuItem>
                              <MenuItem value="DEPLOYED">Deployed</MenuItem>
                            </Select>
                            
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<VisibilityIcon />}
                              onClick={() => setSelectedConnectorForView(connector)}
                              sx={{
                                fontSize: '0.75rem',
                                py: 0.5,
                                px: 1.5,
                                borderColor: '#d1deef',
                                color: '#334155',
                                backgroundColor: '#ffffff',
                                borderRadius: '6px',
                                fontWeight: 500,
                                '&:hover': {
                                  backgroundColor: '#f8fafc',
                                  borderColor: '#94a3b8',
                                  color: '#1e293b'
                                }
                              }}
                            >
                              View
                            </Button>
                          </Box>
                        </CardContent>
                      </Card>
                    </Box>
                    );
                  })
                )}
              </Box>
            </Box>
          )}

          {connectorSubTab === 'requests' && (
            <Box className="connector-tab-section connector-tab-requests">
              {/* Requests Grid */}
              <Box
                className="connector-tab-grid connector-tab-grid-requests"
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                  gap: 1.75,
                  width: '100%',
                }}
              >
                {filteredConnectorRequests.length === 0 ? (
                  <Box sx={{ 
                    width: '100%',
                    textAlign: 'center', 
                    py: 8 
                  }}>
                    <Typography variant="h6" gutterBottom>
                      No Connector Requests
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      There are no connector requests at this time.
                    </Typography>
                  </Box>
                ) : (
                  filteredConnectorRequests.map((request) => {
                    const statusRaw = String(request.status || '').toUpperCase();
                    const isPending = statusRaw === 'PENDING';
                    const isApproved = statusRaw === 'APPROVED' || statusRaw === 'GRANTED';
                    const isRejected = statusRaw === 'REJECTED' || statusRaw === 'DECLINED';
                    const requestName =
                      request.connector_name ||
                      request.connector_id ||
                      request.connector?.name ||
                      'Connector Request';
                    return (
                    <Box key={request.id}>
                      <Card
                        variant="outlined"
                        className="connector-tab-card connector-tab-card-requests"
                        sx={{
                          height: '100%',
                          minHeight: 132,
                          borderColor: selectedRequestIds.has(request.id) ? 'primary.main' : '#b8cbe0',
                          borderWidth: selectedRequestIds.has(request.id) ? 2 : 1,
                          borderRadius: '12px',
                          boxShadow: 'none',
                          position: 'relative',
                          '&:hover': {
                            borderColor: '#799cc8',
                            boxShadow: '0 8px 18px rgba(50, 76, 120, 0.16)',
                            transform: 'translateY(-1px)',
                          },
                          transition: 'all 0.17s ease',
                        }}
                      >
                        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                          <Box sx={{ position: 'absolute', top: 10, right: 10 }}>
                            {/* <Checkbox
                              size="small"
                              checked={selectedRequestIds.has(request.id)}
                              onChange={() => onToggleRequestSelection(request.id)}
                              disabled={!canManageConnectors}
                              sx={{ p: 0.25 }}
                            /> */}
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0, mb: 1.25 }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <Typography
                                variant="body1"
                                className="connector-tab-card-title"
                                sx={{
                                  fontWeight: 700,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  fontSize: '0.9rem',
                                  mb: 0.5
                                }}
                              >
                                {requestName}
                              </Typography>
                              <Chip
                                label={formatDateTime(request.created_at) || '-'}
                                size="small"
                                sx={{
                                  maxWidth: '100%',
                                  border: '1px solid #d1deef',
                                  background: '#ecf2fa',
                                  color: '#334155',
                                  fontWeight: 700,
                                  fontSize: '0.72rem',
                                }}
                              />
                            </Box>
                          </Box>

                          {isPending && (
                            <Box sx={{ display: 'flex', gap: 2, mt: 2.5 }}>
                              <Tooltip title={hasPermission?.("approve_connector_requests") ? "Approve" : "You don't have permission to approve requests"}>
                                <IconButton
                                  size="small"
                                  color="success"
                                  onClick={() => onConnectorRequestDecision(request, 'grant')}
                                  disabled={requestBusyId === request.id || !hasPermission?.("approve_connector_requests")}
                                  sx={{
                                    bgcolor: 'success.main',
                                    color: 'white',
                                    '&:hover': { bgcolor: 'success.dark' },
                                    '&:disabled': { bgcolor: 'grey.300', color: 'grey.500' }
                                  }}
                                >
                                  <CheckIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={hasPermission?.("approve_connector_requests") ? "Reject" : "You don't have permission to reject requests"}>
                                <IconButton
                                  size="small"
                                  color="error"
                                  onClick={() => onConnectorRequestDecision(request, 'deny')}
                                  disabled={requestBusyId === request.id || !hasPermission?.("approve_connector_requests")}
                                  sx={{
                                    bgcolor: 'error.main',
                                    color: 'white',
                                    '&:hover': { bgcolor: 'error.dark' },
                                    '&:disabled': { bgcolor: 'grey.300', color: 'grey.500' }
                                  }}
                                >
                                  <CloseIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </Box>
                          )}
                          {!isPending ? (
                            <Box sx={{ display: 'flex', mt: 1.25 }}>
                              <Chip
                                label={isApproved ? 'GRANTED' : isRejected ? 'DECLINED' : 'UNKNOWN'}
                                size="medium"
                                color={isApproved ? 'success' : isRejected ? 'error' : 'default'}
                                sx={{ fontSize: '0.75rem', height: 28, fontWeight: 700 }}
                              />
                            </Box>
                          ) : null}
                        </CardContent>
                      </Card>
                    </Box>
                    );
                  })
                )}
              </Box>
            </Box>
          )}
        </div>
        <CommonSnackbar
          open={snackbar.open}
          onClose={closeSnackbar}
          message={snackbar.message}
          severity={snackbar.severity}
        />

        {/* Connector Details Popup */}
        <Dialog 
          open={!!selectedConnectorForView} 
          onClose={() => setSelectedConnectorForView(null)}
          maxWidth="md"
          fullWidth
        >
          <DialogTitle>
            Connector Details
          </DialogTitle>
          
          <DialogContent>
            {selectedConnectorForView && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, pt: 1 }}>
                {/* Header Section */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mb: 2 }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="h5" fontWeight={600} sx={{ mb: 1 }}>
                      {selectedConnectorForView.name}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                      <Chip 
                        label={selectedConnectorForView.connector_id || selectedConnectorForView.id}
                        variant="outlined"
                        size="small"
                        sx={{ fontFamily: 'monospace' }}
                      />
                      <Chip 
                        label={selectedConnectorForView.type || selectedConnectorForView.category || 'Unknown'}
                        color="primary"
                        variant="filled"
                        size="small"
                      />
                    </Box>
                  </Box>
                </Box>

                {/* Details Grid */}
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <InfoIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Connector ID
                      </Typography>
                    </Box>
                    <Typography variant="body1" sx={{ mb: 2, fontFamily: 'monospace', fontSize: '0.9rem' }}>
                      {selectedConnectorForView.connector_id || selectedConnectorForView.id}
                    </Typography>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <CategoryIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Type/Category
                      </Typography>
                    </Box>
                    <Typography variant="body1" sx={{ mb: 2 }}>
                      {selectedConnectorForView.type || selectedConnectorForView.category || 'Not specified'}
                    </Typography>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <InfoIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Version
                      </Typography>
                    </Box>
                    <Typography variant="body1" sx={{ mb: 2 }}>
                      {selectedConnectorForView.version_name || selectedConnectorForView.version || 'v1.0.0'}
                    </Typography>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <ElectricalServicesIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Status
                      </Typography>
                    </Box>
                    <Chip
                      label={selectedConnectorForView.status || 'Unknown'}
                      size="small"
                      color={
                        selectedConnectorForView.status === 'DEPLOYED' ? 'success' :
                        selectedConnectorForView.status === 'IN_PROGRESS' ? 'warning' :
                        selectedConnectorForView.status === 'FAILED' ? 'error' : 'default'
                      }
                      sx={{ fontWeight: 600 }}
                    />
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <PersonIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Created By
                      </Typography>
                    </Box>
                    <Typography variant="body1" sx={{ mb: 2 }}>
                      {selectedConnectorForView.created_by || selectedConnectorForView.author || 'System'}
                    </Typography>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                      <StoreIcon fontSize="small" color="action" />
                      <Typography variant="body2" color="text.secondary">
                        Source
                      </Typography>
                    </Box>
                    <Typography variant="body1" sx={{ mb: 2 }}>
                      {selectedConnectorForView.source || (selectedConnectorForView.is_marketplace ? 'Marketplace' : 'Custom')}
                    </Typography>
                  </Grid>

                  {selectedConnectorForView.external_url && (
                    <Grid item xs={12}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <LinkIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Documentation
                        </Typography>
                      </Box>
                      <Button
                        variant="outlined"
                        startIcon={<LaunchIcon />}
                        href={selectedConnectorForView.external_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        size="small"
                      >
                        View Documentation
                      </Button>
                    </Grid>
                  )}

                  {selectedConnectorForView.repo_url && (
                    <Grid item xs={12}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <LinkIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Repository
                        </Typography>
                      </Box>
                      <Button
                        variant="outlined"
                        startIcon={<LaunchIcon />}
                        href={selectedConnectorForView.repo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        size="small"
                      >
                        View Repository
                      </Button>
                    </Grid>
                  )}

                  {selectedConnectorForView.description && (
                    <Grid item xs={12}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <InfoIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Description
                        </Typography>
                      </Box>
                      <Typography variant="body1" sx={{ lineHeight: 1.6 }}>
                        {selectedConnectorForView.description}
                      </Typography>
                    </Grid>
                  )}

                  {selectedConnectorForView.tags && selectedConnectorForView.tags.length > 0 && (
                    <Grid item xs={12}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <CategoryIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Tags
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                        {(Array.isArray(selectedConnectorForView.tags) ? selectedConnectorForView.tags : 
                          (typeof selectedConnectorForView.tags === 'string' ? selectedConnectorForView.tags.split(',') : []))
                          .map((tag, index) => (
                            <Chip
                              key={index}
                              label={tag.trim()}
                              size="small"
                              variant="outlined"
                              sx={{ fontSize: '0.75rem' }}
                            />
                          ))}
                      </Box>
                    </Grid>
                  )}

                  {selectedConnectorForView.created_at && (
                    <Grid item xs={12} sm={6}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <CalendarTodayIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Created
                        </Typography>
                      </Box>
                      <Typography variant="body1" sx={{ mb: 2 }}>
                        {new Date(selectedConnectorForView.created_at).toLocaleString()}
                      </Typography>
                    </Grid>
                  )}

                  {selectedConnectorForView.updated_at && (
                    <Grid item xs={12} sm={6}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                        <RefreshIcon fontSize="small" color="action" />
                        <Typography variant="body2" color="text.secondary">
                          Last Updated
                        </Typography>
                      </Box>
                      <Typography variant="body1" sx={{ mb: 2 }}>
                        {new Date(selectedConnectorForView.updated_at).toLocaleString()}
                      </Typography>
                    </Grid>
                  )}
                </Grid>
              </Box>
            )}
          </DialogContent>
          
          <DialogActions sx={{ p: 3, pt: 0 }}>
            <Button onClick={() => setSelectedConnectorForView(null)}>
              Close
            </Button>
          </DialogActions>
        </Dialog>
        
        <EditAssetDialog
          open={showEditAssetDialog}
          connector={selectedConnectorForEdit}
          currentAssets={selectedConnectorForEdit?._currentAssets || {}}
          onClose={() => {
            setShowEditAssetDialog(false);
            setSelectedConnectorForEdit(null);
          }}
          onUpdate={updateConnectorAssets}
          onDownloadAsset={downloadCurrentAsset}
          isLoading={isEditingAssets}
        />
      </>
    );
  };
}

export default EnhancedConnectorManagement