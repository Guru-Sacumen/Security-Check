import React, { useState, useEffect } from 'react';
import { useAuth } from '../../common/hooks/useAuth';
import { useSuperAdminPermissions } from '../../common/hooks/useSuperAdminPermissions';
import { Trash2, ArrowDownUp, ChevronDown } from 'lucide-react';
import {
  csvEscape,
  downloadCsv,
} from '../../modules/AdminPanel/utils/adminUtils';
import {
  Box,
  Typography,
  Chip,
  IconButton,
  Grid,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
  Pagination,
} from '@mui/material';
import {
  Close as CloseIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  ElectricalServices as ElectricalServicesIcon,
  Info as InfoIcon,
  Category as CategoryIcon,
  Link as LinkIcon,
  Launch as LaunchIcon,
  CalendarToday as CalendarTodayIcon,
  Refresh as RefreshIcon,
  Visibility as VisibilityIcon,
} from '@mui/icons-material';
import { connectorsSuperadminApi } from '../../modules/Integrationlibrary/services/connectors/superadmin.api';
import { connectorsUserApi } from '../../modules/Integrationlibrary/services/connectors/user.api';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import CommonSnackbar from '../../common/components/CommonSnackbar';
import { logError, copyToClipboard } from '../../common/utils/errorHandler';

