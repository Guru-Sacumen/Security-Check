const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:7000'; // Default to localhost:7000 if env var is missing

const normalizedBaseUrl = String(rawBaseUrl).trim().replace(/\/$/, '');

export const SACUNXT_BASE_URL = normalizedBaseUrl.endsWith('/api/v1')
  ? normalizedBaseUrl
  : `${normalizedBaseUrl}/api/v1`;

export const SACUNXT_ENDPOINTS = {
  CONNECTORS_LIST: '/connectors/list',
  CONNECTOR_IMPORT: '/connectors/configurations/import',
  CONNECTOR_INGESTIONS: (connectorId) => `/connectors/${connectorId}/ingestions`,
  CONNECTOR_ACTIONS: (connectorId) => `/connectors/${connectorId}/actions`,
  CONNECTORS_INTEGRATED: '/connectors/integrated',
  CONNECTORS_STATUS: '/connectors/status',
  CONNECTOR_START: (integrationId) => `/connectors/start/${integrationId}`,
  CONNECTOR_PAUSE: (integrationId) => `/connectors/pause/${integrationId}`,
  CONNECTOR_STOP: (integrationId) => `/connectors/stop/${integrationId}`,
  CONNECTOR_KILL: (integrationId) => `/connectors/kill/${integrationId}`,
  CONNECTOR_FORCE_START: (integrationId) => `/connectors/forcestart/${integrationId}`,
  CONNECTOR_HISTORY: (integrationId) => `/connectors/${integrationId}/history`,
  TENANT_INTEGRATIONS: (tenantId) => `/tenants/${tenantId}/integrations`,
  TENANT_CREATE_INTEGRATION: '/tenants/integration',
  TENANT_UPDATE_INTEGRATION: (tenantId, integrationId) => `/tenants/${tenantId}/integration/${integrationId}`,
  TENANT_DELETE_INTEGRATION: (tenantId, integrationId) => `/tenants/${tenantId}/integration/${integrationId}`,
};
