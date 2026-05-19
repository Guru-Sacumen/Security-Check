import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { decodeTokenPayload, extractErrorMessage, normalizeText, connectorMatchesFilters, sortConnectorsByName } from '../utils/adminUtils';
import { connectorsSuperadminApi } from '../../Integrationlibrary/services/connectors/superadmin.api';
import { normalizeApiOrigin, withAuth, authenticatedFetch, handle401Error } from '../../../common/utils/apiUtils.js';

const TENANT_ID = import.meta.env.VITE_TENANT_ID || '';

export function useAdminData() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companyInfo, setCompanyInfo] = useState(null);
  const [companiesPagination, setCompaniesPagination] = useState({
    total: 0,
    page: 1,
    perPage: 10,
    totalPages: 0
  });
  const [usersPagination, setUsersPagination] = useState({
    total: 0,
    page: 1,
    perPage: 10,
    totalPages: 0
  });
  const [adminCompany, setAdminCompany] = useState(null);
  const [selectedTenant, setSelectedTenant] = useState('');
  const [viewMode, setViewMode] = useState('companies');
  const [detailTab, setDetailTab] = useState('admin');
  const [companyNameDraft, setCompanyNameDraft] = useState('');

  const [isSuper, setIsSuper] = useState(false);
  const [oauthUsers, setOauthUsers] = useState([]);
  const [showCompanyForm, setShowCompanyForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [companySearch, setCompanySearch] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogTypeFilter, setCatalogTypeFilter] = useState('ALL');
  const [catalogSort, setCatalogSort] = useState('asc');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [lastRefreshedAt, setLastRefreshedAt] = useState('');

  const [form, setForm] = useState({
    email: '',
    fullName: '',
    password: '',
  });
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', password: '' });

  const [purchasedConnectorIds, setPurchasedConnectorIds] = useState(new Set());
  const [purchasedConnectorMeta, setPurchasedConnectorMeta] = useState(new Map());
  const [selectedMarketConns, setSelectedMarketConns] = useState(new Set());
  const [selectedPurchasedConns, setSelectedPurchasedConns] = useState(new Set());
  const [connectorRequests, setConnectorRequests] = useState([]);
  const [connectorLoading, setConnectorLoading] = useState(false);
  const [connectorBusy, setConnectorBusy] = useState(false);
  const [requestBusyId, setRequestBusyId] = useState('');
  const [connectorCatalog, setConnectorCatalog] = useState([]);
  const [connectorSubTab, setConnectorSubTab] = useState('installed');
  const [connectorSearch, setConnectorSearch] = useState('');
  const [connectorTypeFilter, setConnectorTypeFilter] = useState('ALL');
  const [connectorSort, setConnectorSort] = useState('asc');
  const [connectorDensity, setConnectorDensity] = useState('cozy');
  const [notificationSearch, setNotificationSearch] = useState('');
  const [notificationStatusFilter, setNotificationStatusFilter] = useState('ALL');
  const [notificationSort, setNotificationSort] = useState('newest');
  const [selectedRequestIds, setSelectedRequestIds] = useState(new Set());

  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken') || '';
  const tenantFromStorage = localStorage.getItem('connectx_tenant_id') || '';
  const decodedToken = decodeTokenPayload(token);
  const tenantFromToken = decodedToken?.tenant_id || decodedToken?.tid || '';
  const [effectiveTenantId, setEffectiveTenantId] = useState(
    tenantFromToken || tenantFromStorage || TENANT_ID,
  );
  const selectedCompany = (Array.isArray(companies) && companies.length > 0 ? companies.find((c) => c.id === selectedTenant) : null) || null;
  const currentTenant = isSuper
    ? viewMode === 'detail'
      ? selectedTenant
      : ''
    : effectiveTenantId;

  useEffect(() => {
    const nextTenantId = tenantFromToken || tenantFromStorage || TENANT_ID;
    if (nextTenantId && nextTenantId !== effectiveTenantId) {
      setEffectiveTenantId(nextTenantId);
    }
  }, [tenantFromToken, tenantFromStorage, effectiveTenantId]);

  const catalogById = useMemo(
    () => new Map(connectorCatalog.map((connector) => [connector.id, connector])),
    [connectorCatalog || []],
  );
  const catalogByConnectorId = useMemo(
    () =>
      new Map(
        (connectorCatalog || [])
          .filter((connector) => connector && connector.connector_id)
          .map((connector) => [String(connector.connector_id).trim(), connector]),
      ),
    [connectorCatalog || []],
  );
  const purchasedCatalog = useMemo(
    () =>
      Array.from(purchasedConnectorIds).map((connectorId) => {
        const fromCatalog = catalogByConnectorId.get(connectorId);
        const fallback = purchasedConnectorMeta.get(connectorId);
        if (fromCatalog) {
          return {
            ...fromCatalog,
            // Keep `id` as the tenant connector UUID for admin actions (delete, assets, etc.)
            id: fallback?.tenant_connector_id || fromCatalog.id,
            tenant_connector_id: fallback?.tenant_connector_id,
            status: fallback?.status || fromCatalog?.status || 'IN_PROGRESS',
          };
        }
        return {
          id: fallback?.tenant_connector_id || connectorId,
          tenant_connector_id: fallback?.tenant_connector_id,
          connector_id: connectorId,
          name: fallback?.name || fallback?.connector_name || connectorId,
          type: fallback?.type || fallback?.connector_type || 'Unknown',
          status: fallback?.status || 'IN_PROGRESS',
        };
      }),
    [catalogByConnectorId, purchasedConnectorIds, purchasedConnectorMeta],
  );
  const marketplaceCatalog = useMemo(
    () => (connectorCatalog || []).filter((connector) => !purchasedConnectorIds.has(String(connector.connector_id || '').trim())),
    [connectorCatalog, purchasedConnectorIds],
  );
  const filteredCompanies = useMemo(() => {
    const query = normalizeText(companySearch);
    if (!query) return Array.isArray(companies) ? companies : [];
    return Array.isArray(companies) ? companies.filter((company) => {
      const haystack = `${company.name || ''} ${company.id || ''}`;
      return normalizeText(haystack).includes(query);
    }) : [];
  }, [companies, companySearch]);
  const catalogTypeOptions = useMemo(() => {
    const options = new Set((connectorCatalog || []).map((connector) => connector.type || 'Unknown'));
    return ['ALL', ...Array.from(options).sort((a, b) => String(a || '').localeCompare(String(b || '')))];
  }, [connectorCatalog]);
  const filteredCatalog = useMemo(
    () =>
      sortConnectorsByName(
        (connectorCatalog || []).filter((connector) =>
          connectorMatchesFilters(connector, catalogSearch, catalogTypeFilter),
        ),
        catalogSort,
      ),
    [connectorCatalog, catalogSearch, catalogTypeFilter, catalogSort],
  );
  const connectorTypeOptions = useMemo(() => {
    const options = new Set((connectorCatalog || []).map((connector) => connector.type || 'Unknown'));
    return ['ALL', ...Array.from(options).sort((a, b) => String(a || '').localeCompare(String(b || '')))];
  }, [connectorCatalog]);
  const filteredPurchasedCatalog = useMemo(
    () =>
      sortConnectorsByName(
        (purchasedCatalog || []).filter((connector) =>
          connectorMatchesFilters(connector, connectorSearch, connectorTypeFilter),
        ),
        connectorSort,
      ),
    [purchasedCatalog, connectorSearch, connectorTypeFilter, connectorSort],
  );
  const filteredMarketplaceCatalog = useMemo(
    () =>
      sortConnectorsByName(
        (marketplaceCatalog || []).filter((connector) =>
          connectorMatchesFilters(connector, connectorSearch, connectorTypeFilter),
        ),
        connectorSort,
      ),
    [marketplaceCatalog, connectorSearch, connectorTypeFilter, connectorSort],
  );
  const pendingConnectorRequests = useMemo(
    () => (connectorRequests || []).filter((request) => request.status === 'PENDING'),
    [connectorRequests],
  );
  const filteredConnectorRequests = useMemo(() => {
    const query = normalizeText(notificationSearch);
    const filtered = (connectorRequests || []).filter((request) => {
      const statusMatches =
        notificationStatusFilter === 'ALL' || request.status === notificationStatusFilter;
      if (!statusMatches) return false;
      if (!query) return true;
      const requestText = [
        request.connector_name,
        request.connector_id,
        request.connector_type,
        request.requested_by_name,
        request.requested_by_email,
        request.status,
      ]
        .filter(Boolean)
        .join(' ');
      return normalizeText(requestText).includes(query);
    });

    if (notificationSort === 'oldest') {
      return filtered.sort(
        (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime(),
      );
    }
    if (notificationSort === 'sla') {
      return filtered.sort((a, b) => {
        const aPriority =
          a.sla_state === 'BREACHED' ? 0 : a.sla_state === 'AT_RISK' ? 1 : a.sla_state === 'ON_TRACK' ? 2 : 3;
        const bPriority =
          b.sla_state === 'BREACHED' ? 0 : b.sla_state === 'AT_RISK' ? 1 : b.sla_state === 'ON_TRACK' ? 2 : 3;
        if (aPriority !== bPriority) return aPriority - bPriority;
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });
    }
    return filtered.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
    );
  }, [connectorRequests, notificationSearch, notificationStatusFilter, notificationSort]);
  const adminUser = (Array.isArray(users) ? users.find((u) => u.role === 'ADMIN') : null) || null;
  const canManageConnectors = isSuper;

  const fetchCompaniesList = useCallback(async (page = 1, size = 10) => {
    let apiUrl = normalizeApiOrigin() + '/superadmin/companies';
    apiUrl = apiUrl + `?page=${page}&size=${size}`;
    const res = await authenticatedFetch(apiUrl, withAuth(token));
    if (!res || !res.ok) {
      throw new Error(extractErrorMessage(res ? await res.text() : 'Request failed', 'Failed to load companies'));
    }
    const data = await res.json();
    
    // Update companies state with new data
    setCompanies(Array.isArray(data.companies) ? data.companies : []);
    
    // Update pagination state
    setCompaniesPagination({
      total: data.total || 0,
      page: data.page || page,
      perPage: data.per_page || size,
      totalPages: Math.ceil((data.total || 0) / (data.per_page || size))
    });
    
    return Array.isArray(data.companies) ? data.companies : [];
  }, [token, setCompanies, setCompaniesPagination]);

  const fetchUsersList = useCallback(async (tenantId, page = 1, size = 10) => {
    let apiUrl = normalizeApiOrigin();
    apiUrl = `${apiUrl}/admin/${tenantId}/users?page=${page}&size=${size}`;

    const res = await authenticatedFetch(apiUrl, withAuth(token));
    if (!res || !res.ok) {
      throw new Error(extractErrorMessage(res ? await res.text() : 'Request failed', 'Failed to load users'));
    }
    const data = await res.json();
    
    // Update users state with paginated data
    setUsers(data.users || []);
    
    // Update pagination state
    setUsersPagination({
      total: data.total || 0,
      page: data.page || page,
      perPage: data.per_page || size,
      totalPages: data.total_pages || Math.ceil((data.total || 0) / (data.per_page || size))
    });
    
    return data.users || [];
  }, [token, setUsers, setUsersPagination]);

  const fetchAdminUsersList = useCallback(async (tenantId) => {
    let apiUrl = normalizeApiOrigin();
    apiUrl = `${apiUrl}/admin/${tenantId}/admin-users`;

    const res = await authenticatedFetch(apiUrl, withAuth(token));
    if (!res || !res.ok) {
      throw new Error(extractErrorMessage(res ? await res.text() : 'Request failed', 'Failed to load admin users'));
    }
    const data = await res.json();
    
    return data;
  }, [token]);

  async function fetchConnectorCatalog() {
    const response = await connectorsSuperadminApi.getCatalog(token, { per_page: 1000 });
    const rows = response.items || response || [];
    return rows.map((row) => ({
      id: row.connector_id,
      name: row.name,
      type: row.type || 'Unknown',
      logo_url: row.logo_url || '',
      version_name: row.version_name || '',
      description: row.description || '',
      usecase: row.usecase || '',
      category: row.category || '',
      tags: row.tags || [],
      documentation_url: row.documentation_url || '',
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  async function fetchCompanyDetails(tenantId) {
    const apiUrl = normalizeApiOrigin();
    const res = await authenticatedFetch(`${apiUrl}/admin/${tenantId}/company`, withAuth(token));
    if (!res || !res.ok) {
      const errorText = res ? await res.text() : 'Request failed';
      const error = new Error(extractErrorMessage(errorText, 'Failed to load company details'));
      
      // Check if this is a company_not_found error
      try {
        const errorData = JSON.parse(errorText);
        if (errorData.detail && errorData.detail.error === 'company_not_found') {
          error.isCompanyNotFound = true;
          error.tenantId = tenantId;
        }
      } catch {
        // Not JSON, continue with regular error
      }
      
      throw error;
    }
    return await res.json();
  }

  async function fetchCompanyInfo(tenantId) {
    const apiUrl = normalizeApiOrigin();
    const url = `${apiUrl}/superadmin/companies/${tenantId}`;
    
    const res = await authenticatedFetch(url, withAuth(token));
    
    if (!res || !res.ok) {
      const errorText = res ? await res.text() : 'Request failed';
      const error = new Error(extractErrorMessage(errorText, 'Failed to load company info'));
      
      // Check if this is a company_not_found error
      try {
        const errorData = JSON.parse(errorText);
        if (errorData.detail && errorData.detail.error === 'company_not_found') {
          error.isCompanyNotFound = true;
          error.tenantId = tenantId;
        }
      } catch {
        // Not JSON, continue with regular error
      }
      
      throw error;
    }
    
    const data = await res.json();
    return data;
  }

  return {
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
    connectorCatalog, setConnectorCatalog,
    connectorSubTab, setConnectorSubTab,
    connectorSearch, setConnectorSearch,
    connectorTypeFilter, setConnectorTypeFilter,
    connectorSort, setConnectorSort,
    connectorDensity, setConnectorDensity,
    notificationSearch, setNotificationSearch,
    notificationStatusFilter, setNotificationStatusFilter,
    notificationSort, setNotificationSort,
    selectedRequestIds, setSelectedRequestIds,
    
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
    
    fetchCompaniesList,
    fetchUsersList,
    fetchAdminUsersList,
    fetchConnectorCatalog,
    fetchCompanyDetails,
    fetchCompanyInfo,
  };
}
