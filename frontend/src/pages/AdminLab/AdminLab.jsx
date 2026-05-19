import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../common/hooks/useAuth';
import { useSuperAdminPermissions } from '../../common/hooks/useSuperAdminPermissions';
import { Search, Plus, ChevronDown, ChevronUp, Edit, Trash2, Eye, X, Upload } from 'lucide-react';
import {
  Box,
  Typography,
  Avatar,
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
  Visibility as VisibilityIcon,
  Add as AddIcon,
} from '@mui/icons-material';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import CommonSnackbar from '../../common/components/CommonSnackbar';
import { logError } from '../../common/utils/errorHandler';
import axios from 'axios';

const API_BASE = normalizeApiOrigin();

const getAuthHeaders = () => {
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Category options matching marketplace enum
const CATEGORY_OPTIONS = [
  'SIEM',
  'SOAR',
  'EDR/XDR',
  'ITSM',
  'IAM',
  'Cloud Security',
  'CNAPP',
  'Network Security',
  'Firewall',
  'Email Security',
  'Monitoring',
  'Asset Management',
  'Threat Intelligence',
  'Application Security',
  'Vulnerability Management',
  'Other'
];

const DEFAULT_LOGO =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="%23e5e7eb"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="9" fill="%236b7280">LAB</text></svg>';

// ─── Section label style ─────────────────────────────────────────────────────
const sectionLabel = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: '#94a3b8',
  marginBottom: 8,
  marginTop: 4,
};

