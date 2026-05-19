import React, { useState, useEffect, useCallback } from 'react';
import {
  Wifi,
  Layers,
  ShieldCheck,
  Key,
  CheckCircle2,
  X,
  Server,
  Download,
  GitMerge
} from 'lucide-react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { agenticMonitorApi } from './services/connectors.api';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import Toast from '../LabValidation/components/Toast';
import './ai-monitoring.css';

const getAuthHeader = () => {
  const token = localStorage.getItem('connectx_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const SYSTEMS_PER_PAGE = 8;

// Utility function for combining class names
const cn = (...inputs) => {
  return twMerge(clsx(inputs));
};

const getEndpointId = (endpoint) => endpoint?.id || endpoint?.endpoint_id || endpoint?.care_endpoint_id;

// Map health status from API to UI status
const mapHealthStatus = (healthStatus) => {
  const normalizedStatus = (healthStatus || '').toString().trim().toLowerCase();
  const statusMap = {
    'healthy': 'healthy',
    'ok': 'healthy',
    'critical': 'critical',
    'alert': 'alert',
    'unhealthy': 'alert',
    'degraded': 'alert',
    'warning': 'alert',
    'broken': 'critical',
    'auto-repairing': 'alert'
  };
  return statusMap[normalizedStatus] || 'healthy';
};

const getConnectorSystemId = (connector) => {
  const source = `${connector?.product || ''} ${connector?.name || connector?.connector_name || ''}`.toLowerCase();
  if (source.includes('palo')) return 'palo-alto-xdr';
  if (source.includes('crowdstrike')) return 'crowdstrike';
  if (source.includes('splunk')) return 'splunk';
  if (source.includes('microsoft') || source.includes('sentinel')) return 'microsoft';
  return `connector-${connector?.id ?? connector?.connector_id ?? 'unknown'}`;
};

const getRelativeLastCheck = (timestamp) => {
  if (!timestamp) return '—';
  const value = new Date(timestamp).getTime();
  if (Number.isNaN(value)) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - value) / 60000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
};

const getApiErrorMessage = (error) => {
  if (!error) return 'Unknown API error';

  if (error.response && Object.prototype.hasOwnProperty.call(error.response, 'data')) {
    const status = error.response.status;
    const responseData = error.response.data;
    let serializedResponse;

    if (typeof responseData === 'string') {
      serializedResponse = responseData;
    } else {
      try {
        serializedResponse = JSON.stringify(responseData, null, 2);
      } catch {
        serializedResponse = String(responseData);
      }
    }

    return status ? `HTTP ${status}: ${serializedResponse}` : serializedResponse;
  }

  if (typeof error.message === 'string' && error.message.trim()) return error.message;
  if (error.detail !== undefined) {
    try {
      return typeof error.detail === 'string' ? error.detail : JSON.stringify(error.detail);
    } catch {
      return String(error.detail);
    }
  }
  return String(error);
};

const normalizeConnectorPayload = (payload) => {
  if (Array.isArray(payload)) {
    return {
      items: payload.filter((item) => item && typeof item === 'object'),
      total: payload.length,
      page: 1,
      totalPages: 1,
    };
  }

  if (payload && typeof payload === 'object') {
    const items = Array.isArray(payload.items)
      ? payload.items
      : Array.isArray(payload.data)
        ? payload.data
        : Array.isArray(payload?.data?.items)
          ? payload.data.items
          : Array.isArray(payload.connectors)
            ? payload.connectors
            : Array.isArray(payload.results)
              ? payload.results
              : [];

    return {
      items: items.filter((item) => item && typeof item === 'object'),
      total: Number(payload.total ?? payload.count ?? items.length) || items.length,
      page: Number(payload.page ?? payload.current_page ?? 1) || 1,
      totalPages: Number(payload.total_pages ?? payload.totalPages ?? 1) || 1,
    };
  }

  return {
    items: [],
    total: 0,
    page: 1,
    totalPages: 1,
  };
};

const normalizeConnectorEndpointPayload = (payload, connectorId) => {
  const normalizedConnectorId = connectorId ? String(connectorId) : '';
  const filterEndpoints = (items) => items.filter((item) => {
    if (!item || typeof item !== 'object' || !item.base_url) return false;
    if (!normalizedConnectorId) return true;
    const itemConnectorId = item.connector_id || item.connectorId || item.product_id;
    return !itemConnectorId || String(itemConnectorId) === normalizedConnectorId;
  });
  if (Array.isArray(payload)) {
    return filterEndpoints(payload);
  }

  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.endpoints)) {
      return filterEndpoints(payload.endpoints);
    }
    if (Array.isArray(payload.items)) {
      return filterEndpoints(payload.items);
    }
    if (Array.isArray(payload.data)) {
      return filterEndpoints(payload.data);
    }
  }

  return [];
};

