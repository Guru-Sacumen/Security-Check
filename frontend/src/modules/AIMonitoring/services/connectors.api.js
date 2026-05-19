import apiClient from '@services/apiClient';
import { normalizeApiOrigin } from '../../../common/utils/apiUtils';

const getAuthHeader = () => {
  const token = localStorage.getItem('connectx_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const agenticMonitorApi = {
  getDashboard: async () => {
    const response = await apiClient.get('/monitor/dashboard');
    return response.data;
  },

  getEndpointJobLookup: async (endpointId, connectorId) => {
    const API_BASE_URL = normalizeApiOrigin();
    const response = await fetch(
      `${API_BASE_URL}/monitor/endpoints/jobs/lookup?endpoint_id=${encodeURIComponent(endpointId)}&connector_id=${encodeURIComponent(connectorId)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: { 'Accept': 'application/json', ...getAuthHeader() },
      }
    );

    const text = await response.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text ? { detail: text } : null;
    }

    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
    };
  },

  getDashboardMetrics: async () => {
    const response = await apiClient.get('/monitor/dashboard/metrics');
    return response.data;
  },

  getEndpoints: async () => {
    const response = await apiClient.get('/monitor/endpoints');
    return response.data;
  },

  getEndpointPreviews: async () => {
    const response = await apiClient.get('/monitor/endpoints/previews');
    return response.data;
  },

  getEndpointDetails: async (endpointId) => {
    const response = await apiClient.get(`/monitor/endpoints/${endpointId}`);
    return response.data;
  },

  getEndpointPrLinks: async (endpointId) => {
    const response = await apiClient.get(`/monitor/endpoints/${endpointId}/pr-links`);
    return response.data;
  },

  getEndpointJobReport: async (jobId) => {
    const API_BASE_URL = normalizeApiOrigin();
    const response = await fetch(
      `${API_BASE_URL}/monitor/endpoints/jobs/${encodeURIComponent(jobId)}/report/all`,
      {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Accept': 'text/html,application/json',
          ...getAuthHeader(),
        }
      }
    );

    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();

    return {
      ok: response.ok,
      status: response.status,
      contentType,
      bodyText: rawText,
    };
  },

  getConnectorHealthSummaries: async () => {
    const response = await apiClient.get('/monitor/connectors');
    return response.data;
  },

  getConnectorEndpoints: async (connectorId) => {
    const response = await apiClient.get(`/monitor/connectors/${connectorId}/endpoints`);
    return response.data;
  },

  getScanHistory: async (connectorId = null) => {
    const params = {};
    if (connectorId) params.connector_id = connectorId;
    const response = await apiClient.get('/monitor/scans', params);
    return response.data;
  },

  getDiagnosticReport: async (careEndpointId) => {
    const response = await apiClient.get('/monitor/diagnostic', { care_endpoint_id: careEndpointId });
    return response.data;
  },

  getLatestEndpointReport: async (endpointId) => {
    const response = await apiClient.get(`/monitor/endpoints/${endpointId}/latest-report`);
    return response.data;
  },

  downloadLatestEndpointReport: async (endpointId) => {
    const response = await apiClient.get(`/monitor/endpoints/${endpointId}/latest-report/download`);
    return response.data;
  },

  getEndpointPrLinks: async (endpointId) => {
    const response = await apiClient.get(`/monitor/endpoints/${endpointId}/pr-links`);
    return response.data;
  },

  // Reports download endpoints
  getLatestJobId: async () => {
    const response = await apiClient.get('/monitor/reports/latest-job-id');
    return response.data;
  },

  downloadAllReports: async () => {
    // Use direct fetch for blob response to handle file downloads    
    const API_BASE_URL = normalizeApiOrigin();
    const response = await fetch(`${API_BASE_URL}/monitor/reports/all/download`, {
      method: 'GET',
      credentials: 'include', // Important for cookie-based auth
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeader(),
      }
    });
    
    if (!response.ok) {
      const raw = await response.text();
      let parsed = null;
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
      }
      const detail =
        (parsed && typeof parsed === 'object' && (
          Object.prototype.hasOwnProperty.call(parsed, 'detail') ? parsed.detail : (parsed.message || parsed.error || parsed)
        )) ||
        parsed ||
        `Download failed with status ${response.status}`;
      const message = typeof detail === 'string' ? detail : JSON.stringify(detail);
      throw new Error(message);
    }
    
    return response.blob(); // Return blob data
  },

  // New methods for AI Monitoring UI
  getConnectors: async () => {
    const response = await apiClient.get('/monitor/connectors');
    return response.data;
  },

  getReports: async () => {
    const response = await apiClient.get('/monitor/reports');
    return response.data;
  },

  getFifteenDayReports: async (limit = 10) => {
    const response = await apiClient.get('/monitor/reports/fifteen-day', { params: { limit } });
    return response.data;
  },

  downloadFifteenDayReport: async (reportId) => {
    const API_BASE_URL = normalizeApiOrigin();
    const response = await fetch(`${API_BASE_URL}/monitor/reports/fifteen-day/${encodeURIComponent(reportId)}/download`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        ...getAuthHeader(),
      }
    });

    if (!response.ok) {
      const raw = await response.text();
      let parsed = null;
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
      }
      const detail =
        (parsed && typeof parsed === 'object' && (
          Object.prototype.hasOwnProperty.call(parsed, 'detail') ? parsed.detail : (parsed.message || parsed.error || parsed)
        )) ||
        parsed ||
        `Download failed with status ${response.status}`;
      const message = typeof detail === 'string' ? detail : JSON.stringify(detail);
      throw new Error(message);
    }

    const blob = await response.blob();
    return {
      blob,
      contentDisposition: response.headers.get('content-disposition') || '',
      contentType: response.headers.get('content-type') || '',
    };
  },

};