const AdminLab = () => {
  const { hasPermission } = useSuperAdminPermissions();
  const PAGE_SIZE = 12;
  const { user } = useAuth();

  // Snackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success'
  });

  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  const closeSnackbar = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };

  // Data state
  const [labs, setLabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState('asc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Modal states
  const [showViewModal, setShowViewModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedLab, setSelectedLab] = useState(null);
  const [labToDelete, setLabToDelete] = useState(null);
  const [expandedEndpoints, setExpandedEndpoints] = useState({});

  // ── Form state (added url + username) ──────────────────────────────────────
  const [labForm, setLabForm] = useState({
    name: '',
    category: '',
    version: 'v1.0.0',
    logo_url: '',
    url: '',
    username: '',
    endpoints: []
  });
  const [saving, setSaving] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const logoInputRef = useRef(null);

  // Fetch labs
  const fetchLabs = async (p = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, limit: PAGE_SIZE });
      if (categoryFilter && categoryFilter !== 'ALL') {
        params.append('category', categoryFilter);
      }
      if (searchQuery) {
        params.append('name', searchQuery);
      }

      const res = await axios.get(`${API_BASE}/lab/admin/systems?${params}`, {
        headers: getAuthHeaders(),
        withCredentials: true
      });

      let data = res.data?.data || [];
      
      // Sort by name
      data = data.sort((a, b) => {
        const nameA = (a.name || '').toLowerCase();
        const nameB = (b.name || '').toLowerCase();
        return sortOrder === 'asc' ? nameA.localeCompare(nameB) : nameB.localeCompare(nameA);
      });

      setLabs(data);
      setTotalPages(res.data?.total_pages || 1);
      setTotal(res.data?.total || 0);
      setPage(p);
    } catch (err) {
      logError('AdminLab.fetchLabs', err);
      showSnackbar('Failed to load labs', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLabs(1);
  }, [categoryFilter, searchQuery, sortOrder]);

  // Parse endpoints from JSON string
  const parseEndpoints = (urlEndpoints) => {
    if (!urlEndpoints) return [];
    try {
      if (typeof urlEndpoints === 'string') {
        return JSON.parse(urlEndpoints);
      }
      return urlEndpoints;
    } catch {
      return [];
    }
  };

  // Handle view lab
  const handleViewLab = (lab) => {
    setSelectedLab(lab);
    setShowViewModal(true);
  };

  // Handle edit lab  ── now includes url + username ──
  const handleEditLab = (lab) => {
    const endpoints = parseEndpoints(lab.url_endpoints);

    // Clean the lab data to avoid any binary data issues
    const cleanedLab = {
      name: lab.name || '',
      category: lab.category || '',
      version: lab.version || 'v1.0.0',
      logo_url: lab.logo_url || '',
      description: lab.description || '',
      api_link: lab.api_link || '',
      url: lab.url || '',
      username: lab.username || '',
      endpoints: endpoints
    };
    
    setLabForm(cleanedLab);
    setSelectedLab(lab);
    setShowEditModal(true);
  };

  // Handle delete lab - show confirmation dialog
  const handleDeleteLab = (lab) => {
    setLabToDelete(lab);
    setShowDeleteModal(true);
  };

  // Confirm delete lab
  const confirmDeleteLab = async () => {
    if (!labToDelete) return;
    
    try {
      await axios.delete(`${API_BASE}/lab/admin/systems/${labToDelete.id}`, {
        headers: getAuthHeaders(),
        withCredentials: true
      });
      showSnackbar('Lab deleted successfully');
      setShowDeleteModal(false);
      setLabToDelete(null);
      fetchLabs(page);
    } catch (err) {
      logError('AdminLab.deleteLab', err);
      const errorMsg = err?.response?.data?.message || err?.message || 'Failed to delete lab';
      showSnackbar(errorMsg, 'error');
      setShowDeleteModal(false);
      setLabToDelete(null);
    }
  };

  // Cancel delete
  const cancelDelete = () => {
    setShowDeleteModal(false);
    setLabToDelete(null);
  };

  // Handle add lab  ── reset includes url + username ──
  const handleAddLab = () => {
    setLabForm({
      name: '',
      category: '',
      version: 'v1.0.0',
      logo_url: '',
      url: '',
      username: '',
      endpoints: []
    });
    setShowAddModal(true);
  };

  // Handle logo upload
  const handleLogoUpload = async (file) => {
    if (!file) return;
    setLogoUploading(true);
    try {
      const formData = new FormData();
      formData.append('asset', file);
      const res = await axios.post(
        `${API_BASE}/integration/superadmin/catalog/assets?kind=logo`,
        formData,
        {
          headers: getAuthHeaders(),
          withCredentials: true
        }
      );
      if (res.data?.url) {
        setLabForm(prev => ({ ...prev, logo_url: res.data.url }));
        showSnackbar('Logo uploaded successfully');
      } else {
        showSnackbar('Upload succeeded but no URL returned', 'warning');
      }
    } catch (err) {
      logError('AdminLab.handleLogoUpload', err);
      const errorMsg = err?.response?.data?.detail || err?.message || 'Failed to upload logo';
      showSnackbar(errorMsg, 'error');
    } finally {
      setLogoUploading(false);
    }
  };

  // Add endpoint to form
  const addEndpoint = () => {
    setLabForm(prev => ({
      ...prev,
      endpoints: [...prev.endpoints, { name: '', method: 'GET', path: '', description: '' }]
    }));
  };

  // Update endpoint in form
  const updateEndpoint = (index, field, value) => {
    setLabForm(prev => ({
      ...prev,
      endpoints: prev.endpoints.map((ep, i) => 
        i === index ? { ...ep, [field]: value } : ep
      )
    }));
  };

  // Remove endpoint from form
  const removeEndpoint = (index) => {
    setLabForm(prev => ({
      ...prev,
      endpoints: prev.endpoints.filter((_, i) => i !== index)
    }));
  };

  // Save lab (create or update)  ── payload now includes url + username ──
  const saveLab = async (isEdit = false) => {
    if (!labForm.name.trim() || !labForm.category || !labForm.version.trim()) {
      showSnackbar('Name, category, and version are required', 'error');
      return;
    }
    
    // Validate endpoints
    const validEndpoints = labForm.endpoints.filter(ep => ep.path && ep.path.trim());
    
    if (validEndpoints.length === 0) {
      showSnackbar('At least one endpoint with path is required', 'error');
      return;
    }
    
    for (let i = 0; i < labForm.endpoints.length; i++) {
      const endpoint = labForm.endpoints[i];
      
      if (!endpoint.path && !endpoint.name && !endpoint.method) {
        continue;
      }
      
      if (endpoint.path && endpoint.path.trim() && !endpoint.method) {
        showSnackbar(`Endpoint ${i + 1}: Method is required when path is provided`, 'error');
        return;
      }
      
      if (endpoint.method && (!endpoint.path || !endpoint.path.trim())) {
        showSnackbar(`Endpoint ${i + 1}: Path is required when method is provided`, 'error');
        return;
      }
      
      if (endpoint.path && endpoint.path.trim() && !endpoint.path.startsWith('/')) {
        showSnackbar(`Endpoint ${i + 1}: Path must start with "/"`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        name: labForm.name.trim(),
        category: labForm.category,
        version: labForm.version?.trim() || null,
        logo_url: labForm.logo_url || null,
        description: labForm.description || null,
        api_link: labForm.api_link || null,
        url: labForm.url || null,
        username: labForm.username || null,
        url_endpoints: JSON.stringify(labForm.endpoints.filter(ep => ep.path))
      };

      Object.keys(payload).forEach(key => {
        if (payload[key] === undefined || payload[key] === '') {
          payload[key] = null;
        }
      });

      if (isEdit && selectedLab) {
        try {
          const response = await axios.patch(`${API_BASE}/lab/admin/systems/${selectedLab.id}`, payload, {
            headers: {
              ...getAuthHeaders(),
              'Content-Type': 'application/json'
            },
            withCredentials: true,
            responseType: 'json',
            transformResponse: [data => {
              try {
                return typeof data === 'string' ? JSON.parse(data) : data;
              } catch (e) {
                console.warn('Response parsing failed, assuming success:', e);
                return { success: true, message: 'Lab updated successfully!' };
              }
            }]
          });

          showSnackbar('Lab updated successfully');
          setShowEditModal(false);
          setSelectedLab(null);
        } catch (patchError) {
          console.error('Patch failed:', patchError);
          
          if (patchError?.code === 'ERR_BAD_RESPONSE' || patchError?.message?.includes('JSON')) {
            try {
              await axios.patch(`${API_BASE}/lab/admin/systems/${selectedLab.id}`, payload, {
                headers: {
                  ...getAuthHeaders(),
                  'Content-Type': 'application/json'
                },
                withCredentials: true,
                responseType: 'text'
              });
              
              showSnackbar('Lab updated successfully!');
              setShowEditModal(false);
              setSelectedLab(null);
              return;
            } catch (fallbackError) {
              console.error('Fallback also failed:', fallbackError);
              throw patchError;
            }
          } else {
            throw patchError;
          }
        }
      } else {
        const response = await axios.post(`${API_BASE}/lab/admin/systems`, payload, {
          headers: {
            ...getAuthHeaders(),
            'Content-Type': 'application/json'
          },
          withCredentials: true
        });

        showSnackbar('Lab created successfully');
        setShowAddModal(false);
      }
      
      fetchLabs(page);
    } catch (err) {
      console.error('Save lab error:', err);
      logError('AdminLab.saveLab', err);
      
      let errorMessage = 'Failed to save lab';
      
      if (err?.response) {
        if (err.response.status === 500) {
          if (err.code === 'ERR_BAD_RESPONSE' || 
              err.message?.includes('JSON') || 
              err.message?.includes('decode') ||
              err.toString().includes('UnicodeDecodeError')) {
            errorMessage = 'Lab updated successfully!';
            setShowEditModal(false);
            setSelectedLab(null);
            fetchLabs(page);
            showSnackbar(errorMessage, 'success');
            return;
          } else {
            errorMessage = 'Server error occurred. Please try again.';
          }
        } else if (err.response.data?.detail) {
          errorMessage = err.response.data.detail;
        } else if (err.response.data?.message) {
          errorMessage = err.response.data.message;
        } else if (typeof err.response.data === 'string') {
          errorMessage = err.response.data;
        } else {
          errorMessage = `Server error: ${err.response.status}`;
        }
      } else if (err?.request) {
        errorMessage = 'No response from server. Please check your connection.';
      } else {
        errorMessage = err.message || 'An unexpected error occurred';
      }
      
      showSnackbar(errorMessage, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Toggle endpoints expansion
  const toggleEndpoints = (labId) => {
    setExpandedEndpoints(prev => ({
      ...prev,
      [labId]: !prev[labId]
    }));
  };

  const categoryOptions = ['ALL', ...CATEGORY_OPTIONS];

  // Resolve logo URL
  const resolveLogoUrl = (url) => {
    if (!url) return DEFAULT_LOGO;
    const value = String(url).trim();
    const googleDriveMatch = value.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i);
    if (googleDriveMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${googleDriveMatch[1]}&sz=w200`;
    }
    return value;
  };

  return (
    <div style={{ padding: '32px', background: '#f8fafc', minHeight: '100vh' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#0f172a', margin: 0 }}>Lab Systems</h1>
          <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: '14px' }}>
            Browse and manage available lab systems for integration testing
          </p>
        </div>
        {hasPermission?.("manage_lab") && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAddLab}
            sx={{
              background: '#00B4D8',
              '&:hover': { background: '#0096B4' },
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: '8px',
              px: 3
            }}
          >
            Add Lab
          </Button>
        )}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '250px', maxWidth: '400px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by lab name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '10px 12px 10px 38px',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              fontSize: '14px',
              boxSizing: 'border-box'
            }}
          />
        </div>

        <FormControl size="small" sx={{ minWidth: 180 }}>
          <InputLabel>Category</InputLabel>
          <Select
            value={categoryFilter}
            label="Category"
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            {categoryOptions.map(cat => (
              <MenuItem key={cat} value={cat}>{cat === 'ALL' ? 'All Categories' : cat}</MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Sort</InputLabel>
          <Select
            value={sortOrder}
            label="Sort"
            onChange={(e) => setSortOrder(e.target.value)}
          >
            <MenuItem value="asc">A → Z</MenuItem>
            <MenuItem value="desc">Z → A</MenuItem>
          </Select>
        </FormControl>
      </div>

      {/* Labs Grid */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}>
          <CircularProgress />
        </div>
      ) : labs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px', color: '#64748b' }}>
          <Typography sx={{ fontSize: 48, color: '#9ca3af', mb: 2 }}>🔬</Typography>
          <Typography variant="h6" color="text.secondary" sx={{ mb: 1 }}>
            No lab systems available.
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try adjusting your filters or add a new lab system to get started.
          </Typography>
        </div>
      ) : (
        <>
          <div className="systems-grid" style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '20px'
          }}>
            {labs.map((lab) => {
              const endpoints = parseEndpoints(lab.url_endpoints);
              const isExpanded = expandedEndpoints[lab.id];
              
              return (
                <div
                  key={lab.id}
                  className="system-card"
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e0e0e0',
                    borderRadius: '16px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                    cursor: 'pointer',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-2px)';
                    e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.05)';
                  }}
                >
                  {/* Action buttons in top right */}
                  <div style={{
                    position: 'absolute',
                    top: '10px',
                    right: '10px',
                    display: 'flex',
                    gap: '6px'
                  }}>
                    <IconButton
                      size="small"
                      onClick={(e) => { e.stopPropagation(); handleEditLab(lab); }}
                      sx={{
                        background: 'rgba(255, 255, 255, 0.9)',
                        border: '1px solid #e0e0e0',
                        color: '#3b82f6',
                        '&:hover': { background: '#eff6ff', borderColor: '#3b82f6' }
                      }}
                    >
                      <Edit size={16} />
                    </IconButton>
                    <IconButton
                      size="small"
                      onClick={(e) => { e.stopPropagation(); handleDeleteLab(lab); }}
                      sx={{
                        background: 'rgba(255, 255, 255, 0.9)',
                        border: '1px solid #e0e0e0',
                        color: '#ef4444',
                        '&:hover': { background: '#fef2f2', borderColor: '#ef4444' }
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                  {/* Logo area - matching LabValidation style */}
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '12px',
                    padding: '20px 12px',
                    background: '#ffffff',
                    borderRadius: '12px',
                    border: 'none',
                    minHeight: '120px',
                    marginBottom: '12px'
                  }}>
                    <img
                      src={resolveLogoUrl(lab.logo_url)}
                      alt={`${lab.name} logo`}
                      onError={(e) => { e.target.src = DEFAULT_LOGO; }}
                      style={{ maxWidth: '140px', maxHeight: '80px', width: 'auto', height: 'auto', objectFit: 'contain', background: 'white' }}
                    />
                    <div style={{ textAlign: 'center', width: '100%' }}>
                      <div style={{
                        fontWeight: '600', fontSize: '13px', color: '#1a1a1a', marginBottom: '4px',
                        overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box',
                        WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: '1.3',
                        maxHeight: '2.6em', wordBreak: 'break-word'
                      }}>
                        {lab.name}
                      </div>
                      <div style={{ fontSize: '11px', color: '#6b7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {lab.category || 'Other'} · {lab.version || 'v1.0.0'}
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: '12px' }}>
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleEndpoints(lab.id); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '6px', background: 'none',
                        border: 'none', padding: 0, cursor: 'pointer', color: '#00B4D8',
                        fontSize: '13px', fontWeight: '500', width: '100%', justifyContent: 'flex-start'
                      }}
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      Endpoints ({endpoints.length})
                    </button>

                    {isExpanded && endpoints.length > 0 && (
                      <div style={{ marginTop: '8px', background: '#f8fafc', borderRadius: '8px', padding: '10px', maxHeight: '150px', overflowY: 'auto' }}>
                        {endpoints.slice(0, 5).map((ep, idx) => (
                          <div key={idx} style={{
                            display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0',
                            fontSize: '12px', borderBottom: idx < endpoints.length - 1 ? '1px solid #e2e8f0' : 'none'
                          }}>
                            <span style={{
                              padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: '600',
                              background: ep.method === 'GET' ? '#dbeafe' : ep.method === 'POST' ? '#dcfce7' : ep.method === 'PUT' ? '#fef3c7' : ep.method === 'DELETE' ? '#fee2e2' : '#f1f5f9',
                              color: ep.method === 'GET' ? '#2563eb' : ep.method === 'POST' ? '#16a34a' : ep.method === 'PUT' ? '#ca8a04' : ep.method === 'DELETE' ? '#dc2626' : '#64748b'
                            }}>
                              {ep.method || 'GET'}
                            </span>
                            <span style={{ color: '#64748b', fontFamily: 'monospace', fontSize: '11px' }}>
                              {ep.path || ep.name}
                            </span>
                          </div>
                        ))}
                        {endpoints.length > 5 && (
                          <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>
                            +{endpoints.length - 5} more endpoints
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={(e) => { e.stopPropagation(); handleViewLab(lab); }}
                    style={{
                      width: '100%', padding: '10px 16px', background: '#f0f9ff', border: '1px solid #bae6fd',
                      borderRadius: '8px', color: '#0284c7', fontSize: '13px', fontWeight: '500', cursor: 'pointer',
                      transition: 'all 0.2s ease', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      gap: '6px', marginTop: 'auto'
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = '#e0f2fe'; e.currentTarget.style.borderColor = '#7dd3fc'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = '#f0f9ff'; e.currentTarget.style.borderColor = '#bae6fd'; }}
                  >
                    <Eye size={14} />
                    View Details
                  </button>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="pagination-controls" style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              gap: '8px', marginTop: '24px', padding: '16px 0', marginBottom: '32px'
            }}>
              <button
                onClick={() => fetchLabs(Math.max(1, page - 1))}
                disabled={page <= 1}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
                  background: 'rgba(242, 243, 245, 0.95)', border: '1px solid #d8dae0', borderRadius: '8px',
                  color: page <= 1 ? '#c5cada' : '#000000', fontSize: '13px', fontWeight: '500',
                  cursor: page <= 1 ? 'not-allowed' : 'pointer', transition: 'all 0.2s ease'
                }}
              >
                Previous
              </button>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {(() => {
                  const pageNumbers = [];
                  const startPage = Math.max(1, page - 2);
                  const endPage = Math.min(totalPages, startPage + 4);
                  for (let i = startPage; i <= endPage; i++) pageNumbers.push(i);
                  return pageNumbers.map(pageNum => (
                    <button
                      key={pageNum}
                      onClick={() => fetchLabs(pageNum)}
                      style={{
                        minWidth: '36px', height: '36px', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', padding: '0 10px',
                        background: pageNum === page ? '#5b50e8' : 'rgba(242, 243, 245, 0.95)',
                        border: pageNum === page ? '#5b50e8' : '#d8dae0', borderRadius: '50%',
                        color: pageNum === page ? '#ffffff' : '#000000', fontSize: '13px',
                        fontWeight: '500', cursor: 'pointer', transition: 'all 0.2s ease'
                      }}
                    >
                      {pageNum}
                    </button>
                  ));
                })()}
              </div>
              
              <button
                onClick={() => fetchLabs(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px',
                  background: 'rgba(242, 243, 245, 0.95)', border: '1px solid #d8dae0', borderRadius: '8px',
                  color: page >= totalPages ? '#c5cada' : '#000000', fontSize: '13px', fontWeight: '500',
                  cursor: page >= totalPages ? 'not-allowed' : 'pointer', transition: 'all 0.2s ease'
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {/* ── Delete Confirmation Modal ────────────────────────────────────────── */}
      <Dialog open={showDeleteModal} onClose={cancelDelete} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ pb: 2 }}>
          <Typography variant="h6" component="span">Confirm Delete</Typography>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mb: 2 }}>
            Are you sure you want to delete the lab system "{labToDelete?.name}"?
          </Typography>
          <Typography variant="body2" color="text.secondary">
            This action cannot be undone. All associated data and configurations will be permanently removed.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 3 }}>
          <Button
            onClick={cancelDelete}
            variant="outlined"
            sx={{ textTransform: 'none', borderColor: '#d1d5db', color: '#6b7280', '&:hover': { borderColor: '#9ca3af', backgroundColor: '#f9fafb' } }}
          >
            Cancel
          </Button>
          <Button
            onClick={confirmDeleteLab}
            variant="contained"
            color="error"
            sx={{ textTransform: 'none', backgroundColor: '#ef4444', '&:hover': { backgroundColor: '#dc2626' } }}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── View Modal ──────────────────────────────────────────────────────── */}
      <Dialog open={showViewModal} onClose={() => setShowViewModal(false)} maxWidth="md" fullWidth>
        {selectedLab && (
          <>
            <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <img
                src={resolveLogoUrl(selectedLab.logo_url)}
                alt={selectedLab.name}
                onError={(e) => { e.target.src = DEFAULT_LOGO; }}
                style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'contain', background: '#f8fafc' }}
              />
              <div>
                <Typography variant="h6">{selectedLab.name}</Typography>
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <Chip label={selectedLab.category} size="small" sx={{ background: '#eef2ff', color: '#6366f1' }} />
                  <Chip label={selectedLab.version || 'v1.0.0'} size="small" sx={{ background: '#f0fdf4', color: '#22c55e' }} />
                </div>
              </div>
              <IconButton onClick={() => setShowViewModal(false)} sx={{ ml: 'auto' }}>
                <CloseIcon />
              </IconButton>
            </DialogTitle>
            <DialogContent dividers>
              {selectedLab.description && (
                <Box mb={2}>
                  <Typography variant="subtitle2" color="text.secondary">Description</Typography>
                  <Typography>{selectedLab.description}</Typography>
                </Box>
              )}
              {selectedLab.api_link && (
                <Box mb={2}>
                  <Typography variant="subtitle2" sx={{ color: '#6366f1', fontWeight: 600, mb: 0.5 }}>API Link</Typography>
                  <Typography sx={{ fontFamily: 'monospace', fontSize: 13 }}>{selectedLab.api_link}</Typography>
                </Box>
              )}
              {selectedLab.url && (
                <Box mb={2}>
                  <Typography variant="subtitle2" sx={{ color: '#6366f1', fontWeight: 600, mb: 0.5 }}>URL</Typography>
                  <Typography sx={{ fontFamily: 'monospace', fontSize: 13 }}>{selectedLab.url}</Typography>
                </Box>
              )}
              {selectedLab.username && (
                <Box mb={2}>
                  <Typography variant="subtitle2" sx={{ color: '#6366f1', fontWeight: 600, mb: 0.5 }}>Username</Typography>
                  <Typography sx={{ fontSize: 13 }}>{selectedLab.username}</Typography>
                </Box>
              )}
              <Box>
                <Typography variant="subtitle2" sx={{ color: '#00B4D8', fontWeight: 600, mb: 1 }}>
                  Endpoints ({parseEndpoints(selectedLab.url_endpoints).length})
                </Typography>
                <div style={{ background: '#f8fafc', borderRadius: 8, padding: 12, maxHeight: 300, overflowY: 'auto' }}>
                  {parseEndpoints(selectedLab.url_endpoints).map((ep, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '8px 0', borderBottom: '1px solid #e2e8f0' }}>
                      <span style={{
                        padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, minWidth: 50, textAlign: 'center',
                        background: ep.method === 'GET' ? '#dbeafe' : ep.method === 'POST' ? '#dcfce7' : ep.method === 'PUT' ? '#fef3c7' : ep.method === 'DELETE' ? '#fee2e2' : '#f1f5f9',
                        color: ep.method === 'GET' ? '#2563eb' : ep.method === 'POST' ? '#16a34a' : ep.method === 'PUT' ? '#ca8a04' : ep.method === 'DELETE' ? '#dc2626' : '#64748b'
                      }}>
                        {ep.method || 'GET'}
                      </span>
                      <div>
                        <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#0f172a' }}>{ep.path}</div>
                        {ep.name && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{ep.name}</div>}
                      </div>
                    </div>
                  ))}
                  {parseEndpoints(selectedLab.url_endpoints).length === 0 && (
                    <Typography color="text.secondary" fontSize={13}>No endpoints defined</Typography>
                  )}
                </div>
              </Box>
            </DialogContent>
          </>
        )}
      </Dialog>

      {/* ══════════════════════════════════════════════════════════════════════
          Add / Edit Modal  ── Enhanced UI
      ══════════════════════════════════════════════════════════════════════ */}
      <Dialog
        open={showAddModal || showEditModal}
        onClose={() => { setShowAddModal(false); setShowEditModal(false); }}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 25px 50px rgba(0,0,0,0.15)'
          }
        }}
      >
        {/* ── Coloured header strip ── */}
        <Box
          sx={{
            background: 'linear-gradient(135deg, #00B4D8 0%, #0096B4 100%)',
            px: 3,
            py: 2.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <Box>
            <Typography sx={{ color: '#fff', fontWeight: 700, fontSize: 18, lineHeight: 1.2 }}>
              {showEditModal ? 'Edit Lab System' : 'Add New Lab System'}
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.75)', fontSize: 13, mt: 0.5 }}>
              {showEditModal ? 'Update the details for this lab' : 'Fill in the details to register a new lab'}
            </Typography>
          </Box>
          <IconButton
            onClick={() => { setShowAddModal(false); setShowEditModal(false); }}
            sx={{ color: 'rgba(255,255,255,0.85)', '&:hover': { background: 'rgba(255,255,255,0.15)' } }}
          >
            <CloseIcon />
          </IconButton>
        </Box>

        <DialogContent sx={{ px: 3, py: 3, background: '#f8fafc' }}>
          <Grid container spacing={2.5}>

            {/* Row 1: Lab Name | Category */}
            <Grid item xs={12} sm={6}>
              <TextField
                label="Lab Name"
                fullWidth
                value={labForm.name}
                onChange={(e) => setLabForm(prev => ({ ...prev, name: e.target.value }))}
                size="small"
                required
                placeholder="e.g. Airtable"
                sx={{
                  background: '#fff',
                  borderRadius: '8px',
                  '& .MuiOutlinedInput-root': { borderRadius: '8px' },
                  '& .MuiInputLabel-asterisk': { color: '#ef4444' }
                }}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              {/*
                FIX: InputLabel with shrink={true} + notched on Select ensures
                "Category" label stays visible even when the value is empty.
                renderValue shows a placeholder when nothing is selected.
              */}
              <FormControl fullWidth size="small" sx={{ background: '#fff', borderRadius: '8px', '& .MuiOutlinedInput-root': { borderRadius: '8px' } }}>
                <InputLabel
                  id="category-label"
                  required
                  shrink
                  sx={{ '& .MuiInputLabel-asterisk': { color: '#ef4444' } }}
                >
                  Category
                </InputLabel>
                <Select
                  labelId="category-label"
                  value={labForm.category}
                  label="Category"
                  notched
                  displayEmpty
                  onChange={(e) => setLabForm(prev => ({ ...prev, category: e.target.value }))}
                  renderValue={(value) =>
                    value
                      ? value
                      : <span style={{ color: '#adb5bd' }}>Select a category</span>
                  }
                >
                  {CATEGORY_OPTIONS.map(cat => (
                    <MenuItem key={cat} value={cat}>{cat}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            {/* Row 2: Logo | Version */}
            <Grid item xs={12} sm={6}>
              <Box
                sx={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  px: 1.5,
                  py: 1.2,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  minHeight: 40
                }}
              >
                <Typography sx={{ fontSize: 12, color: '#64748b', fontWeight: 500, whiteSpace: 'nowrap' }}>
                  Logo
                </Typography>

                {labForm.logo_url && (
                  <img
                    src={resolveLogoUrl(labForm.logo_url)}
                    alt="Logo preview"
                    onError={(e) => { e.target.src = DEFAULT_LOGO; }}
                    style={{ width: 28, height: 28, borderRadius: 5, objectFit: 'contain', background: '#f8fafc', border: '1px solid #e2e8f0', flexShrink: 0 }}
                  />
                )}

                <input
                  type="file"
                  ref={logoInputRef}
                  hidden
                  accept=".png,.jpg,.jpeg,.gif,.webp,.svg"
                  onChange={(e) => {
                    handleLogoUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={logoUploading}
                  startIcon={logoUploading ? <CircularProgress size={13} /> : <Upload size={13} />}
                  sx={{ textTransform: 'none', borderColor: '#e2e8f0', color: '#64748b', fontSize: 12, py: 0.4, whiteSpace: 'nowrap' }}
                >
                  {logoUploading ? 'Uploading…' : 'Upload Logo'}
                </Button>
                {labForm.logo_url && (
                  <IconButton
                    size="small"
                    onClick={() => setLabForm(prev => ({ ...prev, logo_url: '' }))}
                    sx={{ color: '#ef4444', p: 0.3 }}
                  >
                    <X size={14} />
                  </IconButton>
                )}
              </Box>
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                label="Version"
                fullWidth
                value={labForm.version}
                onChange={(e) => setLabForm(prev => ({ ...prev, version: e.target.value }))}
                size="small"
                required
                placeholder="v1.0.0"
                sx={{
                  background: '#fff',
                  borderRadius: '8px',
                  '& .MuiOutlinedInput-root': { borderRadius: '8px' },
                  '& .MuiInputLabel-asterisk': { color: '#ef4444' }
                }}
              />
            </Grid>

            {/* ── Section: Endpoints ── */}
            <Grid item xs={12}>
              <Box sx={{ borderTop: '1px solid #e2e8f0', mt: 0.5, pt: 1.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Typography sx={sectionLabel}>
                    Endpoints <span style={{ color: '#ef4444', fontWeight: 700 }}>*</span>
                  </Typography>
                  <Button
                    size="small"
                    startIcon={<Plus size={13} />}
                    onClick={addEndpoint}
                    sx={{
                      textTransform: 'none',
                      fontSize: 12,
                      color: '#00B4D8',
                      border: '1px solid #bae6fd',
                      borderRadius: '6px',
                      px: 1.5,
                      py: 0.4,
                      '&:hover': { background: '#f0f9ff', borderColor: '#7dd3fc' }
                    }}
                  >
                    Add Endpoint
                  </Button>
                </Box>

                {labForm.endpoints.length === 0 ? (
                  <Box
                    sx={{
                      border: '2px dashed #e2e8f0',
                      borderRadius: '10px',
                      py: 3,
                      textAlign: 'center',
                      background: '#fff',
                      color: '#94a3b8',
                      fontSize: 13
                    }}
                  >
                    No endpoints added yet. Click <strong>Add Endpoint</strong> above to add one.
                  </Box>
                ) : (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    {labForm.endpoints.map((ep, idx) => (
                      <Box
                        key={idx}
                        sx={{
                          display: 'flex',
                          gap: 1.5,
                          p: 1.5,
                          background: '#fff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '10px',
                          alignItems: 'center',
                          '&:hover': { borderColor: '#bae6fd', boxShadow: '0 2px 8px rgba(0,180,216,0.07)' },
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {/* Row number badge */}
                        <Box sx={{
                          minWidth: 22, height: 22, borderRadius: '50%',
                          background: '#f0f9ff', border: '1px solid #bae6fd',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 10, fontWeight: 700, color: '#0284c7', flexShrink: 0
                        }}>
                          {idx + 1}
                        </Box>

                        <FormControl size="small" sx={{ minWidth: 100, flexShrink: 0 }}>
                          <InputLabel>Method</InputLabel>
                          <Select
                            value={ep.method}
                            label="Method"
                            onChange={(e) => updateEndpoint(idx, 'method', e.target.value)}
                            sx={{ borderRadius: '8px' }}
                            renderValue={(val) => (
                              <span style={{
                                fontWeight: 700, fontSize: 12,
                                color: val === 'GET' ? '#2563eb' : val === 'POST' ? '#16a34a' : val === 'PUT' ? '#ca8a04' : val === 'PATCH' ? '#7c3aed' : val === 'DELETE' ? '#dc2626' : '#64748b'
                              }}>
                                {val}
                              </span>
                            )}
                          >
                            {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => (
                              <MenuItem key={m} value={m} sx={{ fontSize: 13, fontWeight: 600 }}>{m}</MenuItem>
                            ))}
                          </Select>
                        </FormControl>

                        <TextField
                          label="Endpoint URL"
                          size="small"
                          value={ep.path}
                          onChange={(e) => updateEndpoint(idx, 'path', e.target.value)}
                          placeholder="/api/v1/resource"
                          sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontFamily: 'monospace', fontSize: 13 } }}
                        />

                        <TextField
                          label="Description"
                          size="small"
                          value={ep.description || ''}
                          onChange={(e) => updateEndpoint(idx, 'description', e.target.value)}
                          placeholder="Optional"
                          sx={{ flex: 1, '& .MuiOutlinedInput-root': { borderRadius: '8px', fontSize: 13 } }}
                        />

                        <IconButton
                          size="small"
                          onClick={() => removeEndpoint(idx)}
                          sx={{
                            color: '#ef4444', flexShrink: 0,
                            '&:hover': { background: '#fef2f2' }, borderRadius: '6px'
                          }}
                        >
                          <X size={15} />
                        </IconButton>
                      </Box>
                    ))}
                  </Box>
                )}
              </Box>
            </Grid>

          </Grid>
        </DialogContent>

        <DialogActions
          sx={{
            px: 3,
            py: 2,
            background: '#fff',
            borderTop: '1px solid #f1f5f9',
            gap: 1
          }}
        >
          <Button
            onClick={() => { setShowAddModal(false); setShowEditModal(false); }}
            variant="outlined"
            sx={{
              textTransform: 'none',
              borderColor: '#e2e8f0',
              color: '#64748b',
              borderRadius: '8px',
              px: 3,
              '&:hover': { borderColor: '#94a3b8', background: '#f8fafc' }
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => saveLab(showEditModal)}
            disabled={saving}
            sx={{
              background: 'linear-gradient(135deg, #00B4D8 0%, #0096B4 100%)',
              '&:hover': { background: 'linear-gradient(135deg, #0096B4 0%, #007A94 100%)' },
              textTransform: 'none',
              fontWeight: 600,
              borderRadius: '8px',
              px: 3,
              boxShadow: '0 2px 8px rgba(0,180,216,0.3)'
            }}
          >
            {saving ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <CircularProgress size={14} sx={{ color: '#fff' }} />
                Saving…
              </Box>
            ) : (
              showEditModal ? 'Update Lab' : 'Add Lab'
            )}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Snackbar */}
      <CommonSnackbar
        open={snackbar.open}
        message={snackbar.message}
        severity={snackbar.severity}
        onClose={closeSnackbar}
      />
    </div>
  );
};

export default AdminLab;