const formatAbsoluteDate = (value) => {
  if (!value) return 'N/A';
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'N/A';
  return timestamp.toLocaleDateString();
};

const getStatusBadgeLabel = (status) => {
  if (status === 'critical') return 'CRITICAL';
  if (status === 'alert') return 'ALERT';
  if (status === 'unknown') return 'UNKNOWN';
  return 'HEALTHY';
};

const getStatusBadgeClass = (status) => {
  if (status === 'critical') return 'aim-connector-status-badge-critical';
  if (status === 'alert') return 'aim-connector-status-badge-alert';
  if (status === 'unknown') return 'aim-connector-status-badge-unknown';
  return 'aim-connector-status-badge-healthy';
};

const isNoReportPayload = (payload) => {
  if (!payload) return true;
  const detail = typeof payload === 'object'
    ? `${payload.detail || ''} ${payload.message || ''}`
    : String(payload);
  const normalized = detail.toLowerCase();
  return normalized.includes('no report') || normalized.includes('no scan report');
};

const transformConnectorToSystem = (connector) => {
  const rawStatus = connector?.status || connector?.overall_status;
  const mappedStatus = rawStatus ? mapHealthStatus(rawStatus) : 'unknown';
  const connectorId = connector?.connector_id || connector?.id || null;
  const brandSystemId = getConnectorSystemId(connector);
  const endpointCount = Number(connector?.endpoint_count);
  return {
    id: connectorId || brandSystemId,
    uiId: connector?.id ?? connectorId ?? brandSystemId,
    connectorId,
    brandSystemId,
    name: connector?.name || connector?.connector_name || 'Unnamed connector',
    type: connector?.product || connector?.connector_type || 'N/A',
    lastCheck: getRelativeLastCheck(connector?.last_snapshot || connector?.updated_at || connector?.created_at),
    status: mappedStatus,
    endpointCount: Number.isFinite(endpointCount) ? endpointCount : 0,
    isActive: typeof connector?.is_active === 'boolean' ? connector.is_active : true,
    description: connector?.description || '',
    githubUrl: connector?.github_repo_url || '',
    createdAt: connector?.created_at || null,
    connectorType: connector?.connector_type || 'N/A',
    tenantId: connector?.tenant_id || null,
  };
};

// Brand Icon Components
const PaloAltoIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="#0ea5e9">
    <circle cx="12" cy="12" r="10" fill="#e0f2fe"/>
    <path d="M12 4L8 10h3v6l5-8h-3l3-4z" fill="#0ea5e9"/>
  </svg>
);

const CrowdStrikeIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="12" cy="12" r="10" fill="#fef2f2"/>
    <path d="M12 5l-1.5 3h-3l2.25 2-1 3.5 3.25-2 3.25 2-1-3.5 2.25-2h-3z" fill="#ef4444"/>
  </svg>
);

const SplunkIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="12" cy="12" r="10" fill="#fff7ed"/>
    <circle cx="12" cy="12" r="5" fill="#f97316"/>
  </svg>
);

const MicrosoftIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <rect x="4" y="4" width="7" height="7" fill="#f25022"/>
    <rect x="13" y="4" width="7" height="7" fill="#7fba00"/>
    <rect x="4" y="13" width="7" height="7" fill="#00a4ef"/>
    <rect x="13" y="13" width="7" height="7" fill="#ffb900"/>
  </svg>
);

const BrandIcon = ({ systemId }) => {
  switch (systemId) {
    case 'palo-alto-xdr': return <PaloAltoIcon />;
    case 'crowdstrike': return <CrowdStrikeIcon />;
    case 'splunk': return <SplunkIcon />;
    case 'microsoft': return <MicrosoftIcon />;
    default: return <ShieldCheck size={20} />;
  }
};

// Summary Card Component
const SummaryCard = ({ label, description, icon: Icon }) => (
  <div className="aim-summary-card">
    <div className="aim-summary-card-info">
      <div className="aim-summary-card-head">
        <div className="aim-summary-card-icon">
          <Icon size={16} />
        </div>
        <h3>{label}</h3>
      </div>
      <p>{description}</p>
    </div>
  </div>
);

