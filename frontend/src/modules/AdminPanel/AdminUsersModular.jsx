import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import './admin.css';
import { getFrontendUrl } from '../../common/utils/apiUtils.js';
import { useAuth } from '../../common/hooks/useAuth.js';
import { connectorsAdminApi } from '../Integrationlibrary/services/connectors/admin.api';
import { connectorsSuperadminApi } from '../Integrationlibrary/services/connectors/superadmin.api';

// Import modular components
import AdminContainer from './components/AdminContainer';
import CompaniesHome from './components/CompaniesHome';
import TenantDetailView from './components/TenantDetailView';
import ConnectorAssetApprovalDialog from '../integration/components/ConnectorAssetApprovalDialog';

// Import utilities and hooks
import { useAdminData } from './hooks/useAdminData';
import { extractErrorMessage, decodeTokenPayload, formatDateTime, csvEscape, downloadCsv } from './utils/adminUtils';
import { normalizeApiOrigin, withAuth, authenticatedFetch } from '../../common/utils/apiUtils.js';
import { logError, copyToClipboard } from '../../common/utils/errorHandler';
import { useSuperAdminPermissions } from '../../common/hooks/useSuperAdminPermissions';

export default function AdminUsersModular({ showOnlyCompanies = false }) {
  const { hasPermission } = useSuperAdminPermissions();
  const navigate = useNavigate();
  const { tenantId } = useParams();
  const { verifyAuth } = useAuth(); // Add verifyAuth for user context refresh
  const [successMessage, setSuccessMessage] = useState(''); // Add success state for CommonSnackbar
  const [errorMessage, setErrorMessage] = useState(''); // Add error state for CommonSnackbar
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [pendingRejectRequest, setPendingRejectRequest] = useState(null);
  const [showAssetApprovalDialog, setShowAssetApprovalDialog] = useState(false);
  const [pendingApprovalRequest, setPendingApprovalRequest] = useState(null);
  const [isApproving, setIsApproving] = useState(false);
  
  // Use the custom hook for all state management
  const {
    // State
    users, setUsers,
    companies, setCompanies,
    companyInfo, setCompanyInfo,
    companiesPagination, setCompaniesPagination,
    usersPagination, setUsersPagination,
    adminCompany, setAdminCompany,
    selectedTenant, setSelectedTenant,
    viewMode, setViewMode,
    detailTab, setDetailTab,
    companyNameDraft, setCompanyNameDraft,
    isSuper, setIsSuper,
    oauthUsers, setOauthUsers,
    showCompanyForm, setShowCompanyForm,
    loading, setLoading,
    tenantLoading, setTenantLoading,
    error, setError,
    info, setInfo,
    forbidden, setForbidden,
    companySearch, setCompanySearch,
    catalogSearch, setCatalogSearch,
    catalogTypeFilter, setCatalogTypeFilter,
    catalogSort, setCatalogSort,
    refreshNonce, setRefreshNonce,
    lastRefreshedAt, setLastRefreshedAt,
    form, setForm,
    editingUser, setEditingUser,
    editForm, setEditForm,
    purchasedConnectorIds, setPurchasedConnectorIds,
    purchasedConnectorMeta, setPurchasedConnectorMeta,
    selectedMarketConns, setSelectedMarketConns,
    selectedPurchasedConns, setSelectedPurchasedConns,
    connectorRequests, setConnectorRequests,
    connectorLoading, setConnectorLoading,
    connectorBusy, setConnectorBusy,
    requestBusyId, setRequestBusyId,
    connectorCatalog,
    connectorSubTab, setConnectorSubTab,
    connectorSearch, setConnectorSearch,
    connectorTypeFilter, setConnectorTypeFilter,
    connectorSort, setConnectorSort,
    connectorDensity, setConnectorDensity,
    notificationSearch, setNotificationSearch,
    notificationStatusFilter, setNotificationStatusFilter,
    notificationSort, setNotificationSort,
    selectedRequestIds, setSelectedRequestIds,
    
    // Computed values
    token,
    tenantFromStorage,
    tenantFromToken,
    effectiveTenantId,
    setEffectiveTenantId,
    selectedCompany,
    currentTenant,
    catalogById,
    purchasedCatalog,
    marketplaceCatalog,
    filteredCompanies,
    catalogTypeOptions,
    filteredCatalog,
    connectorTypeOptions,
    filteredPurchasedCatalog,
    filteredMarketplaceCatalog,
    pendingConnectorRequests,
    filteredConnectorRequests,
    adminUser,
    canManageConnectors,
    
    // Functions
    fetchCompaniesList,
    fetchUsersList,
    fetchAdminUsersList,
    fetchCompanyDetails,
    fetchCompanyInfo,
  } = useAdminData();

  // Event handlers
  function openCompany(companyId) {
    // Store the current page before navigating
    const urlParams = new URLSearchParams(window.location.search);
    const currentPage = parseInt(urlParams.get('page')) || 1;
    sessionStorage.setItem('lastCompaniesPage', currentPage.toString());
    navigate(`/admin/company/${companyId}`);
  }

  function backToCompanies() {
    const storedPage = sessionStorage.getItem('lastCompaniesPage') || '1';
    navigate(`/admin/companies?page=${storedPage}`);
  }

  function backToLanding() {
    navigate('/overview');
  }

  function refreshTenantData() {
    if (!currentTenant) return;
    setRefreshNonce((prev) => prev + 1);
  }

  async function copyTenantId() {
    if (!currentTenant) return;
    const success = await copyToClipboard(currentTenant, 'AdminUsersModular.copyTenantId');
    if (success) {
      setInfo('Tenant ID copied.');
    } else {
      setError('Could not copy tenant ID.');
    }
  }

  async function handleRenameCompany() {
    if (!isSuper || !selectedTenant) return;
    const nextName = companyNameDraft.trim();
    if (!nextName) {
      setError('Company name cannot be empty.');
      return;
    }

    try {
      const apiUrl = normalizeApiOrigin();
      const res = await authenticatedFetch(`${apiUrl}/superadmin/companies/${selectedTenant}`, {
        method: 'PATCH',
        ...withAuth(token, {
          headers: {
            'Content-Type': 'application/json',
          },
        }),
        body: JSON.stringify({ name: nextName }),
      });
      if (!res.ok) {
        const errorText = await res.text();
        const errorMessage = extractErrorMessage(errorText, 'Failed to rename company');
        throw new Error(errorMessage);
      }
      setCompanies((prev) =>
        prev.map((company) =>
          company.id === selectedTenant ? { ...company, name: nextName } : company,
        ),
      );
      // Also update companyInfo if it's the current company
      setCompanyInfo((prev) =>
        prev && prev.id === selectedTenant ? { ...prev, name: nextName } : prev
      );
      setSuccessMessage('Company updated. The company name has been successfully updated.');
    } catch (err) {
      logError('AdminUsersModular.handleRenameCompany', err);
      // Show the actual backend error message in the snackbar
      setError(err.message || 'Unable to rename company.');
    }
  }

  async function handleDeleteCompany() {
    if (!isSuper || !selectedTenant) return;
    if (!window.confirm('Delete this company and all its data?')) return;

    try {
      const apiUrl = normalizeApiOrigin();
      const res = await fetch(`${apiUrl}/superadmin/companies/${selectedTenant}`, {
        method: 'DELETE',
        ...withAuth(token),
      });
      if (!res.ok) {
        throw new Error(extractErrorMessage(await res.text(), 'Failed to delete company'));
      }

      const result = await res.json();
      
      // Check if deletion was confirmed by backend
      if (result.deleted) {
        // Clear all state related to the deleted company
        setUsers([]);
        setPurchasedConnectorIds(new Set());
        setPurchasedConnectorMeta(new Map());
        setConnectorRequests([]);
        setCompanyInfo(null);
        
        // Fetch updated companies list
        const comps = await fetchCompaniesList();
        setCompanies(comps);
        setViewMode('companies');
        
        // Select first available company or clear selection
        if (!comps.some((c) => c.id === selectedTenant)) {
          setSelectedTenant(comps[0]?.id || '');
        }
        
        setSuccessMessage('Company deleted. The company and all its data have been permanently removed.');
        
        // CRITICAL: Navigate away from deleted company page using React Router
        const currentPath = window.location.pathname;
        const deletedCompanyId = selectedTenant;
        if (currentPath.includes(`/admin/company/${deletedCompanyId}`) || 
            currentPath.includes(`/superadmin/companies/${deletedCompanyId}`)) {
          // Use navigate instead of window.location for proper React Router navigation
          navigate('/admin/company');
        }
      }
    } catch (err) {
      logError('AdminUsersModular.handleDeleteCompany', err);
      showError('Unable to delete company.');
    }
  }

  async function handleRemoveAdmin() {
    if (!isSuper || !selectedTenant) return;
    if (!window.confirm('Remove the admin user for this company?')) return;

    try {
      const apiUrl = normalizeApiOrigin();
      const res = await fetch(`${apiUrl}/superadmin/companies/${selectedTenant}/admin`, {
        method: 'DELETE',
        ...withAuth(token),
      });
      if (!res.ok) {
        throw new Error(extractErrorMessage(await res.text(), 'Failed to remove admin'));
      }

      const listRes = await fetch(`${apiUrl}/admin/${selectedTenant}/users`, {
        ...withAuth(token),
      });
      if (!listRes.ok) {
        throw new Error(extractErrorMessage(await listRes.text(), 'Failed to refresh users'));
      }
      setUsers(await listRes.json());
      setSuccessMessage('Admin removed successfully.');
    } catch (err) {
      logError('AdminUsersModular.handleRemoveAdmin', err);
      showError('Unable to remove admin.');
    }
  }

  function toggleMarketplaceSelection(connectorId) {
    if (!canManageConnectors) return;
    setSelectedMarketConns((prev) => {
      const next = new Set(prev);
      if (next.has(connectorId)) next.delete(connectorId);
      else next.add(connectorId);
      return next;
    });
  }

  function togglePurchasedSelection(connectorId) {
    if (!canManageConnectors) return;
    setSelectedPurchasedConns((prev) => {
      const next = new Set(prev);
      if (next.has(connectorId)) next.delete(connectorId);
      else next.add(connectorId);
      return next;
    });
  }

  function selectAllFilteredMarketplace() {
    if (!canManageConnectors) return;
    setSelectedMarketConns((prev) => {
      const next = new Set(prev);
      filteredMarketplaceCatalog.forEach((connector) => next.add(connector.id));
      return next;
    });
  }

  function clearMarketplaceSelection() {
    if (!canManageConnectors) return;
    setSelectedMarketConns(new Set());
  }

  function selectAllFilteredPrebuilt() {
    if (!canManageConnectors) return;
    setSelectedPurchasedConns((prev) => {
      const next = new Set(prev);
      filteredPurchasedCatalog.forEach((connector) => next.add(connector.id));
      return next;
    });
  }

  function clearPrebuiltSelection() {
    if (!canManageConnectors) return;
    setSelectedPurchasedConns(new Set());
  }

  async function handleSwitchToCompany(companyId, companyName) {
    if (!isSuper) return;
    
    setError('');
    setInfo('');
    
    try {
      const apiUrl = normalizeApiOrigin();
      const res = await fetch(`${apiUrl}/superadmin/impersonate?tenant_id=${companyId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include', // Important for cookies
      });
      
      if (!res.ok) {
        throw new Error(extractErrorMessage(await res.text(), 'Failed to switch to company'));
      }
      
      const result = await res.json();

      // Auth is cookie-based: backend sets httpOnly auth cookies on the impersonate response.
      // The JWT is intentionally NOT returned in the body to prevent it being stored in
      // JS-accessible storage (XSS protection).
      const impersonatedUser = result.user || {
        id: result.impersonated_user_id,
        email: result.impersonated_email,
      };

      if (result.is_impersonating || result.impersonated_user_id) {
        // Update user data to reflect impersonation with actual impersonated user details
        const userData = {
          ...impersonatedUser, // Use impersonated user data instead of super admin data
          tenant_id: companyId,
          tenant_name: companyName,
          role: 'admin',
          is_impersonating: true,
        };
        localStorage.setItem('userData', JSON.stringify(userData));
        
        // CRITICAL: Refresh user context from backend to get updated impersonated user data
        // This ensures the header and popup show correct impersonated admin info
        await verifyAuth(true); // Force verification to get fresh user data
        
        // Update connectx_user with impersonated context for immediate UI updates
        const currentUserData = JSON.parse(localStorage.getItem('connectx_user') || '{}');
        const updatedConnectxUser = {
          ...currentUserData,
          ...userData, // Merge with impersonated user data
        };
        localStorage.setItem('connectx_user', JSON.stringify(updatedConnectxUser));
        
        setSuccessMessage(`Switched to ${companyName}. You are now viewing as this company.`);
        
        // Redirect to integration library after a short delay
        setTimeout(() => {
          window.location.href = getFrontendUrl('/overview');
        }, 1500);
      } else {
        throw new Error('Impersonation failed: invalid response from server');
      }
    } catch (err) {
      logError('AdminUsersModular.handleSwitchToCompany', err);
      setError('Unable to switch to company workspace.');
    }
  }

  function handleCompanyCreated(tenantId) {
    setSelectedTenant(tenantId);
    setInfo('Company created. Click the company card to open details.');
    // Refresh the companies list to show the newly created company
    fetchCompaniesList(1, 10);
  }

  function toggleRequestSelection(requestId) {
    setSelectedRequestIds((prev) => {
      const next = new Set(prev);
      if (next.has(requestId)) next.delete(requestId);
      else next.add(requestId);
      return next;
    });
  }

  function selectAllPendingRequests() {
    const pendingIds = filteredConnectorRequests
      .filter((request) => request.status === 'PENDING')
      .map((request) => request.id);
    setSelectedRequestIds(new Set(pendingIds));
  }

  function clearSelectedRequests() {
    setSelectedRequestIds(new Set());
  }

  function exportConnectorSnapshot() {
    const rows = [
      ...purchasedCatalog.map((connector) => [
        'Prebuilt',
        connector.id,
        connector.name,
        connector.type,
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
    setInfo('Connector snapshot exported.');
  }

  function exportRequestsSnapshot() {
    const rows = connectorRequests.map((request) => [
      request.id,
      request.connector_id,
      request.connector_name,
      request.connector_type,
      request.status,
      request.requested_by_name || request.requested_by_email || '',
      request.sla_state || '',
      formatDateTime(request.created_at),
      formatDateTime(request.decided_at),
    ]);
    downloadCsv(
      `tenant-${currentTenant || 'unknown'}-connector-requests.csv`,
      [
        'Request ID',
        'Connector ID',
        'Connector Name',
        'Connector Type',
        'Status',
        'Requester',
        'SLA',
        'Created At',
        'Decided At',
      ],
      rows,
    );
    setInfo('Connector request report exported.');
  }

  async function processConnectorRequestDecision(request, action, reason = '') {
    if (!isSuper) return;
    if (!request?.id) return;

    // If action is approve, show the asset upload dialog instead
    if (action === 'grant' || action === 'approve') {
      setPendingApprovalRequest(request);
      setShowAssetApprovalDialog(true);
      return;
    }

    // Handle decline/reject
    setError('');
    setInfo('');
    setRequestBusyId(request.id);
    try {
      const mappedAction = action === 'deny' || action === 'reject' ? 'decline' : action;
      const payload = { action: mappedAction };
      if (mappedAction === 'decline') {
        payload.reason = (reason || 'Declined by superadmin').trim();
      }

      const updated = await connectorsSuperadminApi.decideRequest(request.id, token, payload);
      setConnectorRequests((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      );
      setSelectedRequestIds((prev) => {
        const next = new Set(prev);
        next.delete(request.id);
        return next;
      });
      setRefreshNonce((prev) => prev + 1);
    } catch (err) {
      logError('AdminUsersModular.processConnectorRequestDecision', err);
      setError('Unable to process connector request.');
    } finally {
      setRequestBusyId('');
    }
  }

  async function approveConnectorRequestWithAssets(guideFile, jsonFile) {
    if (!isSuper || !pendingApprovalRequest) return;

    setIsApproving(true);
    setError('');

    try {
      // No custom assets uploaded: approve like a normal request.
      if (!guideFile && !jsonFile) {
        const updated = await connectorsSuperadminApi.decideRequest(pendingApprovalRequest.id, token, {
          action: 'approve',
        });

        setConnectorRequests((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
        );

        if (updated.status === 'GRANTED') {
          setPurchasedConnectorIds((prev) => {
            const next = new Set(prev);
            next.add(updated.connector_id);
            return next;
          });
          setPurchasedConnectorMeta((prev) => {
            const next = new Map(prev);
            next.set(updated.connector_id, {
              name: updated.connector_name || updated.connector_id,
              type: updated.connector_type || 'Unknown',
              status: 'IN_PROGRESS',
            });
            return next;
          });
        }

        setSelectedRequestIds((prev) => {
          const next = new Set(prev);
          next.delete(pendingApprovalRequest.id);
          return next;
        });

        setSuccessMessage(`Connector "${pendingApprovalRequest.connector_name}" approved`);
        setRefreshNonce((prev) => prev + 1);
        setPendingApprovalRequest(null);
        setShowAssetApprovalDialog(false);
        return;
      }

      const formData = new FormData();
      if (guideFile) formData.append('guide_file', guideFile);
      if (jsonFile) formData.append('json_file', jsonFile);

      const apiUrl = normalizeApiOrigin();
      // Use withAuth to properly handle authentication headers and credentials
      // Note: Don't set Content-Type header with FormData - let browser set it automatically
      const fetchOptions = withAuth(token, {
        method: 'POST',
        body: formData,
      });
      
      const response = await authenticatedFetch(
        `${apiUrl}/integration/superadmin/requests/${pendingApprovalRequest.id}/approve-with-assets`,
        fetchOptions
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({message: response.statusText}));
        throw new Error(errorData.detail || errorData.message || 'Failed to approve request');
      }

      const updated = await response.json();
      
      setConnectorRequests((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
      );
      
      if (updated.status === 'GRANTED') {
        setPurchasedConnectorIds((prev) => {
          const next = new Set(prev);
          next.add(updated.connector_id);
          return next;
        });
        setPurchasedConnectorMeta((prev) => {
          const next = new Map(prev);
          next.set(updated.connector_id, {
            name: updated.connector_name || updated.connector_id,
            type: updated.connector_type || 'Unknown',
            status: 'IN_PROGRESS',
          });
          return next;
        });
      }

      setSelectedRequestIds((prev) => {
        const next = new Set(prev);
        next.delete(pendingApprovalRequest.id);
        return next;
      });

      setSuccessMessage(`Connector "${pendingApprovalRequest.connector_name}" approved with custom assets`);
      setRefreshNonce((prev) => prev + 1);
      setPendingApprovalRequest(null);
      setShowAssetApprovalDialog(false);
    } catch (err) {
      logError('AdminUsersModular.approveConnectorRequestWithAssets', err);
      setError(extractErrorMessage(err) || 'Failed to approve connector request with assets');
      throw err;
    } finally {
      setIsApproving(false);
    }
  }

  function openRejectModal(request) {
    setPendingRejectRequest(request);
    setRejectReason('');
    setShowRejectModal(true);
  }

  function closeRejectModal() {
    setShowRejectModal(false);
    setRejectReason('');
    setPendingRejectRequest(null);
  }

  async function submitRejectModal() {
    const reason = rejectReason.trim();
    if (!reason) {
      setError('Rejection reason is required.');
      return;
    }
    if (!pendingRejectRequest) return;
    await processConnectorRequestDecision(pendingRejectRequest, 'decline', reason);
    closeRejectModal();
  }

  // Initialize data - keeping exact same logic
  useEffect(() => {
    let cancelled = false;

    async function init() {
      setLoading(true);
      try {
        const apiUrl = normalizeApiOrigin();
        const meRes = await fetch(`${apiUrl}/users/me`, {
          ...withAuth(token),
        });
        if (!meRes.ok) {
          throw new Error(extractErrorMessage(await meRes.text(), 'Failed to load profile'));
        }
        const me = await meRes.json();
        if (cancelled) return;

        const normalizedRole = String(me?.role || '').trim().toUpperCase();
        const isSuperadmin = me?.superadmin === true || me?.superadmin === 'true';
        const isTenantAdmin = normalizedRole === 'ADMIN';

        if (isSuperadmin) {
          // Check if user is impersonating
          const userData = JSON.parse(localStorage.getItem('userData') || '{}');
          const isImpersonating = userData.is_impersonating || userData.impersonated_by;

          if (!isImpersonating) {
            // Real Super Admin - show all companies
            setIsSuper(true);
            setForbidden(false);
            setViewMode('companies');
            const comps = await fetchCompaniesList();
            if (cancelled) return;
            setCompanies(comps);
            if (comps.length > 0) {
              setSelectedTenant(comps[0].id);
            }
            // OAuth users will be loaded only when needed, not automatically
            // Connector catalog will be loaded lazily when needed
          } else {
            // Impersonating Super Admin - show company view
            setIsSuper(false);
            setForbidden(false);
            setViewMode('detail');
            const resolvedTenantId =
              effectiveTenantId || me.tenant_id || tenantFromToken || tenantFromStorage || '';
            setSelectedTenant(resolvedTenantId);
            if (resolvedTenantId) {
              setEffectiveTenantId(resolvedTenantId);
              localStorage.setItem('connectx_tenant_id', resolvedTenantId);
            } else {
              setError('Tenant context missing for this admin account. Please sign in again.');
            }
            // For impersonating admins, fetch their company details
            try {
              if (resolvedTenantId) {
                const companyDetails = await fetchCompanyDetails(resolvedTenantId);
                setAdminCompany(companyDetails);
              }
            } catch (err) {
              // Handle company not found error - redirect to companies list
              if (err.isCompanyNotFound) {
                logError('AdminUsersModular.fetchCompanyDetails - Company not found, redirecting', err);
                setViewMode('companies');
                setSelectedTenant('');
                setAdminCompany(null);
                // Don't show error to user, just redirect
              } else {
                logError('AdminUsersModular.fetchCompanyDetails', err);
              }
            }
          }
        } else if (isTenantAdmin || me.role === 'admin') {
          // Regular Admin - show only their company
          setIsSuper(false);
          setForbidden(false);
          setViewMode('detail');
          const resolvedTenantId =
            effectiveTenantId || me.tenant_id || tenantFromToken || tenantFromStorage || '';
          setSelectedTenant(resolvedTenantId);
          if (resolvedTenantId) {
            setEffectiveTenantId(resolvedTenantId);
            localStorage.setItem('connectx_tenant_id', resolvedTenantId);
          } else {
            setError('Tenant context missing for this admin account. Please sign in again.');
          }
          // For regular admins, fetch their company details
          try {
            if (resolvedTenantId) {
              const companyDetails = await fetchCompanyDetails(resolvedTenantId);
              setAdminCompany(companyDetails);
            }
          } catch (err) {
            // Handle company not found error - redirect to companies list
            if (err.isCompanyNotFound) {
              logError('AdminUsersModular.fetchCompanyDetails - Company not found, redirecting', err);
              setViewMode('companies');
              setSelectedTenant('');
              setAdminCompany(null);
              // Don't show error to user, just redirect
            } else {
              logError('AdminUsersModular.fetchCompanyDetails', err);
            }
          }
        } else {
          setForbidden(true);
        }
      } catch (err) {
        logError('AdminUsersModular.init', err);
        if (!cancelled) {
          setError('Unable to load admin page data.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [token, effectiveTenantId]);

  // Load tenant data - keeping exact same logic
  useEffect(() => {
    setCompanyNameDraft(selectedCompany?.name || adminCompany?.name || '');
  }, [selectedTenant, selectedCompany?.name, adminCompany?.name]);

  useEffect(() => {
    setSelectedRequestIds((prev) => {
      const next = new Set();
      const validIds = new Set(filteredConnectorRequests.map((request) => request.id));
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [filteredConnectorRequests]);

  // Handle URL parameter - auto-open company if tenantId is in URL
  useEffect(() => {
    if (tenantId && viewMode === 'companies') {
      // Navigation just happened, need to switch to detail view and fetch company info
      const loadCompanyInfo = async () => {
        try {
          setInfo('Loading company details...');
          const company = await fetchCompanyInfo(tenantId);
          
          if (company && company.id) {
            setSelectedTenant(tenantId);
            setViewMode('detail');
            setDetailTab('admin');
            setCompanyInfo(company);
            setConnectorSearch('');
            setConnectorTypeFilter('ALL');
            setConnectorSort('asc');
            setConnectorDensity('cozy');
            setCatalogSearch('');
            setCatalogTypeFilter('ALL');
            setCatalogSort('asc');
            setNotificationSearch('');
            setNotificationStatusFilter('ALL');
            setNotificationSort('newest');
            setSelectedRequestIds(new Set());
            setError('');
            setInfo('');
            setEditingUser(null);

            // Load connector catalog when opening company detail view
            if (isSuper && (!connectorCatalog || connectorCatalog.length === 0)) {
              try {
                const catalog = await fetchConnectorCatalog();
                setConnectorCatalog(catalog);
              } catch (error) {
                logError('AdminUsersModular.loadCatalog', error);
              }
            }
          } else {
            setError(`Company with tenant ID "${tenantId}" not found or data is invalid.`);
            setViewMode('companies');
          }
        } catch (error) {
          setError(`Failed to load company details: ${error.message}`);
          setViewMode('companies');
        }
      };
      
      loadCompanyInfo();
    } else if (!tenantId && viewMode === 'detail') {
      // No tenantId in URL but we're in detail mode (browser back button)
      // Reset to companies view
      setViewMode('companies');
      setSelectedTenant('');
      setError('');
      setInfo('');
      setEditingUser(null);
      setCompanyInfo(null);
    }
  }, [tenantId, viewMode]);

  // Ensure admin sees their company when companies are loaded
  useEffect(() => {
    if (!isSuper && selectedTenant) {
      // For admins, we don't need to wait for companies list since they don't see it
      // Just ensure they're in the correct detail view
      if (viewMode === 'detail') {
        setDetailTab('admin');
      }
    }
  }, [selectedTenant, isSuper, viewMode]);

  useEffect(() => {
    if (!currentTenant || forbidden) {
      setUsers([]);
      setPurchasedConnectorIds(new Set());
      setPurchasedConnectorMeta(new Map());
      setSelectedMarketConns(new Set());
      setSelectedPurchasedConns(new Set());
      setConnectorRequests([]);
      return;
    }

    // Only load tenant data (including users) when in detail view
    // For companies list view, we don't need to load users
    if (viewMode !== 'detail') {
      return;
    }

    let cancelled = false;

    async function loadTenantData() {
      setTenantLoading(true);
      setConnectorLoading(true);
      try {
        // Load users with pagination (first page)
        await fetchUsersList(currentTenant, 1, 10);
        
        const [connectorsData, requestsData, purchasedRows] = await Promise.all([
          connectorsAdminApi.getTenantConnectors(currentTenant, token),
          connectorsAdminApi.getTenantConnectorRequests(currentTenant, token).catch(() => []),
          connectorsAdminApi.getTenantPurchasedConnectors(currentTenant, token).catch(() => []),
        ]);
        
        if (cancelled) return;
        const normalizeConnectorKey = (value) =>
          String(value || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');

        const purchasedIds = new Set();
        const purchasedMeta = new Map();

        const statusByConnectorKey = new Map(
          (Array.isArray(purchasedRows) ? purchasedRows : []).map((row) => [
            normalizeConnectorKey(row.connector_id || row.name || row.connector_name),
            String(row.status || '').toUpperCase() || 'IN_PROGRESS',
          ]),
        );

        const catalogByKey = new Map();
        (Array.isArray(connectorCatalog) ? connectorCatalog : []).forEach((row) => {
          const byConnectorId = normalizeConnectorKey(row?.connector_id);
          if (byConnectorId) catalogByKey.set(byConnectorId, row);
          const byName = normalizeConnectorKey(row?.name);
          if (byName && !catalogByKey.has(byName)) catalogByKey.set(byName, row);
        });

        (Array.isArray(connectorsData) ? connectorsData : []).forEach((connector) => {
          const connectorKey = normalizeConnectorKey(connector?.name || connector?.connector_id || connector?.id);
          if (!connectorKey) return;

          const catalogMatch = catalogByKey.get(connectorKey);
          const canonicalConnectorId = String(
            catalogMatch?.connector_id || connector?.connector_id || connector?.name || '',
          ).trim();
          if (!canonicalConnectorId) return;

          purchasedIds.add(canonicalConnectorId);
          purchasedMeta.set(canonicalConnectorId, {
            tenant_connector_id: connector?.id,
            name: catalogMatch?.name || connector?.name || canonicalConnectorId,
            type: catalogMatch?.type || connector?.category || connector?.type || 'Unknown',
            status:
              statusByConnectorKey.get(normalizeConnectorKey(canonicalConnectorId)) ||
              statusByConnectorKey.get(connectorKey) ||
              'IN_PROGRESS',
          });
        });

        setPurchasedConnectorIds(purchasedIds);
        setPurchasedConnectorMeta(purchasedMeta);
        setConnectorRequests(
          Array.isArray(requestsData)
            ? requestsData.sort((a, b) => {
                const aTs = new Date(a.created_at || 0).getTime();
                const bTs = new Date(b.created_at || 0).getTime();
                return bTs - aTs;
              })
            : [],
        );
        setSelectedMarketConns(new Set());
        setSelectedPurchasedConns(new Set());
        setSelectedRequestIds(new Set());
        setLastRefreshedAt(new Date().toISOString());
      } catch (err) {
        if (!cancelled) {
          setError('Unable to load tenant data.');
        }
      } finally {
        if (!cancelled) {
          setTenantLoading(false);
          setConnectorLoading(false);
        }
      }
    }

    loadTenantData();
    return () => {
      cancelled = true;
    };
  }, [token, currentTenant, forbidden, refreshNonce, viewMode, connectorCatalog]);

  // Loading state
  if (loading) {
    return <div style={{ padding: 24, color: '#0f172a' }}>Loading admin panel...</div>;
  }

  // Forbidden state
  if (forbidden) {
    return <div style={{ padding: 24, color: '#0f172a' }}>You are not an admin for this tenant.</div>;
  }

  // Main render using modular components
  return (
    <AdminContainer 
      isSuper={isSuper} 
      error={error || errorMessage}
      info={info} 
      success={successMessage}
      onClearMessages={() => {
        setError('');
        setInfo('');
        setSuccessMessage('');
        setErrorMessage('');
      }}
    >
      {/* Show only companies list (no tabs) when showOnlyCompanies is true */}
      {showOnlyCompanies && (
        <CompaniesHome
          isSuper={isSuper}
          oauthUsers={oauthUsers}
          showCompanyForm={showCompanyForm}
          companySearch={companySearch}
          filteredCompanies={filteredCompanies}
          companies={companies}
          companiesPagination={companiesPagination}
          onBackToLanding={backToLanding}
          onToggleCompanyForm={() => setShowCompanyForm(prev => !prev)}
          onCompanySearch={setCompanySearch}
          onOpenCompany={openCompany}
          onSwitchToCompany={handleSwitchToCompany}
          setCompanies={setCompanies}
          token={token}
          connectorCatalog={connectorCatalog}
          onCompanyCreated={handleCompanyCreated}
          fetchCompaniesList={fetchCompaniesList}
        />
      )}

      {/* Regular Admin - Show TenantDetailView directly */}
      {!showOnlyCompanies && !isSuper && adminCompany && (
        <TenantDetailView
          selectedCompany={adminCompany}
          isSuper={isSuper}
          detailTab={detailTab}
          users={users}
          usersPagination={usersPagination}
          fetchUsersList={fetchUsersList}
          fetchAdminUsersList={fetchAdminUsersList}
          onShowSuccess={setSuccessMessage}
          onShowError={setErrorMessage}
          adminUser={adminUser}
          connectorLoading={connectorLoading}
          tenantLoading={tenantLoading}
          lastRefreshedAt={lastRefreshedAt}
          companyNameDraft={companyNameDraft}
          onBackToCompanies={backToCompanies}
          onBackToLanding={backToLanding}
          onRefreshTenantData={refreshTenantData}
          onCopyTenantId={copyTenantId}
          onDetailTabChange={setDetailTab}
          onCompanyNameDraftChange={setCompanyNameDraft}
          onSaveName={handleRenameCompany}
          onDeleteCompany={handleDeleteCompany}
          onRemoveAdmin={handleRemoveAdmin}
          onUsersUpdate={setUsers}
          onCompaniesUpdate={setCompanies}
          onCompanyInfoUpdate={setCompanyInfo}
          onConnectorsUpdate={(updated) => {
            // Update purchased connectors when they change
            const purchasedIds = new Set();
            const purchasedMeta = new Map();
            updated.forEach((connector) => {
              const rawId = (connector.connector_id || connector.name || connector.id || '').trim();
              if (!rawId) return;
              purchasedIds.add(rawId);
              purchasedMeta.set(rawId, {
                tenant_connector_id: connector.id,
                name: connector.name || rawId,
                type: connector.category || connector.type || 'Unknown',
                status: String(connector.status || '').toUpperCase() || 'IN_PROGRESS',
              });
            });
            setPurchasedConnectorIds(purchasedIds);
            setPurchasedConnectorMeta(purchasedMeta);
          }}
          currentTenant={currentTenant}
          // Connector management props
          purchasedCatalog={purchasedCatalog}
          marketplaceCatalog={marketplaceCatalog}
          filteredPurchasedCatalog={filteredPurchasedCatalog}
          filteredMarketplaceCatalog={filteredMarketplaceCatalog}
          selectedMarketConns={selectedMarketConns}
          selectedPurchasedConns={selectedPurchasedConns}
          connectorRequests={connectorRequests}
          filteredConnectorRequests={filteredConnectorRequests}
          connectorBusy={connectorBusy}
          requestBusyId={requestBusyId}
          connectorSubTab={connectorSubTab}
          connectorSearch={connectorSearch}
          connectorTypeFilter={connectorTypeFilter}
          connectorSort={connectorSort}
          connectorDensity={connectorDensity}
          notificationSearch={notificationSearch}
          notificationStatusFilter={setNotificationStatusFilter}
          notificationSort={notificationSort}
          connectorTypeOptions={connectorTypeOptions}
          canManageConnectors={canManageConnectors}
          token={token}
          catalogById={catalogById}
          onConnectorSubTabChange={setConnectorSubTab}
          onConnectorSearchChange={setConnectorSearch}
          onConnectorTypeFilterChange={setConnectorTypeFilter}
          onConnectorSortChange={setConnectorSort}
          onConnectorDensityChange={setConnectorDensity}
          onNotificationSearchChange={setNotificationSearch}
          onNotificationStatusFilterChange={setNotificationStatusFilter}
          onNotificationSortChange={setNotificationSort}
          onToggleMarketplaceSelection={toggleMarketplaceSelection}
          onTogglePurchasedSelection={togglePurchasedSelection}
          onSelectAllFilteredMarketplace={selectAllFilteredMarketplace}
          onSelectAllFilteredPrebuilt={selectAllFilteredPrebuilt}
          onClearMarketplaceSelection={clearMarketplaceSelection}
          onClearPrebuiltSelection={clearPrebuiltSelection}
          onPurchaseSelectedConnectors={async () => {
            if (!canManageConnectors) {
              setError('Only superadmin can manage connectors.');
              return;
            }
            if (!currentTenant || selectedMarketConns.size === 0) return;
            setError('');
            setInfo('');
            setConnectorBusy(true);

            try {
              const ids = Array.from(selectedMarketConns);
              await Promise.all(
                ids.map(async (connectorId) => {
                  const connector = catalogById.get(connectorId);
                  const canonicalConnectorId = String(connector?.connector_id || '').trim();
                  if (!canonicalConnectorId) return;
                  await connectorsAdminApi.addTenantConnector(currentTenant, token, {
                      connector_id: canonicalConnectorId,
                      name: connector?.name || canonicalConnectorId,
                      category: connector?.type || '',
                      type: 'prebuilt',
                      logo_url: connector?.logo_url || connector?.logoUrl || '',
                      external_url: connector?.url || '',
                  });
                }),
              );

              setPurchasedConnectorIds((prev) => {
                const next = new Set(prev);
                ids.forEach((id) => {
                  const connector = catalogById.get(id);
                  const canonicalConnectorId = String(connector?.connector_id || '').trim();
                  if (canonicalConnectorId) next.add(canonicalConnectorId);
                });
                return next;
              });
              setPurchasedConnectorMeta((prev) => {
                const next = new Map(prev);
                ids.forEach((id) => {
                  const connector = catalogById.get(id);
                  next.set(id, {
                    name: connector?.name || id,
                    type: connector?.type || 'Unknown',
                    status: 'IN_PROGRESS',
                  });
                });
                return next;
              });
              setSelectedMarketConns(new Set());
              setInfo(`Purchased ${ids.length} connector${ids.length > 1 ? 's' : ''}.`);
            } catch (err) {
              setError('Unable to purchase selected connectors.');
            } finally {
              setConnectorBusy(false);
            }
          }}
          onMoveSelectedToMarketplace={async () => {
            if (!canManageConnectors) {
              setError('Only superadmin can manage connectors.');
              return;
            }
            if (!currentTenant || selectedPurchasedConns.size === 0) return;
            setError('');
            setInfo('');
            setConnectorBusy(true);

            try {
              const ids = Array.from(selectedPurchasedConns);
              await Promise.all(
                ids.map(async (connectorId) => {
                  try {
                    await connectorsAdminApi.deleteTenantConnector(currentTenant, connectorId, token);
                  } catch (err) {
                    if (!String(err?.message || '').toLowerCase().includes('not found')) {
                      throw err;
                    }
                  }
                }),
              );

              setPurchasedConnectorIds((prev) => {
                const next = new Set(prev);
                ids.forEach((id) => next.delete(id));
                return next;
              });
              setPurchasedConnectorMeta((prev) => {
                const next = new Map(prev);
                ids.forEach((id) => next.delete(id));
                return next;
              });
              setSelectedPurchasedConns(new Set());
              setInfo(`Moved ${ids.length} connector${ids.length > 1 ? 's' : ''} to Marketplace.`);
            } catch (err) {
              setError('Unable to update purchased connectors.');
            } finally {
              setConnectorBusy(false);
            }
          }}
          onConnectorRequestDecision={async (request, action) => {
            const mappedAction =
              action === 'grant'
                ? 'approve'
                : action === 'deny' || action === 'reject'
                  ? 'decline'
                  : action;
            if (mappedAction === 'decline') {
              openRejectModal(request);
              return;
            }
            await processConnectorRequestDecision(request, mappedAction);
          }}
          onToggleRequestSelection={toggleRequestSelection}
          onSelectAllPendingRequests={selectAllPendingRequests}
          onClearSelectedRequests={clearSelectedRequests}
          onBulkConnectorRequestDecision={async (action) => {
            const pendingSelection = filteredConnectorRequests.filter(
              (request) => request.status === 'PENDING' && selectedRequestIds.has(request.id),
            );
            if (pendingSelection.length === 0) {
              setError('Select at least one pending request.');
              return;
            }

            setError('');
            setInfo('');
            for (const request of pendingSelection) {
              // eslint-disable-next-line no-await-in-loop
              await onConnectorRequestDecision(request, action);
            }
            setSelectedRequestIds(new Set());
          }}
          selectedRequestIds={selectedRequestIds}
          onRefreshData={refreshTenantData}
          onMarketplaceUpdate={refreshTenantData}
        />
      )}

      {!showOnlyCompanies && !isSuper && !adminCompany && (
        <div style={{ padding: 24, color: '#0f172a' }}>
          {error || 'Loading your company details...'}
        </div>
      )}

      {/* Superadmin - Show Companies Home */}
      {!showOnlyCompanies && isSuper && viewMode === 'companies' && (
        <CompaniesHome
          isSuper={isSuper}
          oauthUsers={oauthUsers}
          showCompanyForm={showCompanyForm}
          companySearch={companySearch}
          filteredCompanies={filteredCompanies}
          companies={companies}
          companiesPagination={companiesPagination}
          onBackToLanding={backToLanding}
          onToggleCompanyForm={() => setShowCompanyForm(prev => !prev)}
          onCompanySearch={setCompanySearch}
          onOpenCompany={openCompany}
          onSwitchToCompany={handleSwitchToCompany}
          setCompanies={setCompanies}
          token={token}
          connectorCatalog={connectorCatalog}
          onCompanyCreated={handleCompanyCreated}
          fetchCompaniesList={fetchCompaniesList}
        />
      )}

      {/* Superadmin or Regular Admin - Show TenantDetailView when in detail mode */}
      {!showOnlyCompanies && viewMode === 'detail' && (companyInfo || selectedCompany || adminCompany) && (
        <TenantDetailView
          selectedCompany={companyInfo || selectedCompany || adminCompany}
          isSuper={isSuper}
          detailTab={detailTab}
          users={users}
          usersPagination={usersPagination}
          fetchUsersList={fetchUsersList}
          fetchAdminUsersList={fetchAdminUsersList}
          onShowSuccess={setSuccessMessage}
          onShowError={setErrorMessage}
          adminUser={adminUser}
          connectorLoading={connectorLoading}
          tenantLoading={tenantLoading}
          lastRefreshedAt={lastRefreshedAt}
          companyNameDraft={companyNameDraft}
          onBackToCompanies={backToCompanies}
          onBackToLanding={backToLanding}
          onRefreshTenantData={refreshTenantData}
          onCopyTenantId={copyTenantId}
          onDetailTabChange={setDetailTab}
          onCompanyNameDraftChange={setCompanyNameDraft}
          onSaveName={handleRenameCompany}
          onDeleteCompany={handleDeleteCompany}
          onRemoveAdmin={handleRemoveAdmin}
          onUsersUpdate={setUsers}
          onCompaniesUpdate={setCompanies}
          onCompanyInfoUpdate={setCompanyInfo}
          onConnectorsUpdate={(updated) => {
            // Update purchased connectors when they change
            const purchasedIds = new Set();
            const purchasedMeta = new Map();
            updated.forEach((connector) => {
              const rawId = (connector.connector_id || connector.name || '').trim();
              if (!rawId) return;
              purchasedIds.add(rawId);
              purchasedMeta.set(rawId, {
                name: connector.name || rawId,
                type: connector.category || connector.type || 'Unknown',
                status: String(connector.status || '').toUpperCase() || 'IN_PROGRESS',
              });
            });
            setPurchasedConnectorIds(purchasedIds);
            setPurchasedConnectorMeta(purchasedMeta);
          }}
          currentTenant={currentTenant}
          // Connector management props
          purchasedCatalog={purchasedCatalog}
          marketplaceCatalog={marketplaceCatalog}
          filteredPurchasedCatalog={filteredPurchasedCatalog}
          filteredMarketplaceCatalog={filteredMarketplaceCatalog}
          selectedMarketConns={selectedMarketConns}
          selectedPurchasedConns={selectedPurchasedConns}
          connectorRequests={connectorRequests}
          filteredConnectorRequests={filteredConnectorRequests}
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
          token={token}
          catalogById={catalogById}
          onConnectorSubTabChange={setConnectorSubTab}
          onConnectorSearchChange={setConnectorSearch}
          onConnectorTypeFilterChange={setConnectorTypeFilter}
          onConnectorSortChange={setConnectorSort}
          onConnectorDensityChange={setConnectorDensity}
          onNotificationSearchChange={setNotificationSearch}
          onNotificationStatusFilterChange={setNotificationStatusFilter}
          onNotificationSortChange={setNotificationSort}
          onToggleMarketplaceSelection={toggleMarketplaceSelection}
          onTogglePurchasedSelection={togglePurchasedSelection}
          onSelectAllFilteredMarketplace={selectAllFilteredMarketplace}
          onSelectAllFilteredPrebuilt={selectAllFilteredPrebuilt}
          onClearMarketplaceSelection={clearMarketplaceSelection}
          onClearPrebuiltSelection={clearPrebuiltSelection}
          onPurchaseSelectedConnectors={async () => {
            if (!canManageConnectors) {
              setError('Only superadmin can manage connectors.');
              return;
            }
            if (!currentTenant || selectedMarketConns.size === 0) return;
            setError('');
            setInfo('');
            setConnectorBusy(true);

            try {
              const ids = Array.from(selectedMarketConns);
              await Promise.all(
                ids.map(async (connectorId) => {
                  const connector = catalogById.get(connectorId);
                  await connectorsAdminApi.addTenantConnector(currentTenant, token, {
                      connector_id: connectorId,
                      name: connector?.name || connectorId,
                      category: connector?.type || '',
                      type: 'prebuilt',
                      logo_url: connector?.logo_url || connector?.logoUrl || '',
                      external_url: connector?.url || '',
                  });
                }),
              );

              setPurchasedConnectorIds((prev) => {
                const next = new Set(prev);
                ids.forEach((id) => next.add(id));
                return next;
              });
              setPurchasedConnectorMeta((prev) => {
                const next = new Map(prev);
                ids.forEach((id) => {
                  const connector = catalogById.get(id);
                  next.set(id, {
                    name: connector?.name || id,
                    type: connector?.type || 'Unknown',
                    status: 'IN_PROGRESS',
                  });
                });
                return next;
              });
              setSelectedMarketConns(new Set());
              setInfo(`Purchased ${ids.length} connector${ids.length > 1 ? 's' : ''}.`);
            } catch (err) {
              setError('Unable to purchase selected connectors.');
            } finally {
              setConnectorBusy(false);
            }
          }}
          onMoveSelectedToMarketplace={async () => {
            if (!canManageConnectors) {
              setError('Only superadmin can manage connectors.');
              return;
            }
            if (!currentTenant || selectedPurchasedConns.size === 0) return;
            setError('');
            setInfo('');
            setConnectorBusy(true);

            try {
              const ids = Array.from(selectedPurchasedConns);
              await Promise.all(
                ids.map(async (connectorId) => {
                  try {
                    await connectorsAdminApi.deleteTenantConnector(currentTenant, connectorId, token);
                  } catch (err) {
                    if (!String(err?.message || '').toLowerCase().includes('not found')) {
                      throw err;
                    }
                  }
                }),
              );

              setPurchasedConnectorIds((prev) => {
                const next = new Set(prev);
                ids.forEach((id) => next.delete(id));
                return next;
              });
              setPurchasedConnectorMeta((prev) => {
                const next = new Map(prev);
                ids.forEach((id) => next.delete(id));
                return next;
              });
              setSelectedPurchasedConns(new Set());
              setInfo(`Moved ${ids.length} connector${ids.length > 1 ? 's' : ''} to Marketplace.`);
            } catch (err) {
              setError('Unable to update purchased connectors.');
            } finally {
              setConnectorBusy(false);
            }
          }}
          onConnectorRequestDecision={async (request, action) => {
            const mappedAction =
              action === 'grant'
                ? 'approve'
                : action === 'deny' || action === 'reject'
                  ? 'decline'
                  : action;
            if (mappedAction === 'decline') {
              openRejectModal(request);
              return;
            }
            await processConnectorRequestDecision(request, mappedAction);
          }}
          onToggleRequestSelection={toggleRequestSelection}
          onSelectAllPendingRequests={selectAllPendingRequests}
          onClearSelectedRequests={clearSelectedRequests}
          onBulkConnectorRequestDecision={async (action) => {
            const pendingSelection = filteredConnectorRequests.filter(
              (request) => request.status === 'PENDING' && selectedRequestIds.has(request.id),
            );
            if (pendingSelection.length === 0) {
              setError('Select at least one pending request.');
              return;
            }

            setError('');
            setInfo('');
            for (const request of pendingSelection) {
              // eslint-disable-next-line no-await-in-loop
              await onConnectorRequestDecision(request, action);
            }
            setSelectedRequestIds(new Set());
          }}
          selectedRequestIds={selectedRequestIds}
        />
      )}
      {showRejectModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
          onClick={closeRejectModal}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 520,
              background: '#fff',
              borderRadius: 12,
              padding: 20,
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <h3 style={{ margin: 0, marginBottom: 8 }}>Reject connector request</h3>
            <p style={{ margin: 0, marginBottom: 12, color: '#64748b' }}>
              Add a reason visible to the tenant user.
            </p>
            <textarea
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              rows={4}
              placeholder="Enter rejection reason..."
              style={{
                width: '100%',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: 10,
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
              <button type="button" className="secondary-btn" onClick={closeRejectModal}>
                Cancel
              </button>
              <button
                type="button"
                className="danger-btn"
                onClick={submitRejectModal}
                disabled={!rejectReason.trim()}
              >
                Reject Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connector Asset Approval Dialog */}
      <ConnectorAssetApprovalDialog
        open={showAssetApprovalDialog}
        connectorRequest={pendingApprovalRequest}
        onClose={() => {
          setShowAssetApprovalDialog(false);
          setPendingApprovalRequest(null);
        }}
        onApprove={approveConnectorRequestWithAssets}
        isLoading={isApproving}
      />
    </AdminContainer>
  );
}