const slugifyConnectorName = (name) => {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

const buildConnectorId = (name) => {
  return slugifyConnectorName(name);
};

const AdminMarketplace = () => {
  const { hasPermission } = useSuperAdminPermissions();
  const PAGE_SIZE = 48;
  const { user } = useAuth();
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken') || '';

  // Utility function to refresh connector count from API
  const refreshConnectorCount = async () => {
    try {
      const response = await fetch(`${API_ORIGIN}/public/stats`);
      if (response.ok) {
        const statsData = await response.json();
        const newCount = statsData.connectors || 0;
        localStorage.setItem('connector_count', JSON.stringify(newCount));
      }
    } catch (error) {
      logError('Error refreshing connector count:', error);
    }
  };
  
  // CommonSnackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success'
  });

  // Snackbar helper functions
  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  const closeSnackbar = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };
  const API_ORIGIN = normalizeApiOrigin();
  const API_BASE_URL = `${API_ORIGIN}`;
  const DEFAULT_LOGO =
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="%23e5e7eb"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="9" fill="%236b7280">CX</text></svg>';
  const resolveAssetUrl = (url) => {
    const value = String(url || '').trim();
    if (!value) return '';
    const googleDriveMatch = value.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    if (googleDriveMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${googleDriveMatch[1]}&sz=w1000`;
    }
    const googleDriveOpenMatch = value.match(/[?&]id=([^&]+)/i);
    if (value.includes('drive.google.com') && googleDriveOpenMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${googleDriveOpenMatch[1]}&sz=w1000`;
    }
    if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:')) {
      return value;
    }
    if (value.startsWith('/api/v1/')) return `${API_ORIGIN}${value}`;
    if (value.startsWith('/')) return `${API_BASE_URL}${value}`;
    return `${API_BASE_URL}/${value}`;
  };
  
  const [connectorCatalog, setConnectorCatalog] = useState([]);
  const [totalConnectors, setTotalConnectors] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [connectorSearch, setConnectorSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [connectorTypeFilter, setConnectorTypeFilter] = useState('ALL');
  const [connectorSort, setConnectorSort] = useState('asc');
  const [dateFilter, setDateFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [copyTooltip, setCopyTooltip] = useState({ show: false, x: 0, y: 0, text: '' });
  const [error, setError] = useState('');
  const [selectedConnector, setSelectedConnector] = useState(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showAddConnectorForm, setShowAddConnectorForm] = useState(false);
  const [showEditConnectorForm, setShowEditConnectorForm] = useState(false);
  const [editingConnector, setEditingConnector] = useState(null);
  const [editDialogInitialized, setEditDialogInitialized] = useState(false);
  const [connectorForm, setConnectorForm] = useState({
    name: '',
    connector_id: '',
    category: '',
    usecase: '',
    version_name: '',
    logo_url: '',
  });
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedUsecases, setExpandedUsecases] = useState({});
  const [assetUploading, setAssetUploading] = useState({
    logo: false,
  });
  const headerActionButtonSx = {
    minWidth: 130,
    height: 40,
    px: 1.75,
    whiteSpace: 'nowrap',
    textTransform: 'none',
    fontWeight: 700,
    borderColor: '#bfd3ec',
    color: '#2f4d78',
    background: 'linear-gradient(180deg, #ffffff 0%, #f6f9ff 100%)',
    boxShadow: '0 4px 10px rgba(30, 58, 102, 0.08)',
    borderRadius: '10px',
    '&:hover': {
      borderColor: '#8fb0d9',
      background: 'linear-gradient(180deg, #f4f8ff 0%, #eaf2ff 100%)',
    },
  };
  const [excelUploading, setExcelUploading] = useState(false);
  const [failedLogoKeys, setFailedLogoKeys] = useState({});

  const copyToClipboardLocal = async (text, event) => {
    const success = await copyToClipboard(text, 'AdminMarketplace.copyToClipboard');
    
    if (success && event) {
      // Show tooltip next to the clicked icon
      const rect = event.target.getBoundingClientRect();
      setCopyTooltip({
        show: true,
        x: rect.right + 5,
        y: rect.top,
        text: 'Copied!'
      });
      
      // Hide tooltip after 2 seconds
      setTimeout(() => {
        setCopyTooltip(prev => ({ ...prev, show: false }));
      }, 2000);
    } else if (!success) {
      showSnackbar('Failed to copy', 'error');
    }
  };

  const marketplaceCatalog = connectorCatalog; // All connectors are marketplace for superadmin view

  // Apply date filter client-side (backend doesn't support date filtering yet)
  const filteredByDate = (() => {
    if (dateFilter === 'ALL') return marketplaceCatalog;

    return [...marketplaceCatalog].sort((a, b) => {
      const dateA = new Date(a.created_at || 0);
      const dateB = new Date(b.created_at || 0);
      return dateFilter === 'LATEST' ? dateB - dateA : dateA - dateB;
    });
  })();

  const connectorTypeOptions = (() => {
    // Use categories loaded from backend instead of deriving from catalog
    if (categories.length > 0) {
      const categoryNames = categories.map(cat => cat.name || '');
      return ['ALL', ...categoryNames.sort((a, b) => String(a || '').localeCompare(String(b || '')))];
    }
    // Fallback to catalog if categories not loaded yet
    const options = new Set(
      connectorCatalog.map((connector) => connector.type || 'Unknown'),
    );
    return ['ALL', ...Array.from(options).sort((a, b) => String(a || '').localeCompare(String(b || '')))];
  })();

  useEffect(() => {
    setPage(1);
  }, [connectorSearch, connectorTypeFilter, connectorSort, dateFilter]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  // Fetch connector catalog from real endpoint with server-side pagination
  useEffect(() => {
    const fetchConnectorCatalog = async () => {
      try {
        setLoading(true);
        setError('');

        const params = {
          page,
          per_page: PAGE_SIZE,
          search: connectorSearch || undefined,
          category: connectorTypeFilter !== 'ALL' ? connectorTypeFilter : undefined,
          sort: connectorSort,
        };

        const response = await connectorsSuperadminApi.getCatalog(token, params);
        setConnectorCatalog(response.items || []);
        setTotalConnectors(response.total || 0);
        setTotalPages(response.pages || 1);
      } catch (error) {
        logError('AdminMarketplace.fetchConnectorCatalog', error);
        setError('Unable to load connector catalog.');
      } finally {
        setLoading(false);
      }
    };

    fetchConnectorCatalog();
  }, [token, page, connectorSearch, connectorTypeFilter, connectorSort]);

  // Fetch categories from backend
  const fetchCategories = async () => {
    try {
      setCategoriesLoading(true);
      
      const categoriesData = await connectorsUserApi.getConnectorCategories();
      setCategories(categoriesData);
      return Promise.resolve(categoriesData);
    } catch (error) {
      logError('AdminMarketplace.fetchCategories', error);
      return Promise.reject(error);
    } finally {
      setCategoriesLoading(false);
    }
  };

  // Fetch categories when component mounts or when add/edit connector form is opened
  useEffect(() => {
    if (categories.length === 0) {
      fetchCategories();
    }
  }, [categories.length, token]);

  useEffect(() => {
    if ((showAddConnectorForm || showEditConnectorForm) && categories.length === 0) {
      fetchCategories();
    }
  }, [showAddConnectorForm, showEditConnectorForm, categories.length, token]);

  // Ensure category is properly set when editing connector and categories are loaded
  useEffect(() => {
    if (editingConnector && categories.length > 0 && showEditConnectorForm && !editDialogInitialized) {
      // Check if the current category matches any available category
      const currentCategory = editingConnector.type || '';
      const categoryExists = categories.some(cat => cat.name === currentCategory);
      
      if (categoryExists) {
        setConnectorForm(prev => ({ ...prev, category: currentCategory }));
        setEditDialogInitialized(true);
      }
    }
  }, [editingConnector, categories, showEditConnectorForm, editDialogInitialized]);

  const handleViewConnector = (connector) => {
    setSelectedConnector(connector);
    setShowViewModal(true);
  };

  const handleDeleteConnector = async (connector) => {
    if (!window.confirm(`Are you sure you want to delete "${connector.name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await connectorsSuperadminApi.deleteCatalogEntry(connector.connector_id, token);

      // Refresh connector count from API
      await refreshConnectorCount();

      // Refetch current page to update state
      const params = {
        page,
        per_page: PAGE_SIZE,
        search: connectorSearch || undefined,
        category: connectorTypeFilter !== 'ALL' ? connectorTypeFilter : undefined,
        sort: connectorSort,
      };
      const response = await connectorsSuperadminApi.getCatalog(token, params);
      setConnectorCatalog(response.items || []);
      setTotalConnectors(response.total || 0);
      setTotalPages(response.pages || 1);

      // Close view modal if it's open for this connector
      if (selectedConnector?.connector_id === connector.connector_id) {
        setShowViewModal(false);
        setSelectedConnector(null);
      }

      showSnackbar('Connector deleted successfully', 'success');
    } catch (error) {
      logError('AdminMarketplace.handleDeleteConnector', error);
      showSnackbar('Failed to delete connector', 'error');
    }
  };

  const handleEditConnector = (connector) => {
    setEditingConnector(connector);
    
    // Set form data
    const formData = {
      name: connector.name || '',
      connector_id: connector.connector_id || '',
      category: connector.type || '', // Map type to category for editing
      usecase: connector.usecase || '',
      version_name: connector.version_name || '',
      logo_url: connector.logo_url || '',
    };
    
    // If categories are already loaded, set the form immediately
    if (categories.length > 0) {
      setConnectorForm(formData);
      setShowEditConnectorForm(true);
    } else {
      // If categories need to be loaded, set form after loading
      fetchCategories().then(() => {
        setConnectorForm(formData);
        setShowEditConnectorForm(true);
      });
    }
  };

  const closeViewModal = () => {
    setShowViewModal(false);
    setSelectedConnector(null);
  };

  const closeEditModal = () => {
    setShowEditConnectorForm(false);
    setEditingConnector(null);
    setEditDialogInitialized(false);
    resetConnectorForm();
  };

  const handleAssetUpload = async (kind, file) => {
    if (!file) return;
    setAssetUploading((prev) => ({ ...prev, [kind]: true }));
    try {
      const uploaded = await connectorsSuperadminApi.uploadCatalogAsset(token, file, kind);
      const fieldMap = { logo: 'logo_url' };
      const targetField = fieldMap[kind];
      if (targetField) {
        setConnectorForm((prev) => ({ ...prev, [targetField]: uploaded.url || '' }));
      }

      if (kind === 'logo' && editingConnector) {
        const connectorKey = editingConnector.connector_id || editingConnector.id;
        const logoKey = `marketplace-${connectorKey}`;
        setFailedLogoKeys((prev) => {
          if (!prev[logoKey]) return prev;
          const next = { ...prev };
          delete next[logoKey];
          return next;
        });
      }
    } catch (err) {
      logError('AdminMarketplace.handleAssetUpload', err);
      showSnackbar(`Failed to upload ${kind}`, 'error');
    } finally {
      setAssetUploading((prev) => ({ ...prev, [kind]: false }));
    }
  };

  const handleExcelImport = async (file) => {
    if (!file) return;
    setExcelUploading(true);
    try {
      const result = await connectorsSuperadminApi.uploadCatalogExcel(token, file);
      
      // Show detailed import results as toast
      if (result.success) {
        const message = `Import completed: ${result.created} created, ${result.updated} updated${result.failed > 0 ? `, ${result.failed} failed` : ''}`;
        // Show success toast
        showSnackbar(message, 'success');
        
        // Refresh connector count from API to get accurate count after import
        await refreshConnectorCount();
      } else {
        const message = `Import failed: ${result.message}`;
        // Show error toast
        showSnackbar(message, 'error');
      }
      
      // Refresh catalog data
      const params = {
        page,
        per_page: PAGE_SIZE,
        search: connectorSearch || undefined,
        category: connectorTypeFilter !== 'ALL' ? connectorTypeFilter : undefined,
        sort: connectorSort,
      };
      const response = await connectorsSuperadminApi.getCatalog(token, params);
      setConnectorCatalog(response.items || []);
      setTotalConnectors(response.total || 0);
      setTotalPages(response.pages || 1);
    } catch (err) {
      showSnackbar('Upload failed: ' + (err?.message || String(err)), 'error');
    } finally {
      setExcelUploading(false);
    }
  };

  const parseUsecaseSections = (usecaseText) => {
    const ingestion = [];
    const action = [];
    const raw = String(usecaseText || '').trim();
    if (!raw) return { ingestion, action };

    const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean);
    lines.forEach((line) => {
      const lower = line.toLowerCase();
      if (lower.startsWith('ingestion:')) {
        ingestion.push(line.split(':', 2)[1]?.trim() || '');
      } else if (lower.startsWith('action:')) {
        action.push(line.split(':', 2)[1]?.trim() || '');
      } else {
        ingestion.push(line);
      }
    });

    return {
      ingestion: ingestion.filter(Boolean),
      action: action.filter(Boolean),
    };
  };

  const toggleUsecases = (connectorKey) => {
    setExpandedUsecases((prev) => ({ ...prev, [connectorKey]: !prev[connectorKey] }));
  };

  const handleUpdateConnector = async (e) => {
    e.preventDefault();
    if (!connectorForm.name || !connectorForm.connector_id || !connectorForm.category) {
      showSnackbar('Connector name, ID, and category are required', 'error');
      return;
    }

    try {
      const normalizedLogoUrl = String(connectorForm.logo_url ?? '').trim();
      const payload = {
        name: connectorForm.name,
        type: connectorForm.category, // Use category selection as the connector type
        usecase: connectorForm.usecase || null,
        version_name: connectorForm.version_name || null,
        logo_url: normalizedLogoUrl,
      };

      const updated = await connectorsSuperadminApi.updateCatalogEntry(
        editingConnector.connector_id,
        token,
        payload,
      );

      // Always re-fetch to avoid stale UI state and ensure we reflect server-side transforms.
      const params = {
        page,
        per_page: PAGE_SIZE,
        search: connectorSearch || undefined,
        category: connectorTypeFilter !== 'ALL' ? connectorTypeFilter : undefined,
        sort: connectorSort,
      };
      const response = await connectorsSuperadminApi.getCatalog(token, params);
      setConnectorCatalog(response.items || []);
      setTotalConnectors(response.total || 0);
      setTotalPages(response.pages || 1);

      if (editingConnector) {
        const connectorKey = editingConnector.connector_id || editingConnector.id;
        const logoKey = `marketplace-${connectorKey}`;
        setFailedLogoKeys((prev) => {
          if (!prev[logoKey]) return prev;
          const next = { ...prev };
          delete next[logoKey];
          return next;
        });
      }

      closeEditModal();
      showSnackbar(`Connector "${updated?.name || connectorForm.name}" updated successfully`, 'success');
    } catch (error) {
      showSnackbar('Failed to update connector: ' + (error?.message || String(error)), 'error');
    }
  };

  const exportConnectorSnapshot = async () => {
    try {
      // Fetch all connectors for export (without pagination)
      const response = await connectorsSuperadminApi.getCatalog(token, { per_page: 1000 });
      const allConnectors = response.items || [];

      const rows = allConnectors.map((connector) => [
        connector.name || '',
        connector.connector_id || connector.id || '',
        connector.type || '',
        connector.version_name || '',
        connector.usecase || '',
        connector.logo_url || '',
      ]);
      downloadCsv(
        `connector-details.csv`,
        ['Connector Name', 'Connector ID', 'Category', 'Version', 'Use Case', 'Logo URL'],
        rows,
      );
    } catch (error) {
      logError('AdminMarketplace.exportConnectorSnapshot', error);
      showSnackbar('Failed to export connectors', 'error');
    }
  };

  const resetConnectorForm = () => {
    setConnectorForm({
      name: '',
      connector_id: '',
      category: '',
      usecase: '',
      version_name: '',
      logo_url: '',
    });
    setShowAddConnectorForm(false);
  };

  const handleAddConnector = async (e) => {
    e.preventDefault();
    if (!connectorForm.name || !connectorForm.category) {
      showSnackbar('Connector name and category are required', 'error');
      return;
    }

    const connectorId = connectorForm.connector_id || buildConnectorId(connectorForm.name);

    try {
      const normalizedLogoUrl = String(connectorForm.logo_url ?? '').trim();
      const payload = {
        connector_id: connectorId,
        name: connectorForm.name,
        type: connectorForm.category, // Use category selection as the connector type
        usecase: connectorForm.usecase || null,
        version_name: connectorForm.version_name || null,
        logo_url: normalizedLogoUrl,
      };

      const created = await connectorsSuperadminApi.createCatalogEntry(token, payload);

      // Refresh connector count from API
      await refreshConnectorCount();

      // Refetch current page to update state
      const params = {
        page,
        per_page: PAGE_SIZE,
        search: connectorSearch || undefined,
        category: connectorTypeFilter !== 'ALL' ? connectorTypeFilter : undefined,
        sort: connectorSort,
      };
      const response = await connectorsSuperadminApi.getCatalog(token, params);
      setConnectorCatalog(response.items || []);
      setTotalConnectors(response.total || 0);
      setTotalPages(response.pages || 1);

      resetConnectorForm();
      showSnackbar(`Connector "${created.name}" added successfully`, 'success');
    } catch (error) {
      showSnackbar(`Failed to add connector: ${error.response?.data?.message || error.message || 'Unknown error'}`, 'error');
    }
  };

  const handleSearch = () => {
    setConnectorSearch(searchInput);
    setPage(1);
  };

  if (loading) {
    return (
      <div className="w-full">
        <div className="text-center py-12">
          <h2 className="text-xl font-medium text-gray-900 mb-2">Loading Connector Marketplace...</h2>
          <p className="text-gray-600">Please wait while we fetch the available connectors.</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-full">
        <div className="text-center py-12">
          <h2 className="text-xl font-medium text-red-900 mb-2">Error Loading Marketplace</h2>
          <p className="text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 admin-marketplace-shell">
      <div className="mb-4 admin-marketplace-hero">
        <div className="flex justify-between items-start mb-2 admin-marketplace-hero-head">
          <div className="admin-marketplace-title-wrap">
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Connector Marketplace</h1>
            <p className="text-gray-600">Browse and manage available connectors for your integration needs</p>
          </div>
          <Box className="admin-marketplace-actions" sx={{ display: "flex", gap: 1 }}>
            {hasPermission?.("manage_marketplace") && (
              <button
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-[white] text-xs font-semibold hover:brightness-110 transition-all"
                style={{ backgroundColor: "#4c44e4" }}
                onClick={() => setShowAddConnectorForm(true)}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-plus w-3.5 h-3.5"
                >
                  <path d="M5 12h14"></path>
                  <path d="M12 5v14"></path>
                </svg>
                Add Connector
              </button>
            )}
            {hasPermission?.("manage_marketplace") && (
              <label className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-[white] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer" style={{ backgroundColor: "#4c44e4" }}>
                <input
                  type="file"
                  hidden
                  accept=".xlsx,.xlsm,.xltx,.xltm"
                  onChange={(e) => {
                    handleExcelImport(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-upload w-3.5 h-3.5"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17,8 12,3 7,8"></polyline>
                  <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
                {excelUploading ? 'Importing...' : 'Upload Excel'}
              </label>
            )}
            <button
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-[white] text-xs font-semibold hover:brightness-110 transition-all"
              style={{ backgroundColor: "#4c44e4" }}
              onClick={exportConnectorSnapshot}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="lucide lucide-download w-3.5 h-3.5"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7,10 12,15 17,10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
              Export
            </button>
          </Box>
        </div>
      </div>

      {/* Connector Toolbar - Exact same as Companies page */}
      <div className="connector-toolbar pl-2 mb-6 admin-marketplace-toolbar">
        <div className="toolbar-left">
          <label className="search-label">
            <span>Search Connectors</span>
            <div className="search-input-wrapper">
              <input
                type="search"
                placeholder="Search by connector name, type, or id"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSearch();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleSearch}
                className="search-button"
              >
                Search
              </button>
            </div>
          </label>
          <label className="type-field">
            Type
            <select
              value={connectorTypeFilter}
              onChange={(e) => setConnectorTypeFilter(e.target.value)}
            >
              {connectorTypeOptions.map((type) => (
                <option key={type} value={type}>
                  {type === 'ALL' ? 'All Types' : type}
                </option>
              ))}
            </select>
          </label>
          <label className="date-field">
            Date
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            >
              <option value="ALL">All</option>
              <option value="LATEST">Latest First</option>
              <option value="OLDEST">Oldest First</option>
            </select>
          </label>
        </div>
        <div className="toolbar-right">
          <label>
            Sort
            <select
              value={connectorSort}
              onChange={(e) => setConnectorSort(e.target.value)}
            >
              <option value="asc">A → Z</option>
              <option value="desc">Z → A</option>
            </select>
          </label>
        </div>
      </div>

      {/* Connector Grid Layout - Exact same as Companies page */}
      <div className="connector-grid-layout">
        <section className="connector-card-panel admin-marketplace-panel">
          <div className="connector-panel-head">
            <div className="connector-panel-actions">
              {/* Actions can be added here if needed */}
            </div>
          </div>
          
          <div className="connector-card-grid admin-marketplace-grid" style={ filteredByDate.length === 0 ? { gridTemplateColumns: '1fr' } : {} }>
            {filteredByDate.length === 0 ? (
              <div className="connector-empty w-full">
                <ElectricalServicesIcon sx={{ fontSize: 48, color: '#9ca3af', mb: 2 }} />
                <Typography variant="h6" color="text.secondary" sx={{ mb: 1 }}>
                  No connectors available.
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Try adjusting your filters or add a new connector to get started.
                </Typography>
              </div>
            ) : (
              filteredByDate.map((connector) => {
                const connectorKey = connector.connector_id || connector.id;
                const expanded = !!expandedUsecases[connectorKey];
                const parsedUsecases = parseUsecaseSections(connector.usecase);
                const logoUrl = resolveAssetUrl(connector.logo_url);
                const logoKey = `marketplace-${connectorKey}`;
                const showLogo = !!logoUrl && !failedLogoKeys[logoKey];
                return (
                  <div
                    key={connectorKey}
                    className="connector-grid-card"
                  >
                  {hasPermission?.("manage_marketplace") && (
                  <div className="connector-actions">
                    <button
                      type="button"
                      onClick={() => handleEditConnector(connector)}
                      className="connector-action-btn edit-btn"
                      title="Edit connector"
                    >
                      <EditIcon style={{ fontSize: 16 }} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteConnector(connector)}
                      className="connector-action-btn delete-btn"
                      title="Delete connector"
                    >
                      <DeleteIcon sx={{ fontSize: 16 }} />
                    </button>
                  </div>
                )}
                  <div
                    className="w-full mb-2 rounded-lg border"
                    style={{ height: 96, background: '#f3f4f6', borderColor: '#e5e7eb' }}
                  >
                    <div className="w-full h-full flex items-center justify-center overflow-hidden rounded-lg" style={{ padding: 10 }}>
                      {showLogo ? (
                        <img
                          src={logoUrl}
                          alt={connector.name}
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          onError={() =>
                            setFailedLogoKeys((prev) =>
                              prev[logoKey] ? prev : { ...prev, [logoKey]: true },
                            )
                          }
                        />
                      ) : (
                        <div
                          className="flex items-center justify-center rounded-full"
                          style={{ width: 44, height: 44, background: '#e5e7eb', color: '#475569', fontWeight: 700 }}
                        >
                          {(connector.name || '?')
                            .split(' ')
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join('')
                            .toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-2 mb-2">
                    <div>
                      <div className="connector-grid-name">{connector.name}</div>
                      <div className="connector-grid-type text-[10px]">
                        {connector.type || 'Unknown'} · {connector.version_name || 'v1.0.0'}
                      </div>
                      {connector.created_at && (
                        <div className="text-[10px] text-gray-500 mt-1">
                          Created: {new Date(connector.created_at).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleUsecases(connectorKey)}
                    className="flex items-center gap-1 text-xs text-violet-700 font-medium mb-2"
                  >
                    <ArrowDownUp size={12} />
                    Use Cases
                    <ChevronDown
                      size={12}
                      style={{
                        transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.15s ease',
                      }}
                    />
                  </button>
                  {expanded ? (
                    <Box sx={{ mb: 1.5, fontSize: '0.72rem', color: '#334155' }}>
                      {parsedUsecases.ingestion.length ? (
                        <>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569' }}>
                            INGESTION
                          </Typography>
                          {parsedUsecases.ingestion.slice(0, 3).map((item) => (
                            <Typography key={`${connectorKey}-ing-${item}`} variant="caption" display="block">
                              - {item}
                            </Typography>
                          ))}
                        </>
                      ) : null}
                      {parsedUsecases.action.length ? (
                        <>
                          <Typography
                            variant="caption"
                            sx={{ fontWeight: 700, color: '#475569', mt: 0.5 }}
                            display="block"
                          >
                            ACTIONS
                          </Typography>
                          {parsedUsecases.action.slice(0, 3).map((item) => (
                            <Typography key={`${connectorKey}-act-${item}`} variant="caption" display="block">
                              - {item}
                            </Typography>
                          ))}
                        </>
                      ) : null}
                      {!parsedUsecases.ingestion.length && !parsedUsecases.action.length ? (
                        <Typography variant="caption">No use cases available</Typography>
                      ) : null}
                    </Box>
                  ) : null}
                  {/* <div className="flex gap-2 flex-wrap mt-2 mb-2">
                    <Chip size="small" label={connector.type || 'Unknown'} />
                    <Chip size="small" label="Enterprise" />
                  </div> */}
                  <div className="flex justify-between items-end mt-1">
                    <div />
                    <button
                      type="button"
                      onClick={() => handleViewConnector(connector)}
                      className="view-btn"
                      title="View connector details"
                      style={{ color: '#111111', background: 'none', fontSize: '10px', padding: '2px 6px', border: '1px solid #10b981', borderRadius: '0' }}
                    >
                      View
                    </button>
                  </div>
                </div>
                );
              })
            )}
          </div>
          {totalConnectors > PAGE_SIZE ? (
            <Box sx={{ mt: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <Typography variant="body2" color="text.secondary">
                Showing {(page - 1) * PAGE_SIZE + 1}-
                {Math.min(page * PAGE_SIZE, totalConnectors)} of {totalConnectors} connectors
              </Typography>
              <Pagination
                count={totalPages}
                page={page}
                onChange={(_, value) => setPage(value)}
                color="primary"
                shape="rounded"
                size="small"
              />
            </Box>
          ) : null}
        </section>
      </div>

      {/* Connector Details Popup - Same as Companies page */}
      <Dialog 
        open={!!selectedConnector} 
        onClose={closeViewModal}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {/* Connector Details */}
        </DialogTitle>
                <DialogContent>
          {selectedConnector && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1, fontSize: '0.85rem' }}>
              {/* Header Section */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 3, mb: 2 }}>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="h5" fontWeight={600} sx={{ mb: 1, fontSize: '1.2rem' }}>
                    {selectedConnector.name}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                    <Chip 
                      label={selectedConnector.connector_id || selectedConnector.id}
                      variant="outlined"
                      size="small"
                      sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}
                    />
                    <Chip 
                      label={selectedConnector.type || 'Unknown'}
                      color="primary"
                      variant="filled"
                      size="small"
                      sx={{ fontSize: '0.75rem' }}
                    />
                  </Box>
                </Box>
              </Box>

              {/* Key Information Section */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {/* Connector ID */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Typography variant="body2" color="#666" sx={{ fontSize: '0.8rem', minWidth: '100px' }}>
                    Connector ID:
                  </Typography>
                  <Typography variant="body1" sx={{ fontFamily: 'monospace', fontSize: '0.8rem', color: '#111' }}>
                    {selectedConnector.connector_id || selectedConnector.id}
                  </Typography>
                </Box>

                {/* Version */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Typography variant="body2" color="#666" sx={{ fontSize: '0.8rem', minWidth: '100px' }}>
                    Version:
                  </Typography>
                  <Typography variant="body1" sx={{ fontSize: '0.8rem', color: '#111', border: '1px solid #ddd', borderRadius: '4px', padding: '2px 8px' }}>
                    {selectedConnector.version_name || 'v1.0.0'}
                  </Typography>
                </Box>

                {/* Type */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Typography variant="body2" color="#666" sx={{ fontSize: '0.8rem', minWidth: '100px' }}>
                    Type:
                  </Typography>
                  <Typography variant="body1" sx={{ fontSize: '0.8rem', color: '#111' }}>
                    {selectedConnector.type || 'Not specified'}
                  </Typography>
                </Box>

                {/* Use Case */}
                <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                  <Typography variant="body2" color="#666" sx={{ fontSize: '0.8rem', minWidth: '100px', marginTop: '2px' }}>
                    Use Case:
                  </Typography>
                  <Typography variant="body1" sx={{ fontSize: '0.8rem', color: '#111', wordBreak: 'break-all', whiteSpace: 'pre-wrap', border: '1px solid #ddd', borderRadius: '4px', padding: '4px 8px', flex: 1 }}>
                    {selectedConnector.usecase || '-'}
                  </Typography>
                </Box>

                {/* Created Date */}
                {selectedConnector.created_at && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Typography variant="body2" color="#666" sx={{ fontSize: '0.8rem', minWidth: '100px' }}>
                      Created:
                    </Typography>
                    <Typography variant="body1" sx={{ fontSize: '0.8rem', color: '#111' }}>
                      {new Date(selectedConnector.created_at).toLocaleDateString()}
                    </Typography>
                  </Box>
                )}
              </Box>
            </Box>
          )}
        </DialogContent>
      </Dialog>

      {/* Copy Tooltip */}
      {copyTooltip.show && (
        <div
          style={{
            position: 'fixed',
            left: copyTooltip.x,
            top: copyTooltip.y,
            backgroundColor: '#333',
            color: '#fff',
            padding: '4px 8px',
            borderRadius: '4px',
            fontSize: '12px',
            zIndex: 9999,
            pointerEvents: 'none',
            transition: 'opacity 0.2s ease'
          }}
        >
          {copyTooltip.text}
        </div>
      )}

      {/* Add Connector Dialog */}
      {showAddConnectorForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="sticky -top-3 bg-white z-10 pb-4 mb-2 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-normal text-gray-900">Add Custom Connector</h2>
                <button
                  onClick={resetConnectorForm}
                  className="text-gray-400 hover:text-gray-600 transition-colors duration-200"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-6 h-6"
                  >
                    <path d="M18 6L6 18M6 6l12 12"></path>
                  </svg>
                </button>
              </div>
            </div>
            
            <form onSubmit={handleAddConnector} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="text-sm font-medium text-gray-700 block mb-2">Connector Name *</label>
                  <input
                    type="text"
                    placeholder="My Custom Connector"
                    value={connectorForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setConnectorForm(prev => ({
                        ...prev,
                        name: nextName,
                        connector_id: buildConnectorId(nextName),
                      }));
                    }}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                  <p className="text-xs text-gray-500 mt-2">
                    The Connector ID will be generated automatically from the connector name.
                  </p>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Category *</label>
                  <select
                    value={connectorForm.category}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, category: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Select a category</option>
                    {categoriesLoading ? (
                      <option disabled>Loading categories...</option>
                    ) : (
                      categories.map((category) => (
                        <option key={category.id} value={category.name}>
                          {category.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Version</label>
                  <input
                    type="text"
                    placeholder="v1.0.0"
                    value={connectorForm.version_name}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, version_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div className="grid grid-cols-1 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Use Case</label>
                  <textarea
                    placeholder="Describe the use case for this connector..."
                    value={connectorForm.usecase}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, usecase: e.target.value }))}
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Logo URL</label>
                  <input
                    type="text"
                    placeholder="https://example.com/logo.png"
                    value={connectorForm.logo_url}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, logo_url: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                
                <div className='max-w-[150px] text-center'>
                  <label className="flex items-center gap-1 px-1.5 py-1.5 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer transition-colors justify-center">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-blue-600"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="17,8 12,3 7,8"></polyline>
                      <line x1="12" y1="3" x2="12" y2="15"></line>
                    </svg>
                    <span className="text-xs text-blue-700 font-medium">
                      {assetUploading.logo ? 'Uploading...' : 'Upload Logo'}
                    </span>
                    <input
                      type="file"
                      hidden
                      accept=".png,.jpg,.jpeg,.gif,.webp,.svg"
                      onChange={(e) => {
                        handleAssetUpload('logo', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                
              </div>
              
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={resetConnectorForm}
                  className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors duration-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14"></path>
                    <path d="M12 5v14"></path>
                  </svg>
                  Add Connector
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Connector Dialog */}
      {showEditConnectorForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="sticky -top-3 bg-white z-10 pb-4 mb-2 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-normal text-gray-900">Edit Connector</h2>
                <button
                  onClick={closeEditModal}
                  className="text-gray-400 hover:text-gray-600 transition-colors duration-200"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-6 h-6"
                  >
                    <path d="M18 6L6 18M6 6l12 12"></path>
                  </svg>
                </button>
              </div>
            </div>
            
            <form onSubmit={handleUpdateConnector} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Connector Name *</label>
                  <input
                    type="text"
                    placeholder="My Custom Connector"
                    value={connectorForm.name}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, name: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Connector ID *</label>
                  <input
                    type="text"
                    placeholder="my-custom-connector"
                    value={connectorForm.connector_id}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, connector_id: e.target.value }))}
                    required
                    disabled
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-gray-50"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Category *</label>
                  <select
                    value={connectorForm.category}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, category: e.target.value }))}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Select a category...</option>
                    {categoriesLoading ? (
                      <option disabled>Loading categories...</option>
                    ) : (
                      categories.map((category) => (
                        <option key={category.id} value={category.name}>
                          {category.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Version</label>
                  <input
                    type="text"
                    placeholder="v1.0.0"
                    value={connectorForm.version_name}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, version_name: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div className="grid grid-cols-1 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Use Case</label>
                  <textarea
                    placeholder="Describe the use case for this connector..."
                    value={connectorForm.usecase}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, usecase: e.target.value }))}
                    rows={4}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  />
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-700 block mb-2">Logo URL</label>
                  <input
                    type="text"
                    placeholder="https://example.com/logo.png"
                    value={connectorForm.logo_url}
                    onChange={(e) => setConnectorForm(prev => ({ ...prev, logo_url: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
                
                <div className='max-w-[150px]'>
                  <label className="flex items-center gap-1 px-1.5 py-1.5 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer transition-colors justify-center">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="text-blue-600"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="17,8 12,3 7,8"></polyline>
                      <line x1="12" y1="3" x2="12" y2="15"></line>
                    </svg>
                    <span className="text-xs text-blue-700 font-medium">
                      {assetUploading.logo ? 'Uploading...' : 'Upload Logo'}
                    </span>
                    <input
                      type="file"
                      hidden
                      accept=".png,.jpg,.jpeg,.gif,.webp,.svg"
                      onChange={(e) => {
                        handleAssetUpload('logo', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                
              </div>
              
              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors duration-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                  </svg>
                  Update Connector
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      
      {/* CommonSnackbar */}
      <CommonSnackbar
        open={snackbar.open}
        onClose={closeSnackbar}
        message={snackbar.message}
        severity={snackbar.severity}
        position={{ vertical: 'top', horizontal: 'center' }}
      />
    </div>
  );
};

export default AdminMarketplace;