// System Card Component
const SystemCard = ({ system, onClick }) => {
  return (
    <motion.button 
      layout
      className="aim-system-card"
      transition={{ duration: 0.3 }}
      onClick={() => onClick?.(system)}
      type="button"
    >
      <div className="aim-connector-card-accent" />
      <div className="aim-system-card-brand">
        <div className="aim-brand-icon-wrapper aim-brand-icon-wrapper-large">
          <BrandIcon systemId={system.brandSystemId || system.id} />
        </div>
        <div className="aim-system-card-details">
          <div className="aim-connector-card-title-row">
            <h4>{system.name}</h4>
            <span className={cn('aim-connector-status-badge', getStatusBadgeClass(system.status))}>
              {getStatusBadgeLabel(system.status)}
            </span>
          </div>
          <p>{system.type}</p>
          <span className="aim-connector-last-check">Last check: {system.lastCheck}</span>
        </div>
      </div>

      <div className="aim-connector-card-footer">
        <span className="aim-connector-endpoint-pill">
          {system.endpointCount} {system.endpointCount === 1 ? 'endpoint' : 'endpoints'}
        </span>
        <span className="aim-connector-health-icon" aria-label={system.status === 'healthy' ? 'Healthy connector' : 'Connector requires attention'}>
          <CheckCircle2 size={18} />
        </span>
      </div>
    </motion.button>
  );
};

const ConnectorEndpointRow = ({ endpoint, onDownload, onOpenPrLinks }) => {
  const endpointStatus = mapHealthStatus(endpoint?.health_status || endpoint?.status);
  const endpointName = endpoint?.endpoint_name || endpoint?.endpoint || endpoint?.name || 'Unnamed endpoint';
  const endpointUrl = endpoint?.base_url || endpoint?.endpoint_url || endpoint?.url || '';
  const endpointMethod = String(endpoint?.http_method || endpoint?.method || 'API').toUpperCase();
  const endpointId = getEndpointId(endpoint);
  const endpointMeta = [
    endpoint?.last_sync ? `Last sync: ${getRelativeLastCheck(endpoint.last_sync)}` : null,
    Number.isFinite(Number(endpoint?.latency_ms)) ? `${Number(endpoint.latency_ms)} ms` : null,
    Number.isFinite(Number(endpoint?.health_percentage)) ? `${Math.round(Number(endpoint.health_percentage))}% health` : null,
  ].filter(Boolean);

  return (
    <div className="aim-connector-drawer-endpoint-row">
      <div className="aim-connector-drawer-endpoint-main">
        <div className="aim-connector-drawer-endpoint-header">
          <span className="aim-connector-drawer-endpoint-type">{endpointMethod}</span>
          <h4>{endpointName}</h4>
        </div>
        <div className="aim-connector-drawer-endpoint-copy">
          <input
            type="text"
            className="aim-connector-drawer-endpoint-url"
            value={endpointUrl}
            readOnly
            aria-label="Endpoint URL"
            aria-disabled="true"
          />
          {endpointMeta.length > 0 && <p>{endpointMeta.join(' · ')}</p>}
        </div>
      </div>
      <div className="aim-connector-drawer-endpoint-right">
        <div className="aim-connector-drawer-endpoint-actions">
          <button
            type="button"
            className="aim-connector-drawer-endpoint-download"
            onClick={() => onDownload(endpointId, endpointName)}
            disabled={!endpointId}
            aria-label="Download endpoint report"
            title="Download latest report"
          >
            <Download size={16} />
          </button>
          <button
            type="button"
            className="aim-connector-drawer-endpoint-pr"
            onClick={() => onOpenPrLinks(endpointId)}
            disabled={!endpointId}
            aria-label="View self-healing PRs"
            title="View self healing PR"
          >
            <GitMerge size={16} />
          </button>
        </div>
        <span className={cn('aim-connector-status-badge', getStatusBadgeClass(endpointStatus))}>
          {getStatusBadgeLabel(endpointStatus)}
        </span>
      </div>
    </div>
  );
};

