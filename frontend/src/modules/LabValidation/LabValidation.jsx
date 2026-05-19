import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Box, Server, AlertCircle, ChevronLeft, ChevronRight, Search, Cpu, Zap, TrendingUp, Activity, Clock, CheckCircle2, Sparkles } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  ActiveLabCard,
  RequestAccessCard,
  CategoryFilter,
  CredentialsModal,
  RequestAccessModal,
  TerminateConfirmModal,
  ProvisionSandboxModal,
  SuccessModal,
  RequestDataGenerationModal,
  EndpointsModal,
  ModifyEndpointsModal,
  ViewAccessModal
} from './components';
import labValidationApi from './services/labValidation.api';
import './LabValidation.css';
import { useAuth } from '../../common/hooks/useAuth';
import { logError } from '../../common/utils/errorHandler';       


const LabValidation = () => {
  const { theme } = useTheme();
  const [connectors, setConnectors] = useState([]);
  const [connectorsPage, setConnectorsPage] = useState(1);
  const [connectorsTotalPages, setConnectorsTotalPages] = useState(1);
  const [connectorsTotal, setConnectorsTotal] = useState(0);
  const [connectorsLoading, setConnectorsLoading] = useState(false);
  const [activeEnvironments, setActiveEnvironments] = useState([]);
  const [allEnvironments, setAllEnvironments] = useState([]);
  const [systems, setSystems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [systemsError, setSystemsError] = useState(null);
  const [error, setError] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [requestingSystemId, setRequestingSystemId] = useState(null);
  const [selectedSandbox, setSelectedSandbox] = useState(null);
  const [selectedSystem, setSelectedSystem] = useState(null);
  const [confirmTerminate, setConfirmTerminate] = useState(null);
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [viewAccessSandbox, setViewAccessSandbox] = useState(null);
  const [envStatusFilter, setEnvStatusFilter] = useState('all');
  const [successMessage, setSuccessMessage] = useState('');
  const [systemsPage, setSystemsPage] = useState(1);
  const [systemSearch, setSystemSearch] = useState('');
  const [systemsLoading, setSystemsLoading] = useState(false);
  const [systemsTotalPages, setSystemsTotalPages] = useState(1);
  const [systemsTotal, setSystemsTotal] = useState(0);
  const [dashboardStats, setDashboardStats] = useState({ active_labs: 0, total_systems: 0, pending: 0, to_request: 0 });
  const [allCategories, setAllCategories] = useState([]);
  const [dataGenSandbox, setDataGenSandbox] = useState(null);
  const [endpointsSandbox, setEndpointsSandbox] = useState(null);
  const { user } = useAuth();
  const [modifyEndpointsSandbox, setModifyEndpointsSandbox] = useState(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState('');
  const [selectedImageName, setSelectedImageName] = useState('');
  const SYSTEMS_PER_PAGE = 12;
  const searchDebounceRef = useRef(null);

  // ── Fetch sandboxes ───────────────────────────────────────────────
  const fetchConnectors = useCallback(async (page = 1) => {
    try {
      setConnectorsLoading(true);
      const res = await labValidationApi.getSandboxes(page, 100);
      const data = Array.isArray(res) ? res : (res?.data || []);
      const total = res?.total || 0;
      const totalPages = res?.total_pages || Math.ceil(total / 10) || 1;

      const allSandboxes = data
        .filter((s) => s.status !== 'terminated')
        .map((s) => ({ ...s, name: s.name || s.system_name }));

      setConnectors(allSandboxes);
      setConnectorsTotal(total);
      setConnectorsTotalPages(totalPages);
      setConnectorsPage(page);

      const running = data.filter(
        (s) => s.status === 'running' || s.status === 'syncing' || s.status === 'requested'
      );
      setActiveEnvironments(running);
      setAllEnvironments(data.map((s) => ({ ...s, name: s.name || s.system_name })));
    } catch (err) {
      logError('LabValidation.fetchConnectors', err);
      setConnectors([]);
      setActiveEnvironments([]);
      setAllEnvironments([]);
      setError(null);
    } finally {
      setConnectorsLoading(false);
    }
  }, []);

  // {/* Connectors in Lab */}
  // ── Fetch systems with search + pagination + category (like Integration Library) ────────────────────────
  const loadSystems = useCallback(async () => {
    try {
      // Only show loading skeleton if we have no data yet (initial load)
      // For pagination, don't show skeleton - just swap the data smoothly
      if (systems.length === 0) {
        setSystemsLoading(true);
      }
      const params = { page: systemsPage, limit: SYSTEMS_PER_PAGE, name: systemSearch, exclude_with_sandboxes: true };
      if (activeCategory && activeCategory !== 'all') {
        params.category = activeCategory;
      }
      const res = await labValidationApi.getSystems(params);
      const data = Array.isArray(res) ? res : (res?.data || []);
      setSystems(data);
      const totalPages = res?.total_pages || Math.ceil((res?.total || data.length) / SYSTEMS_PER_PAGE) || 1;
      setSystemsTotalPages(totalPages);
      setSystemsTotal(res?.total || data.length);
    } catch (err) {
      logError('LabValidation.loadSystems', err);
    } finally {
      setSystemsLoading(false);
    }
  }, [systemsPage, systemSearch, activeCategory, systems.length]);

  // ── Initial load ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      setLoading(true);

      try {
        const systemsRes = await labValidationApi.getSystems({ page: 1, limit: SYSTEMS_PER_PAGE });
        const systemsData = Array.isArray(systemsRes) ? systemsRes : (systemsRes?.data || []);
        if (!cancelled) {
          setSystems(systemsData);
          setSystemsTotalPages(
            systemsRes?.total_pages ||
            Math.ceil((systemsRes?.total || systemsData.length) / SYSTEMS_PER_PAGE) || 1
          );
          setSystemsTotal(systemsRes?.total || systemsData.length);
          setSystemsError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSystemsError(err?.response?.data?.detail || err?.message || 'Failed to load systems');
        }
      }

      if (!cancelled) await fetchConnectors(1);
      
      // Fetch dashboard stats
      try {
        const statsRes = await labValidationApi.getDashboardSummary();
        if (!cancelled) {
          setDashboardStats(statsRes || { active_labs: 0, total_systems: 0, pending: 0, to_request: 0 });
        }
      } catch (err) {
        logError('LabValidation.fetchDashboardStats', err);
      }

      // Fetch all categories
      try {
        const categoriesRes = await labValidationApi.getSystemCategories();
        if (!cancelled) {
          setAllCategories(categoriesRes?.categories || []);
        }
      } catch (err) {
        logError('LabValidation.fetchCategories', err);
      }
      
      if (!cancelled) setLoading(false);
    };

    loadAll();
    return () => { cancelled = true; };
  }, []);

  // ── Auto-fetch systems when page, search, or category changes (like Integration Library) ────
  useEffect(() => {
    loadSystems();
  }, [loadSystems]);

  // ── Cleanup debounce timer on unmount ─────────────────────────────
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  // ── Handlers ──────────────────────────────────────────────────────
  const handleRequestAccessClick = (systemId) => {
    const system = systems.find((s) => s.id === systemId);
    if (system) setSelectedSystem(system);
  };

  const handleProvisionSandbox = async (formData) => {
    try {
      await labValidationApi.provisionSandbox(formData);
      setShowProvisionModal(false);
      setSuccessMessage('Sandbox provisioned successfully! You will receive an email notification once it is ready.');
      setShowSuccessModal(true);
      await fetchConnectors(1);
    } catch (err) {
      throw err;
    }
  };

  const handleRequestAccess = async (requestData) => {
    try {
      setRequestingSystemId(selectedSystem?.id);
      await labValidationApi.requestAccess(requestData);
      setSelectedSystem(null);
      setSuccessMessage('Access request submitted successfully! You will receive an email notification once it is approved.');
      setShowSuccessModal(true);
      await fetchConnectors(1);
    } catch (err) {
      logError('LabValidation.handleRequestAccess', err);
      if (err.response && err.response.status >= 400) throw err;
      else setSelectedSystem(null);
    } finally {
      setRequestingSystemId(null);
    }
  };

  const handleRequestCredentials = async (sandboxId, systemName) => {
    try {
      const res = await labValidationApi.requestCredentials(sandboxId, systemName);
      const sentTo = res?.sent_to;
      setSuccessMessage(
        sentTo
          ? `Credentials for ${systemName || 'this lab'} have been emailed to ${sentTo}.`
          : 'Credentials have been emailed to your registered address.'
      );
      setShowSuccessModal(true);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const errorMsg = (detail && (detail.message || detail)) || err?.message || 'Failed to send credentials email.';
      alert(`Error: ${typeof errorMsg === 'string' ? errorMsg : 'Failed to send credentials email.'}`);
    }
  };

  const handleTerminateConnector = (connectorId, connectorName) => {
    setConfirmTerminate({ id: connectorId, name: connectorName });
  };

  const openImageModal = (imageUrl, imageName) => {
    setSelectedImage(imageUrl);
    setSelectedImageName(imageName);
    setShowImageModal(true);
  };

  const closeImageModal = () => {
    setShowImageModal(false);
    setSelectedImage('');
    setSelectedImageName('');
  };

  const confirmTerminateAction = async (reason) => {
    if (!confirmTerminate) return;
    try {
      const response = await labValidationApi.terminateSandbox(confirmTerminate.id, reason);
      setConfirmTerminate(null);
      
      // Show different messages based on response
      if (response.status === 'pending_termination') {
        // Regular user - termination request submitted
        setSuccessMessage('Termination request has been sent to the admin for review.');
      } else {
        // Admin/Superadmin - actually terminated. Fold ticket ID into the
        // same styled modal instead of showing a second browser alert().
        const ticketNote = response.ticket_id
          ? ` A support ticket (${response.ticket_id}) has been created for this termination.`
          : '';
        setSuccessMessage(`Connector terminated successfully.${ticketNote}`);
      }
      setShowSuccessModal(true);

      await fetchConnectors(connectorsPage);
    } catch (err) {
      const errorMsg = err?.response?.data?.message || err?.response?.data?.detail || 'Failed to terminate connector';
      alert(`Error: ${errorMsg}`);
      setConfirmTerminate(null);
    }
  };


  // ── Derived state ─────────────────────────────────────────────────
  // Systems are already filtered on the backend to exclude those with active sandboxes
  const filteredSystems = systems;

  // Use allCategories fetched from API instead of deriving from current page
  const availableCategories = allCategories;

  const displayedEnvironments = useMemo(() => {
  if (envStatusFilter === 'active') {
    // Active: only running labs
    return allEnvironments.filter(s => s.status === 'running' || s.status === 'pending_termination');
  }
  if (envStatusFilter === 'pending') {
    // Pending: requested, syncing, pending status
    return allEnvironments.filter(s => 
      s.status === 'requested' || s.status === 'syncing' || s.status === 'pending'
    );
  }
  if (envStatusFilter === 'terminated') {
    return allEnvironments.filter(s => s.status === 'terminated');
  }
  // All: show everything except terminated
  return allEnvironments.filter(s => s.status !== 'terminated');
}, [allEnvironments, envStatusFilter]);

  // Smart pagination: Show limited page numbers with ellipsis
  const getPaginationPages = (currentPage, totalPages) => {
    if (totalPages <= 5) {
      // Show all pages if there are 5 or fewer
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    
    const pages = [];
    const maxVisible = 5; // Maximum number of page buttons to show
    
    if (currentPage <= 3) {
      // Near the beginning: 1, 2, 3, 4, ..., totalPages
      pages.push(1, 2, 3, 4, '...', totalPages);
    } else if (currentPage >= totalPages - 2) {
      // Near the end: 1, ..., totalPages-3, totalPages-2, totalPages-1, totalPages
      pages.push(1, '...', totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
    } else {
      // Middle: 1, ..., currentPage-1, currentPage, currentPage+1, ..., totalPages
      pages.push(1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages);
    }
    
    return pages;
  };

  // ── Loading screen ────────────────────────────────────────────────
  if (loading) {
    return (
      <div className={`lab-validation theme-${theme}`}>
        <div className="loading-container">
          <div className="loading-spinner" />
          <span>Loading Lab Validation...</span>
        </div>
      </div>
    );
  }

  // Summary Card Component
const SummaryCard = ({ label, description, icon: Icon }) => (
  <div className="lab-summary-card">
    <div className="lab-summary-card-info">
      <div className="lab-summary-card-head">
        <div className="lab-summary-card-icon">
          <Icon size={16} />
        </div>
        <h3>{label}</h3>
      </div>
      <p>{description}</p>
    </div>
  </div>
);

// ── Render ────────────────────────────────────────────────────────
  return (
    <div className={`lab-validation theme-${theme}`}>

      {/* Header */}
      <div className="lab-header">
        <h1 className="text-[1.5rem]">Labs</h1>
        <p>Sandbox & live environments for connector testing. {dashboardStats.active_labs} active labs.</p>
      </div>

      {/* Quick Stats Dashboard */}
      <div className="lab-summary-grid mb-8">
        <SummaryCard 
          key="active-labs"
          label="Active Labs"
          description={`${dashboardStats.active_labs} environments currently running`}
          icon={Activity}
        />
        <SummaryCard 
          key="total-systems"
          label="Total Systems"
          description={`${dashboardStats.total_systems} connector systems available`}
          icon={Server}
        />
        <SummaryCard 
          key="pending-requests"
          label="Pending Requests"
          description={`${dashboardStats.pending} requests awaiting approval`}
          icon={Clock}
        />
        <SummaryCard 
          key="to-request"
          label="To Request"
          description={`${dashboardStats.to_request} systems ready for setup`}
          icon={Box}
        />
      </div>

      {(error || systemsError) && (
        <div className="empty-state" style={{ color: '#ef4444', marginBottom: 24 }}>
          <AlertCircle size={24} />
          {error && <p>{error}</p>}
          {systemsError && <p>Systems: {systemsError}</p>}
        </div>
      )}

      {/* ── Lab Environments ── */}
      <section className="active-environments-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 className="section-header" style={{ margin: 0 }}>Lab Environments</h2>
          <select
            value={envStatusFilter}
            onChange={e => setEnvStatusFilter(e.target.value)}
            style={{
              padding: '10px 20px',
              borderRadius: '10px',
              border: '1px solid #e0e0e0',
              fontSize: '14px',
              fontWeight: '600',
              color: envStatusFilter === 'active' ? '#10b981' 
                    : envStatusFilter === 'pending' ? '#f59e0b'
                    : '#1a1a1a',
              background: '#ffffff',
              cursor: 'pointer',
              outline: 'none',
              transition: 'all 0.2s',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            }}
            onFocus={(e) => {
              e.currentTarget.style.boxShadow = '0 0 0 3px rgba(91, 80, 232, 0.1)';
              e.currentTarget.style.borderColor = '#5b50e8';
            }}
            onBlur={(e) => {
              e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.05)';
              e.currentTarget.style.borderColor = '#e0e0e0';
            }}
          >
            <option value="all" style={{ color: '#1a1a1a', fontWeight: '600' }}>All</option>
            <option value="active" style={{ color: '#10b981', fontWeight: '600' }}>✓ Active</option>
            <option value="pending" style={{ color: '#f59e0b', fontWeight: '600' }}>• Pending</option>
          </select>
        </div>

        {displayedEnvironments.length > 0 ? (
          <div className="environments-grid">
            {displayedEnvironments.map((env) => (
              <ActiveLabCard
                key={env.id}
                environment={env}
                onRequestCredentials={handleRequestCredentials}
                onTerminate={handleTerminateConnector}
                onViewAccess={(env) => setViewAccessSandbox(env)}
                onRequestDataGeneration={(env) => setDataGenSandbox(env)}
                onViewEndpoints={(env) => setEndpointsSandbox(env)}
                onModifyEndpoints={(env) => setModifyEndpointsSandbox(env)}
                onImageClick={openImageModal}
              />
            ))}
          </div>
        ) : (
          <div className="empty-state" style={{ padding: '60px 20px' }}>
            <div style={{ 
              width: '80px', 
              height: '80px', 
              margin: '0 auto 20px',
              background: theme === 'dark' ? 'rgba(0, 180, 216, 0.1)' : 'rgba(0, 180, 216, 0.05)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Server size={40} style={{ color: '#00B4D8', opacity: 0.6 }} />
            </div>
            <h3 style={{ 
              fontSize: '18px', 
              fontWeight: '600', 
              color: theme === 'dark' ? '#ffffff' : '#0f172a',
              marginBottom: '8px'
            }}>
              {envStatusFilter === 'pending' ? 'No Pending Requests' : 'No Active Environments'}
            </h3>
            <p style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', marginBottom: '20px' }}>
              {envStatusFilter === 'pending'
                ? 'No lab requests are currently pending approval'
                : 'Request access to lab environments below to get started'}
            </p>
            {envStatusFilter !== 'pending' && (
              <button
                onClick={() => setShowProvisionModal(true)}
                style={{
                  padding: '10px 20px',
                  background: '#00B4D8',
                  border: 'none',
                  borderRadius: '8px',
                  color: 'white',
                  fontSize: '14px',
                  fontWeight: '500',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 180, 216, 0.3)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <Zap size={16} />
                Provision New Sandbox
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── Request Access ── */}
      <section className="request-access-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 className="section-header" style={{ margin: 0 }}>Request Access — Lab Environments</h2>
          <button
            onClick={() => setShowProvisionModal(true)}
            style={{
              padding: '10px 20px', background: '#00B4D8', border: 'none',
              borderRadius: '8px', color: 'white', fontSize: '14px',
              fontWeight: '500', cursor: 'pointer', display: 'flex',
              alignItems: 'center', gap: '8px',
            }}
          >
            <Server size={16} />
            Provision New Sandbox
          </button>
        </div>

        {/* Search Bar */}
        <div style={{ position: 'relative', marginBottom: '16px' }}>
          <Search 
            size={18} 
            style={{ 
              position: 'absolute', 
              left: '12px', 
              top: '50%', 
              transform: 'translateY(-50%)',
              color: theme === 'dark' ? '#64748b' : '#94a3b8',
              pointerEvents: 'none',
              zIndex: 1
            }} 
          />
          <input
            type="text"
            placeholder="Search lab environments..."
            value={systemSearch}
            onChange={(e) => {
              const value = e.target.value;
              setSystemSearch(value);
              setSystemsPage(1); // Reset to page 1 when searching
            }}
            className="lab-search-input"
            style={{
              width: '100%', 
              padding: '12px 12px 12px 42px',
              border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #d8dae0',
              borderRadius: '8px',
              fontSize: '14px', 
              boxSizing: 'border-box',
              background: theme === 'dark' ? '#172132' : '#fafafa',
              color: theme === 'dark' ? '#ffffff' : '#0f172a',
              boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04)',
              outline: 'none'
            }}
          />
        </div>

        <CategoryFilter
          activeCategory={activeCategory}
          onCategoryChange={(category) => {
            setActiveCategory(category);
            setSystemsPage(1); // Reset to page 1 when changing category
          }}
          availableCategories={availableCategories}
        />

        <div>
          {systemsLoading ? (
            <div className="lab-catalog-grid">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} style={{
                  background: theme === 'dark' ? '#1a1f2e' : '#ffffff',
                  border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  animation: 'pulse 1.5s ease-in-out infinite'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '50%',
                      background: theme === 'dark' ? '#0f1117' : '#f1f5f9',
                      animation: 'shimmer 2s infinite'
                    }} />
                    <div style={{ flex: 1 }}>
                      <div style={{
                        height: '14px',
                        width: '70%',
                        background: theme === 'dark' ? '#0f1117' : '#f1f5f9',
                        borderRadius: '4px',
                        marginBottom: '8px',
                        animation: 'shimmer 2s infinite'
                      }} />
                      <div style={{
                        height: '12px',
                        width: '40%',
                        background: theme === 'dark' ? '#0f1117' : '#f1f5f9',
                        borderRadius: '4px',
                        animation: 'shimmer 2s infinite 0.3s'
                      }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredSystems.length > 0 ? (
            <>
              <div className="lab-catalog-grid">
                {filteredSystems.map((system) => (
                  <RequestAccessCard
                    key={system.id}
                    system={system}
                    onRequestAccess={handleRequestAccessClick}
                    isRequesting={requestingSystemId === system.id}
                    onImageClick={openImageModal}
                  />
                ))}
              </div>

              {/* Pagination Controls - Like Integration Library */}
              {systemsTotalPages > 1 && (
                <div className="pagination-controls" style={{ marginTop: '24px', marginBottom: '32px' }}>
                  <button
                    className="pagination-btn"
                    onClick={() => setSystemsPage((p) => Math.max(1, p - 1))}
                    disabled={systemsPage <= 1}
                  >
                    <ChevronLeft size={16} /> Previous
                  </button>

                  <div className="pagination-pages">
                    {getPaginationPages(systemsPage, systemsTotalPages).map((page, index) => (
                      page === '...' ? (
                        <span key={`ellipsis-${index}`} className="pagination-ellipsis">...</span>
                      ) : (
                        <button
                          key={page}
                          className={`pagination-page-btn ${page === systemsPage ? 'active' : ''}`}
                          onClick={() => setSystemsPage(page)}
                        >
                          {page}
                        </button>
                      )
                    ))}
                  </div>

                  <button
                    className="pagination-btn"
                    onClick={() => setSystemsPage((p) => Math.min(systemsTotalPages, p + 1))}
                    disabled={systemsPage >= systemsTotalPages}
                  >
                    Next <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state" style={{ padding: '60px 20px' }}>
              <div style={{ 
                width: '80px', 
                height: '80px', 
                margin: '0 auto 20px',
                background: theme === 'dark' ? 'rgba(0, 180, 216, 0.1)' : 'rgba(0, 180, 216, 0.05)',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Box size={40} style={{ color: '#00B4D8', opacity: 0.6 }} />
              </div>
              <h3 style={{ 
                fontSize: '18px', 
                fontWeight: '600', 
                color: theme === 'dark' ? '#ffffff' : '#0f172a',
                marginBottom: '8px'
              }}>
                {systemSearch ? 'No Results Found' : 'No Systems Available'}
              </h3>
              <p style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b', marginBottom: '20px' }}>
                {systemSearch 
                  ? `No lab environments match "${systemSearch}"`
                  : activeCategory === 'all' 
                    ? 'No lab environments available at the moment'
                    : `No systems available in the ${activeCategory} category`}
              </p>
              {(systemSearch || activeCategory !== 'all') && (
                <button
                  onClick={() => {
                    setSystemSearch('');
                    setActiveCategory('all');
                    setSystemsPage(1);
                  }}
                  style={{
                    padding: '8px 16px',
                    background: 'transparent',
                    border: `2px solid ${theme === 'dark' ? '#1e293b' : '#e2e8f0'}`,
                    borderRadius: '8px',
                    color: theme === 'dark' ? '#94a3b8' : '#64748b',
                    fontSize: '13px',
                    fontWeight: '500',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#00B4D8';
                    e.currentTarget.style.color = '#00B4D8';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
                    e.currentTarget.style.color = theme === 'dark' ? '#94a3b8' : '#64748b';
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Modals ── */}
      {selectedSandbox && (
        <CredentialsModal
          sandboxId={selectedSandbox.id}
          systemName={selectedSandbox.systemName}
          systemCategory={selectedSandbox.category}
          onClose={() => setSelectedSandbox(null)}
        />
      )}

      {selectedSystem && (
        <RequestAccessModal
          system={selectedSystem}
          onClose={() => setSelectedSystem(null)}
          onSubmit={handleRequestAccess}
        />
      )}

      {showProvisionModal && (
        <ProvisionSandboxModal
          onClose={() => setShowProvisionModal(false)}
          onSubmit={handleProvisionSandbox}
        />
      )}

      {confirmTerminate && (
        <TerminateConfirmModal
          title="Terminate Connector"
          titleColor="#ef4444"
          message={`Are you sure you want to request termination of the ${confirmTerminate.name} lab environment? This action will submit a support ticket and the environment will be decommissioned after review.`}
          onConfirm={confirmTerminateAction}
          onCancel={() => setConfirmTerminate(null)}
        />
      )}

      {viewAccessSandbox && (
        <ViewAccessModal
          sandbox={viewAccessSandbox}
          onClose={() => setViewAccessSandbox(null)}
          onRequestCredentials={async (sandboxId, systemName) => {
            await handleRequestCredentials(sandboxId, systemName);
          }}
        />
      )}

      {modifyEndpointsSandbox && (
        <ModifyEndpointsModal
          sandbox={modifyEndpointsSandbox}
          onClose={() => setModifyEndpointsSandbox(null)}
          userRole={user?.role}
          onSuccess={(message) => {
            setSuccessMessage(message || 'Request submitted successfully!');
            setShowSuccessModal(true);
          }}
        />
      )}

      {dataGenSandbox && (
        <RequestDataGenerationModal
          sandbox={dataGenSandbox}
          onClose={() => setDataGenSandbox(null)}
          onSuccess={(message) => {
            setSuccessMessage(message || 'Data generation request submitted successfully!');
            setShowSuccessModal(true);
          }}
        />
      )}

      {endpointsSandbox && (
  <EndpointsModal
    sandbox={endpointsSandbox}
    onClose={() => setEndpointsSandbox(null)}
  />
)}

      {showSuccessModal && (
        <SuccessModal
          title="Request Submitted Successfully!"
          message={successMessage}
          onClose={() => setShowSuccessModal(false)}
        />
      )}

      {/* Image Modal */}
      {showImageModal && (
        <div
          className="ib-image-modal-overlay"
          onClick={closeImageModal}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
        >
          <div
            className="ib-image-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'white',
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '90%',
              maxHeight: '90%',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center'
            }}
          >
            <button
              className="ib-image-modal-close"
              onClick={closeImageModal}
              style={{
                position: 'absolute',
                top: '12px',
                right: '12px',
                background: 'none',
                border: 'none',
                fontSize: '24px',
                cursor: 'pointer',
                color: '#666',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '6px',
                transition: 'background 0.2s ease'
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = '#f0f0f0'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
            >
              ×
            </button>
            <h3 className="ib-image-modal-title" style={{
              margin: '0 0 16px 0',
              fontSize: '18px',
              fontWeight: '600',
              color: '#333',
              textAlign: 'center'
            }}>{selectedImageName}</h3>
            <img
              src={selectedImage}
              alt={selectedImageName}
              className="ib-image-modal-image"
              style={{
                maxWidth: '100%',
                maxHeight: '70vh',
                objectFit: 'contain',
                borderRadius: '8px'
              }}
            />
          </div>
        </div>
      )}

    </div>
  );
};

export default LabValidation;