import { SACUNXT_BASE_URL, SACUNXT_ENDPOINTS } from './sacunxt.endpoints';

function getAuthHeaders(extraHeaders = {}) {
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken');
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extraHeaders,
  };
}

function buildUrl(path, query = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${SACUNXT_BASE_URL}${normalizedPath}`);

  Object.entries(query).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }

    if (Array.isArray(value)) {
      if (value.length > 0) {
        url.searchParams.append(key, value.join(','));
      }
      return;
    }

    url.searchParams.append(key, String(value));
  });

  return url.toString();
}

async function parseResponse(response) {
  const raw = await response.text();
  let parsed = null;

  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = raw;
    }
  }

  if (!response.ok) {
    const detail =
      (parsed && typeof parsed === 'object' && (parsed.detail || parsed.message)) ||
      response.statusText ||
      `Request failed (${response.status})`;
    throw new Error(String(detail));
  }

  return parsed;
}

async function request(path, { method = 'GET', query = {}, body, isFormData = false } = {}) {
  const url = buildUrl(path, query);
  const headers = isFormData
    ? getAuthHeaders()
    : getAuthHeaders({ 'Content-Type': 'application/json' });

  const response = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  return parseResponse(response);
}

export const sacunxtApi = {
  listConnectors: (params = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTORS_LIST, {
      query: {
        page: params.page ?? 1,
        limit: params.limit ?? 50,
        search: params.search,
      },
    }),

  importConnector: async (file) => {
    const formData = new FormData();
    formData.append('file', file);

    return request(SACUNXT_ENDPOINTS.CONNECTOR_IMPORT, {
      method: 'POST',
      body: formData,
      isFormData: true,
    });
  },

  listConnectorIngestions: (connectorId) => request(SACUNXT_ENDPOINTS.CONNECTOR_INGESTIONS(connectorId)),
  listConnectorActions: (connectorId) => request(SACUNXT_ENDPOINTS.CONNECTOR_ACTIONS(connectorId)),

  listTenantIntegrations: (tenantId, params = {}) =>
    request(SACUNXT_ENDPOINTS.TENANT_INTEGRATIONS(tenantId), {
      query: {
        page: params.page ?? 1,
        limit: params.limit ?? 50,
        connector_id: params.connector_id,
        status: params.status,
      },
    }),

  listIntegratedConnectors: (tenantId) =>
    request(SACUNXT_ENDPOINTS.CONNECTORS_INTEGRATED, {
      query: { tenant_id: tenantId },
    }),

  getConnectorStatus: (tenantId) =>
    request(SACUNXT_ENDPOINTS.CONNECTORS_STATUS, {
      query: { tenant_id: tenantId },
    }),

  createIntegration: (payload) =>
    request(SACUNXT_ENDPOINTS.TENANT_CREATE_INTEGRATION, {
      method: 'POST',
      body: payload,
    }),

  updateIntegration: (tenantId, integrationId, payload) =>
    request(SACUNXT_ENDPOINTS.TENANT_UPDATE_INTEGRATION(tenantId, integrationId), {
      method: 'PUT',
      body: payload,
    }),

  deleteIntegration: (tenantId, integrationId) =>
    request(SACUNXT_ENDPOINTS.TENANT_DELETE_INTEGRATION(tenantId, integrationId), {
      method: 'DELETE',
    }),

  startIntegration: (integrationId, tenantId, options = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_START(integrationId), {
      method: 'POST',
      query: {
        tenant_id: tenantId,
        ingestions: options.ingestions,
        ignore_paused: options.ignore_paused,
        disable_scheduler: options.disable_scheduler,
        checkpoint2now: options.checkpoint2now,
      },
    }),

  pauseIntegration: (integrationId, tenantId, options = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_PAUSE(integrationId), {
      method: 'POST',
      query: {
        tenant_id: tenantId,
        ingestions: options.ingestions,
      },
    }),

  stopIntegration: (integrationId, tenantId, options = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_STOP(integrationId), {
      method: 'POST',
      query: {
        tenant_id: tenantId,
        ingestions: options.ingestions,
      },
    }),

  killIntegration: (integrationId, tenantId, options = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_KILL(integrationId), {
      method: 'POST',
      query: {
        tenant_id: tenantId,
        ingestions: options.ingestions,
        also_stop: options.also_stop,
      },
    }),

  forceStartIntegration: (integrationId, tenantId, options = {}) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_FORCE_START(integrationId), {
      method: 'POST',
      query: {
        tenant_id: tenantId,
        ingestions: options.ingestions,
        ignore_paused: options.ignore_paused,
      },
    }),

  getIntegrationHistory: (integrationId, tenantId, ingestions) =>
    request(SACUNXT_ENDPOINTS.CONNECTOR_HISTORY(integrationId), {
      query: {
        tenant_id: tenantId,
        ingestions,
      },
    }),
};

export default sacunxtApi;