const ConnectorDrawer = ({
  connector,
  activeTab,
  onTabChange,
  onClose,
  endpoints,
  endpointsLoading,
  endpointsError,
  onDownloadEndpoint,
  onOpenPrLinks,
}) => {
  if (!connector) return null;

  return (
    <>
      <button type="button" className="aim-connector-drawer-backdrop" onClick={onClose} aria-label="Close connector details" />
      <aside className="aim-connector-drawer" aria-label="Connector details drawer">
        <div className="aim-connector-drawer-header">
          <div className="aim-connector-drawer-header-main">
            <div className="aim-brand-icon-wrapper aim-brand-icon-wrapper-large aim-connector-drawer-icon">
              <BrandIcon systemId={connector.brandSystemId || connector.id} />
            </div>
            <div className="aim-connector-drawer-header-copy">
              <div className="aim-connector-drawer-title-row">
                <h3>{connector.name}</h3>
                <span className={cn('aim-connector-status-badge', getStatusBadgeClass(connector.status))}>
                  {getStatusBadgeLabel(connector.status)}
                </span>
              </div>
              <div className="aim-connector-drawer-subtitle-row">
                <Server size={14} />
                <span>{connector.type}</span>
              </div>
            </div>
          </div>
          <button type="button" className="aim-connector-drawer-close" onClick={onClose} aria-label="Close connector drawer">
            <X size={20} />
          </button>
        </div>

        <div className="aim-connector-drawer-tabs">
          <button
            type="button"
            className={cn('aim-connector-drawer-tab', activeTab === 'endpoints' && 'aim-connector-drawer-tab-active')}
            onClick={() => onTabChange('endpoints')}
          >
            Endpoints
            <span className="aim-connector-drawer-tab-count">{connector.endpointCount}</span>
          </button>
          <button
            type="button"
            className={cn('aim-connector-drawer-tab', activeTab === 'details' && 'aim-connector-drawer-tab-active')}
            onClick={() => onTabChange('details')}
          >
            Details
          </button>
        </div>

        <div className="aim-connector-drawer-body">
          {activeTab === 'endpoints' ? (
            <div className="aim-connector-drawer-section">
              <h4 className="aim-connector-drawer-section-title">API Endpoints</h4>
              {endpointsLoading ? (
                <div className="aim-connector-drawer-empty-state">Loading endpoints...</div>
              ) : endpointsError ? (
                <div className="aim-connector-drawer-empty-state">{endpointsError}</div>
              ) : endpoints.length > 0 ? (
                <div className="aim-connector-drawer-endpoint-list">
                  {endpoints.map((endpoint) => (
                    <ConnectorEndpointRow
                      key={endpoint?.id || endpoint?.care_endpoint_id || endpoint?.endpoint_name}
                      endpoint={endpoint}
                      onDownload={onDownloadEndpoint}
                      onOpenPrLinks={onOpenPrLinks}
                    />
                  ))}
                </div>
              ) : (
                <div className="aim-connector-drawer-empty-state">No endpoints available for this connector.</div>
              )}
            </div>
          ) : (
            <div className="aim-connector-drawer-section">
              <div className="aim-connector-drawer-detail-group">
                <span className="aim-connector-drawer-detail-heading">Connector Information</span>
                <div className="aim-connector-drawer-detail-row">
                  <span>Name</span>
                  <strong>{connector.name}</strong>
                </div>
                <div className="aim-connector-drawer-detail-row">
                  <span>Product</span>
                  <strong>{connector.type}</strong>
                </div>
                <div className="aim-connector-drawer-detail-row">
                  <span>GitHub URL</span>
                  <strong>{connector.githubUrl || 'N/A'}</strong>
                </div>
              </div>
              <div className="aim-connector-drawer-detail-group">
                <span className="aim-connector-drawer-detail-heading">Additional Details</span>
                <div className="aim-connector-drawer-detail-row">
                  <span>Created</span>
                  <strong>{formatAbsoluteDate(connector.createdAt)}</strong>
                </div>
                <div className="aim-connector-drawer-detail-row">
                  <span>Description</span>
                  <strong>{connector.description || 'No description provided.'}</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

// Main AI Monitoring Page Component
const AIMonitoringPage = ({ 
  organization = 'SecureTech Inc.'
}) => {
  const [systems, setSystems] = useState([]);
  const [endpointSearch, setEndpointSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [endpointSummary, setEndpointSummary] = useState({ healthy: 0, alert: 0 });
  const [connectorPagination, setConnectorPagination] = useState({ total: 0, page: 1, totalPages: 1 });
  const [selectedConnector, setSelectedConnector] = useState(null);
  const [drawerActiveTab, setDrawerActiveTab] = useState('endpoints');
  const [connectorEndpoints, setConnectorEndpoints] = useState([]);
  const [connectorEndpointsLoading, setConnectorEndpointsLoading] = useState(false);
  const [connectorEndpointsError, setConnectorEndpointsError] = useState('');
  const [endpointPrCache, setEndpointPrCache] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isHydratingSystems, setIsHydratingSystems] = useState(false);

  const monitoringCacheKey = 'aimonitoring_cache_v1';
  const monitoringReloadMarkerKey = 'aimonitoring_cache_reload_marker_v1';
  const [toast, setToast] = useState({ message: '', type: 'info', visible: false });

  const updateMonitoringCache = useCallback((partialData) => {
    try {
      const cachedRaw = localStorage.getItem(monitoringCacheKey);
      const cachedData = cachedRaw ? JSON.parse(cachedRaw) : {};
      const nextCache = {
        ...cachedData,
        ...partialData,
      };
      const nextSystems = Array.isArray(nextCache?.systems) ? nextCache.systems : [];

      if (nextSystems.length === 0) {
        localStorage.removeItem(monitoringCacheKey);
        return;
      }

      localStorage.setItem(
        monitoringCacheKey,
        JSON.stringify({
          systems: nextSystems,
          endpointSummary: nextCache?.endpointSummary || { healthy: 0, alert: 0 },
          connectorPagination: nextCache?.connectorPagination || { total: nextSystems.length, page: 1, totalPages: 1 },
        })
      );
    } catch {
    }
  }, [monitoringCacheKey]);

  const handleCloseDrawer = useCallback(() => {
    setSelectedConnector(null);
    setDrawerActiveTab('endpoints');
    setConnectorEndpoints([]);
    setConnectorEndpointsError('');
    setConnectorEndpointsLoading(false);
    setEndpointPrCache({});
  }, []);

  const downloadReportToFile = useCallback((endpointId, endpointName, reportData) => {
    const blob = new Blob([reportData], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const safeName = (endpointName || endpointId || 'endpoint').toString().replace(/\s+/g, '_');
    anchor.download = `${safeName}-latest-report.html`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleDownloadEndpointReport = useCallback(async (endpointId, endpointName) => {
    if (!endpointId) {
      setToast({ message: 'No endpoint id available for download.', type: 'warning', visible: true });
      return;
    }
    try {
      const API_BASE_URL = normalizeApiOrigin();
      const response = await fetch(
        `${API_BASE_URL}/monitor/endpoints/${encodeURIComponent(endpointId)}/latest-report/download`,
        {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'text/html,application/json', ...getAuthHeader() },
        }
      );
      const contentType = response.headers.get('content-type') || '';
      const bodyText = await response.text();
      const isHtml = contentType.includes('text/html')
        || bodyText.trim().startsWith('<')
        || bodyText.toLowerCase().includes('<!doctype html')
        || bodyText.toLowerCase().includes('<html');
      if (!response.ok || !isHtml) {
        setToast({ message: 'No latest report found.', type: 'info', visible: true });
        return;
      }
      downloadReportToFile(endpointId, endpointName, bodyText);
    } catch (err) {
      setToast({ message: getApiErrorMessage(err), type: 'error', visible: true });
    }
  }, [downloadReportToFile]);

  const fetchEndpointPrLinks = useCallback(async (endpointId) => {
    try {
      const response = await agenticMonitorApi.getEndpointPrLinks(endpointId);
      const normalized = response || { pr_links: [] };
      setEndpointPrCache((prev) => ({ ...prev, [endpointId]: normalized }));
      return normalized;
    } catch (err) {
      setEndpointPrCache((prev) => ({ ...prev, [endpointId]: { pr_links: [] } }));
      throw err;
    }
  }, []);

  const handleOpenEndpointPrLinks = useCallback(async (endpointId) => {
    if (!endpointId) {
      setToast({ message: 'No endpoint id available for PR links.', type: 'warning', visible: true });
      return;
    }
    let response = endpointPrCache[endpointId];
    if (!response) {
      try {
        response = await fetchEndpointPrLinks(endpointId);
      } catch (err) {
        setToast({ message: getApiErrorMessage(err), type: 'error', visible: true });
        return;
      }
    }
    const links = response?.pull_requests || response?.pr_links || response?.links || response?.data || [];
    const firstLink = Array.isArray(links) ? links[0] : null;
    const url = firstLink?.pr_url || firstLink?.url || firstLink?.link || firstLink?.html_url || (typeof firstLink === 'string' ? firstLink : '');
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      setToast({ message: 'No self-healing PR links available.', type: 'info', visible: true });
    }
  }, [endpointPrCache, fetchEndpointPrLinks]);

  const handleOpenConnector = useCallback(async (system) => {
    if (!system) return;
    setSelectedConnector(system);
    setDrawerActiveTab('endpoints');
    setConnectorEndpoints([]);
    setConnectorEndpointsError('');
    setConnectorEndpointsLoading(true);

    try {
      const connectorId = system.connectorId || system.id;
      const response = await agenticMonitorApi.getConnectorEndpoints(connectorId);
      const endpoints = normalizeConnectorEndpointPayload(response, connectorId);
      setConnectorEndpoints(endpoints);
      if (endpoints.length > 0) {
        const endpointIds = endpoints
          .map((endpoint) => getEndpointId(endpoint))
          .filter(Boolean);
        await Promise.allSettled([
          ...endpointIds.map((endpointId) => fetchEndpointPrLinks(endpointId)),
        ]);
      }
    } catch (err) {
      setConnectorEndpoints([]);
      setConnectorEndpointsError(getApiErrorMessage(err));
    } finally {
      setConnectorEndpointsLoading(false);
    }
  }, [fetchEndpointPrLinks]);

  const fetchMonitoringData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setIsHydratingSystems(false);
      let cachedMonitoringData = null;

      try {
        const cachedRaw = localStorage.getItem(monitoringCacheKey);
        cachedMonitoringData = cachedRaw ? JSON.parse(cachedRaw) : null;
      } catch {
        cachedMonitoringData = null;
      }

      const cachedSystems = Array.isArray(cachedMonitoringData?.systems) ? cachedMonitoringData.systems : [];
      const hasCachedSystems = cachedSystems.length > 0;
      const cachedSummary = cachedMonitoringData?.endpointSummary || { healthy: 0, alert: 0 };
      const cachedPagination = cachedMonitoringData?.connectorPagination || { total: cachedSystems.length, page: 1, totalPages: 1 };

      if (hasCachedSystems) {
        setSystems(cachedSystems);
        setEndpointSummary(cachedSummary);
        setConnectorPagination(cachedPagination);
        setLoading(false);
      }

      const connectorsPayload = await agenticMonitorApi.getConnectors();
      const normalizedConnectorPayload = normalizeConnectorPayload(connectorsPayload);
      const transformedSystems = normalizedConnectorPayload.items.map((connector) => transformConnectorToSystem(connector));

      const normalizedConnectorStatuses = normalizedConnectorPayload.items.map(connector => mapHealthStatus(connector?.status || connector?.overall_status));
      const healthyConnectorCount = normalizedConnectorStatuses.filter(status => status === 'healthy').length;
      const alertConnectorCount = normalizedConnectorStatuses.filter(status => status === 'alert' || status === 'critical').length;
      const nextEndpointSummary = { healthy: healthyConnectorCount, alert: alertConnectorCount };
      const nextConnectorPagination = {
        total: normalizedConnectorPayload.total,
        page: normalizedConnectorPayload.page,
        totalPages: normalizedConnectorPayload.totalPages,
      };

      if (transformedSystems.length > 0) {
        setSystems(transformedSystems);
        setEndpointSummary(nextEndpointSummary);
        setConnectorPagination(nextConnectorPagination);
        updateMonitoringCache({
          systems: transformedSystems,
          endpointSummary: nextEndpointSummary,
          connectorPagination: nextConnectorPagination,
        });
        setLoading(false);
        return;
      }

      if (hasCachedSystems) {
        setSystems(cachedSystems);
        setEndpointSummary(cachedSummary);
        setConnectorPagination(cachedPagination);
      } else {
        setSystems([]);
        setEndpointSummary({ healthy: 0, alert: 0 });
        setConnectorPagination({ total: 0, page: 1, totalPages: 1 });
        localStorage.removeItem(monitoringCacheKey);
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
      setSystems((prev) => (prev.length > 0 ? prev : []));
      setEndpointSummary((prev) => (
        prev.healthy > 0 || prev.alert > 0 ? prev : { healthy: 0, alert: 0 }
      ));
      setIsHydratingSystems(false);
    } finally {
      setLoading(false);
    }
  }, [monitoringCacheKey, updateMonitoringCache]);

  useEffect(() => {
    const navigation = window?.performance?.getEntriesByType?.('navigation')?.[0];
    const currentLoadId = String(window?.performance?.timeOrigin || Date.now());
    const lastHandledReloadId = sessionStorage.getItem(monitoringReloadMarkerKey);
    const isReload = navigation?.type === 'reload';
    const shouldBypassCacheForReload = isReload && lastHandledReloadId !== currentLoadId;

    if (shouldBypassCacheForReload) {
      sessionStorage.setItem(monitoringReloadMarkerKey, currentLoadId);
    }

    if (!shouldBypassCacheForReload) {
      const cachedRaw = localStorage.getItem(monitoringCacheKey);
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw);
          const cachedSystems = Array.isArray(cached.systems) ? cached.systems : [];
          if (cachedSystems.length > 0) {
            setSystems(cachedSystems);
            setEndpointSummary(cached.endpointSummary || { healthy: 0, alert: 0 });
            setConnectorPagination(cached.connectorPagination || { total: cachedSystems.length, page: 1, totalPages: 1 });
            setLoading(false);
            setError(null);
            return;
          }

          localStorage.removeItem(monitoringCacheKey);
        } catch {
          localStorage.removeItem(monitoringCacheKey);
        }
      }
    }

    fetchMonitoringData();
  }, [fetchMonitoringData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [endpointSearch, statusFilter]);

  const healthyCount = endpointSummary.healthy;
  const alertCount = endpointSummary.alert;
  const totalConnectorCount = connectorPagination.total || systems.length;

  const normalizedSearch = endpointSearch.trim().toLowerCase();
  const filteredSystems = systems.filter((system) => {
    const matchesSearch = !normalizedSearch
      || [system.name, system.type]
        .filter(Boolean)
        .some((value) => value.toString().toLowerCase().includes(normalizedSearch));

    if (!matchesSearch) return false;

    switch (statusFilter) {
      case 'healthy':
        return system.status === 'healthy';
      case 'issues':
        return system.status === 'alert' || system.status === 'critical';
      case 'critical':
        return system.status === 'critical';
      case 'unknown':
        return system.status === 'unknown';
      default:
        return true;
    }
  });

  const totalPages = Math.max(1, Math.ceil(filteredSystems.length / SYSTEMS_PER_PAGE));
  const activePage = Math.min(currentPage, totalPages);
  const paginatedSystems = filteredSystems.slice(
    (activePage - 1) * SYSTEMS_PER_PAGE,
    activePage * SYSTEMS_PER_PAGE
  );

  const pageStart = filteredSystems.length === 0 ? 0 : (activePage - 1) * SYSTEMS_PER_PAGE + 1;
  const pageEnd = Math.min(activePage * SYSTEMS_PER_PAGE, filteredSystems.length);

  const pageItems = (() => {
    if (totalPages <= 1) return [1];
    const items = [1];
    let start = Math.max(2, activePage - 2);
    let end = Math.min(totalPages - 1, activePage + 4);

    if (activePage <= 4) {
      start = 2;
      end = Math.min(totalPages - 1, 7);
    }

    if (activePage >= totalPages - 3) {
      start = Math.max(2, totalPages - 6);
      end = totalPages - 1;
    }

    if (start > 2) items.push('left-ellipsis');
    for (let page = start; page <= end; page += 1) items.push(page);
    if (end < totalPages - 1) items.push('right-ellipsis');
    if (totalPages > 1) items.push(totalPages);

    return items;
  })();

  return (
    <div className="ai-monitoring-page">
      {/* Page Header */}
      <header className="ai-monitoring-header">
        <h1>AI Monitoring</h1>
        <p>Real-time API Drift Detection & Self-Healing</p>
      </header>

      {error && (
        <div
          style={{
            marginBottom: '16px',
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid #fecaca',
            background: '#fef2f2',
            color: '#991b1b',
            fontSize: '13px',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word'
          }}
        >
          {error}
        </div>
      )}

      {/* Summary Stats */}
      <div className="aim-summary-grid">
        <SummaryCard 
          key="connectors-monitored"
          label="Connectors Monitored"
          description={`${totalConnectorCount} connectors discovered for monitoring`}
          icon={Wifi}
        />
        <SummaryCard 
          key="healthy-connectors"
          label="Healthy Connectors"
          description={`${healthyCount} connectors currently reporting healthy status`}
          icon={Layers}
        />
        <SummaryCard 
          key="connectors-alert"
          label="Needs Attention"
          description={`${alertCount} connectors currently need attention`}
          icon={Key}
        />
        <SummaryCard 
          key="connector-sync"
          label="Connector Status"
          description="Live connector inventory from CARE connector monitoring"
          icon={ShieldCheck}
        />
      </div>

      {/* Status Indicators */}
      <div className="aim-status-summary">
        <span className="aim-status-healthy">
          <span className="aim-status-dot aim-status-dot-healthy" style={{ width: '8px', height: '8px', borderRadius: '50%', display: 'inline-block', flexShrink: 0 }}></span>
          {healthyCount} Healthy
        </span>
        <span className="aim-status-alert">
          <span className="aim-status-dot aim-status-alert-dot" style={{ width: '8px', height: '8px', borderRadius: '50%', display: 'inline-block', flexShrink: 0 }}></span>
          {alertCount} Alert
        </span>
      </div>

      {/* Target Systems */}
      <section className="aim-systems-section">
        <h2 className="aim-section-heading">Connectors — Real-Time Status</h2>
        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '200px' }}>
            <div style={{ textAlign: 'center' }}>
              <div className="animate-spin" style={{ 
                width: '32px', 
                height: '32px', 
                border: '3px solid #e5e7eb', 
                borderTopColor: '#4f46e5', 
                borderRadius: '50%', 
                margin: '0 auto 16px' 
              }} />
              <p style={{ color: '#6b7280' }}>Loading monitoring data...</p>
            </div>
          </div>
        ) : (
          <>
            <div className="aim-systems-toolbar flex items-center justify-between gap-4">
              <div className="flex flex-1 items-center gap-3">
                <input
                  type="text"
                  value={endpointSearch}
                  onChange={(event) => setEndpointSearch(event.target.value)}
                  className="aim-systems-search flex-1 max-w-md"
                  placeholder="Search connectors by name or product"
                  aria-label="Search connectors"
                />
                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className="aim-status-filter"
                  aria-label="Filter connectors by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="healthy">Healthy</option>
                  <option value="issues">Issues</option>
                  <option value="critical">Critical</option>
                  <option value="unknown">Unknown</option>
                </select>
              </div>
              <div className="flex items-center gap-3 whitespace-nowrap">
                {isHydratingSystems && (
                  <span className="text-xs text-[#6B7280]">Loading connector details...</span>
                )}
                <span className="aim-systems-count font-semibold whitespace-nowrap">
                  Showing {pageStart}-{pageEnd} of {filteredSystems.length} connectors{normalizedSearch ? ` (from ${totalConnectorCount} total)` : ''}
                </span>
              </div>
            </div>
            <div className="aim-systems-grid">
              {paginatedSystems.length > 0 ? (
                paginatedSystems.map((system) => (
                  <SystemCard key={system.uiId || system.id} system={system} onClick={handleOpenConnector} />
                ))
              ) : (
                <div className="aim-systems-empty-state">No connectors match your search.</div>
              )}
            </div>
            {filteredSystems.length > 0 && totalPages > 1 && (
              <div className="aim-pagination flex items-center justify-center gap-1 mb-8 border-t border-[#E5E7EB]" role="navigation" aria-label="Connector pagination">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  disabled={activePage === 1}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
                >
                  Previous
                </button>
                {totalPages <= 1 ? (
                  <button
                    type="button"
                    className="w-8 h-8 rounded-lg text-xs font-medium transition-colors ib-pagination-btn bg-primary text-primary-foreground shadow-sm ib-pagination-btn-active"
                  >
                    1
                  </button>
                ) : (
                  pageItems.map((item) =>
                    typeof item === 'number' ? (
                      <button
                        type="button"
                        key={`page-${item}`}
                        onClick={() => setCurrentPage(item)}
                        className={cn(
                          'w-8 h-8 rounded-lg text-xs font-medium transition-colors ib-pagination-btn',
                          activePage === item
                            ? 'bg-primary text-primary-foreground shadow-sm ib-pagination-btn-active'
                            : 'bg-muted/50 border border-border text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {item}
                      </button>
                    ) : (
                      <span key={item} className="px-1 text-muted-foreground">
                        ...
                      </span>
                    )
                  )
                )}
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={activePage === totalPages || totalPages <= 1}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
                >
                  Next
                </button>
              </div>
            )}
        </>
      )}
      </section>
      {/* Toast notification */}
      {toast.visible && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast({ ...toast, visible: false })}
        />
      )}
      <ConnectorDrawer
        connector={selectedConnector}
        activeTab={drawerActiveTab}
        onTabChange={setDrawerActiveTab}
        onClose={handleCloseDrawer}
        endpoints={connectorEndpoints}
        endpointsLoading={connectorEndpointsLoading}
        endpointsError={connectorEndpointsError}
        onDownloadEndpoint={handleDownloadEndpointReport}
        onOpenPrLinks={handleOpenEndpointPrLinks}
      />
    </div>
  );
};

export default AIMonitoringPage;
