import apiClient from '../../../common/services/apiClient';

const decodeTokenPayload = (token) => {
  try {
    const payloadPart = token?.split('.')?.[1];
    if (!payloadPart) return {};
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
};

const resolveTenantId = async () => {
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken') || '';
  const decoded = decodeTokenPayload(token);

  let storedUser = null;
  let userData = null;
  try {
    storedUser = JSON.parse(localStorage.getItem('connectx_user') || 'null');
  } catch {
    storedUser = null;
  }
  try {
    userData = JSON.parse(localStorage.getItem('userData') || 'null');
  } catch {
    userData = null;
  }

  const candidate =
    localStorage.getItem('connectx_tenant_id') ||
    storedUser?.tenant_id ||
    userData?.tenant_id ||
    decoded?.tenant_id ||
    decoded?.tid ||
    '';

  if (candidate) {
    localStorage.setItem('connectx_tenant_id', String(candidate));
    return String(candidate);
  }

  // Last fallback: fetch current user profile to resolve tenant context.
  try {
    const response = await apiClient.get('/users/me');
    const fromMe = String(response?.data?.tenant_id || '').trim();
    if (fromMe) {
      localStorage.setItem('connectx_tenant_id', fromMe);
      return fromMe;
    }
  } catch {
    // No-op: caller will handle missing tenant.
  }

  return '';
};

const normalizeRequestStatus = (value) => {
  const raw = String(value || '').trim().toUpperCase();
  const normalized = raw.includes('.') ? raw.split('.').pop() : raw;
  if (normalized === 'APPROVED') return 'DEPLOYED';
  if (normalized === 'REJECTED' || normalized === 'DENIED') return 'DECLINED';
  return normalized;
};

const deriveStatsFromPurchased = (rows = []) => {
  const deployed = rows.filter((row) => normalizeRequestStatus(row.status) === 'DEPLOYED').length;
  const inProgress = rows.filter((row) => normalizeRequestStatus(row.status) === 'IN_PROGRESS').length;
  return {
    total_purchased: rows.length,
    deployed,
    in_progress: inProgress,
  };
};

// Get connector statistics
export const getConnectorStats = async () => {
  const tenantId = await resolveTenantId();
  if (!tenantId) {
    throw new Error('No tenant ID found');
  }

  // Primary source: dedicated stats endpoint.
  try {
    const response = await apiClient.get(`/integration/tenant/${tenantId}/stats`);
    const data = response?.data || {};
    if (Number(data.total_purchased || 0) > 0) {
      return data;
    }
    // If endpoint returns empty/zero due to backend lag, fall back below.
  } catch {
    // Fall back to purchased list aggregation below.
  }

  // Fallback source: aggregate from purchased connectors to match IntegrationLibrary.
  const purchasedResponse = await apiClient.get(`/integration/tenant/${tenantId}/purchased`);
  return deriveStatsFromPurchased(purchasedResponse?.data || []);
};

// Get lab validation statistics
export const getLabStats = async () => {
  try {
    const response = await apiClient.get('/lab/validation/stats');
    return response.data;
  } catch (error) {
      throw error;
    }
};

// Get testing statistics
export const getTestingStats = async () => {
  try {
    const response = await apiClient.get('/testing/stats');
    return response.data;
  } catch (error) {
      throw error;
    }
};

// Get testing connectors list
export const getTestingConnectors = async () => {
  try {
    const response = await apiClient.get('/testing/connectors');
    return response.data;
  } catch (error) {
    throw error;
  }
};

// Get monitoring statistics/alerts
export const getMonitoringStats = async () => {
  try {
    const response = await apiClient.get('monitor/dashboard/metrics');
    return response.data;
  } catch (error) {
    // Fallback if endpoint doesn't exist
    return {
      total_alerts: 0,
      critical_alerts: 0,
      warning_alerts: 0,
      info_alerts: 0,
      last_updated: new Date().toISOString()
    };
  }
};

// Get support statistics
export const getSupportStats = async () => {
  try {
    const response = await apiClient.get('/support/tickets/board');
    return response.data;
  } catch (error) {
    throw error;
  }
};

// Get all overview data in parallel
export const getOverviewData = async () => {
  try {
    const [
      connectorStats,
      labStats,
      testingStats,
      testingConnectors,
      monitoringStats,
      supportStats
    ] = await Promise.allSettled([
      getConnectorStats(),
      getLabStats(),
      getTestingStats(),
      getTestingConnectors(),
      getMonitoringStats(),
      getSupportStats()
    ]);

    return {
      connectors: connectorStats.status === 'fulfilled' ? connectorStats.value : null,
      labs: labStats.status === 'fulfilled' ? labStats.value : null,
      testing: testingStats.status === 'fulfilled' ? testingStats.value : null,
      testingConnectors: testingConnectors.status === 'fulfilled' ? testingConnectors.value : null,
      monitoring: monitoringStats.status === 'fulfilled' ? monitoringStats.value : null,
      support: supportStats.status === 'fulfilled' ? supportStats.value : null
    };
  } catch (error) {
    throw error;
  }
};
