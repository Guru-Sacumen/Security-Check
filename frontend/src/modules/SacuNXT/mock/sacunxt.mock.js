function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

const baseTime = Date.now();

const mockState = {
  connectors: [
    {
      connector_id: 'salesforce',
      connector_name: 'Salesforce CRM',
      iconName: 'Database',
      activeIntegrations: 3,
      ingestions: {
        sf_accounts_sync: {
          group_name: 'Account Ingestion',
          source_node: { base_url: 'https://instance.salesforce.com' },
          destination_endpoint: {
            warehouse: { endpoint_type: 'Snowflake' },
          },
        },
        sf_contacts_sync: {
          group_name: 'Contact Ingestion',
          source_node: { base_url: 'https://instance.salesforce.com' },
          destination_endpoint: {
            lake: { endpoint_type: 'Delta Lake' },
          },
        },
      },
      actions: {
        sf_case_webhook: {
          group_name: 'Case Trigger Action',
        },
      },
    },
    {
      connector_id: 'hubspot',
      connector_name: 'HubSpot Marketing',
      iconName: 'Database',
      activeIntegrations: 2,
      ingestions: {
        hs_leads_sync: {
          group_name: 'Leads Ingestion',
          source_node: { base_url: 'https://api.hubapi.com' },
          destination_endpoint: {
            warehouse: { endpoint_type: 'BigQuery' },
          },
        },
      },
      actions: {
        hs_campaign_action: {
          group_name: 'Campaign Event Action',
        },
        hs_contact_action: {
          group_name: 'Contact Action',
        },
      },
    },
    {
      connector_id: 'servicenow',
      connector_name: 'ServiceNow ITSM',
      iconName: 'Database',
      activeIntegrations: 1,
      ingestions: {
        sn_incident_sync: {
          group_name: 'Incident Ingestion',
          source_node: { base_url: 'https://company.service-now.com' },
          destination_endpoint: {
            queue: { topic: 'incident-events' },
          },
        },
      },
      actions: {
        sn_alert_action: {
          group_name: 'Alert Action',
        },
      },
    },
    {
      connector_id: 'shopify',
      connector_name: 'Shopify Commerce',
      iconName: 'Database',
      activeIntegrations: 1,
      ingestions: {
        sh_orders_sync: {
          group_name: 'Order Ingestion',
          source_node: { base_url: 'https://mock-store.myshopify.com' },
          destination_endpoint: {
            warehouse: { endpoint_type: 'Postgres' },
          },
        },
      },
      actions: {
        sh_refund_action: {
          group_name: 'Refund Action',
        },
      },
    },
  ],
  integrations: [
    {
      integration_id: 'int_sf_orders',
      connector_id: 'salesforce',
      identifier: 'Salesforce Orders Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Order' },
      applicables: { region: 'US' },
      ingestions: ['sf_accounts_sync'],
      actions: ['sf_case_webhook'],
    },
    {
      integration_id: 'int_sf_support',
      connector_id: 'salesforce',
      identifier: 'Salesforce Support Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Case' },
      applicables: { priority: 'High' },
      ingestions: ['sf_contacts_sync'],
      actions: ['sf_case_webhook'],
    },
    {
      integration_id: 'int_hs_leads',
      connector_id: 'hubspot',
      identifier: 'HubSpot Leads Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Lead' },
      applicables: { segment: 'B2B' },
      ingestions: ['hs_leads_sync'],
      actions: ['hs_campaign_action'],
    },
    {
      integration_id: 'int_hs_contacts',
      connector_id: 'hubspot',
      identifier: 'HubSpot Contacts Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Contact' },
      applicables: { source: 'Inbound' },
      ingestions: ['hs_leads_sync'],
      actions: ['hs_contact_action'],
    },
    {
      integration_id: 'int_sn_incidents',
      connector_id: 'servicenow',
      identifier: 'ServiceNow Incident Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Incident' },
      applicables: { severity: 'P1' },
      ingestions: ['sn_incident_sync'],
      actions: ['sn_alert_action'],
    },
    {
      integration_id: 'int_sh_orders',
      connector_id: 'shopify',
      identifier: 'Shopify Orders Pipeline',
      tenant_id: 'mock-tenant',
      replaceables: { object: 'Order' },
      applicables: { country: 'IN' },
      ingestions: ['sh_orders_sync'],
      actions: ['sh_refund_action'],
    },
  ],
  statusByIntegrationId: {
    int_sf_orders: 'running',
    int_sf_support: 'Paused',
    int_hs_leads: 'Idle',
    int_hs_contacts: 'stopped',
    int_sn_incidents: 'Failed',
    int_sh_orders: 'running',
  },
  historyByIntegrationId: {
    int_sf_orders: [
      {
        group_id: 'sf_accounts_sync',
        status: 'completed',
        started_at: new Date(baseTime - 1000 * 60 * 50).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 44).toISOString(),
        log_collector_count: 1250,
        normalizer_count: 1243,
        publisher_count: 1240,
      },
      {
        group_id: 'sf_accounts_sync',
        status: 'running',
        started_at: new Date(baseTime - 1000 * 60 * 10).toISOString(),
        stopped_at: null,
        log_collector_count: 420,
        normalizer_count: 408,
        publisher_count: 401,
      },
    ],
    int_sf_support: [
      {
        group_id: 'sf_contacts_sync',
        status: 'completed',
        started_at: new Date(baseTime - 1000 * 60 * 140).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 135).toISOString(),
        log_collector_count: 880,
        normalizer_count: 870,
        publisher_count: 868,
      },
    ],
    int_hs_leads: [
      {
        group_id: 'hs_leads_sync',
        status: 'failed',
        started_at: new Date(baseTime - 1000 * 60 * 210).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 205).toISOString(),
        log_collector_count: 650,
        normalizer_count: 620,
        publisher_count: 0,
      },
    ],
    int_hs_contacts: [
      {
        group_id: 'hs_leads_sync',
        status: 'completed',
        started_at: new Date(baseTime - 1000 * 60 * 90).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 82).toISOString(),
        log_collector_count: 945,
        normalizer_count: 940,
        publisher_count: 934,
      },
    ],
    int_sn_incidents: [
      {
        group_id: 'sn_incident_sync',
        status: 'error',
        started_at: new Date(baseTime - 1000 * 60 * 75).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 73).toISOString(),
        log_collector_count: 120,
        normalizer_count: 90,
        publisher_count: 0,
      },
    ],
    int_sh_orders: [
      {
        group_id: 'sh_orders_sync',
        status: 'completed',
        started_at: new Date(baseTime - 1000 * 60 * 30).toISOString(),
        stopped_at: new Date(baseTime - 1000 * 60 * 27).toISOString(),
        log_collector_count: 430,
        normalizer_count: 421,
        publisher_count: 420,
      },
      {
        group_id: 'sh_orders_sync',
        status: 'running',
        started_at: new Date(baseTime - 1000 * 60 * 5).toISOString(),
        stopped_at: null,
        log_collector_count: 62,
        normalizer_count: 58,
        publisher_count: 55,
      },
    ],
  },
};

function getTenantIdOrDefault(tenantId) {
  if (tenantId && String(tenantId).trim()) {
    return String(tenantId).trim();
  }
  return 'mock-tenant';
}

function connectorToIngestionRows(connector) {
  return Object.entries(connector?.ingestions || {}).map(([groupId, config]) => ({
    group_id: groupId,
    group_name: config.group_name || groupId,
  }));
}

function connectorToActionRows(connector) {
  return Object.entries(connector?.actions || {}).map(([groupId, config]) => ({
    group_id: groupId,
    group_name: config.group_name || groupId,
  }));
}

function buildStatusRows(tenantId) {
  return mockState.integrations.map((integration) => {
    const status = mockState.statusByIntegrationId[integration.integration_id] || 'Idle';
    const history = mockState.historyByIntegrationId[integration.integration_id] || [];
    const latest = history[history.length - 1] || null;
    const groupId = latest?.group_id || integration.ingestions?.[0] || 'group';

    return {
      id: `${tenantId}:${integration.integration_id}:${groupId}`,
      job_status: status,
      track: {
        started_at: latest?.started_at || null,
      },
    };
  });
}

function appendHistory(integrationId, status) {
  const integration = mockState.integrations.find((row) => row.integration_id === integrationId);
  if (!integration) {
    return;
  }

  const now = new Date();
  const groupId = integration.ingestions?.[0] || 'group';
  const normalized = String(status || 'Idle').toLowerCase();
  const finalStatus = normalized === 'running' ? 'running' : normalized === 'failed' ? 'failed' : 'completed';

  const existing = mockState.historyByIntegrationId[integrationId] || [];
  existing.push({
    group_id: groupId,
    status: finalStatus,
    started_at: new Date(now.getTime() - 1000 * 60 * 2).toISOString(),
    stopped_at: finalStatus === 'running' ? null : now.toISOString(),
    log_collector_count: Math.floor(100 + Math.random() * 1000),
    normalizer_count: Math.floor(80 + Math.random() * 900),
    publisher_count: Math.floor(70 + Math.random() * 850),
  });
  mockState.historyByIntegrationId[integrationId] = existing;
}

function makeIntegrationResponse(integration, tenantId) {
  return {
    ...integration,
    tenant_id: tenantId,
  };
}

export const sacunxtMockApi = {
  isMock: true,

  async listConnectors() {
    return {
      success: true,
      message: 'Mock connectors loaded',
      data: {
        connectors: deepClone(mockState.connectors),
        total: mockState.connectors.length,
        size: mockState.connectors.length,
      },
    };
  },

  async importConnector(file) {
    const fileName = file?.name || 'mock-connector.json';
    const generatedId = `mock_${Date.now()}`;

    mockState.connectors.push({
      connector_id: generatedId,
      connector_name: fileName.replace(/\.json$/i, '') || 'Imported Connector',
      iconName: 'Database',
      activeIntegrations: 0,
      ingestions: {
        [`${generatedId}_ingestion`]: {
          group_name: 'Imported Ingestion',
          source_node: { base_url: 'https://imported.example.com' },
          destination_endpoint: { warehouse: { endpoint_type: 'Snowflake' } },
        },
      },
      actions: {
        [`${generatedId}_action`]: {
          group_name: 'Imported Action',
        },
      },
    });

    return {
      success: true,
      message: 'Mock connector imported',
      data: { connector_id: generatedId },
    };
  },

  async listConnectorIngestions(connectorId) {
    const connector = mockState.connectors.find((row) => row.connector_id === connectorId);
    return {
      success: true,
      message: 'Mock connector ingestions loaded',
      data: {
        total: connector ? Object.keys(connector.ingestions || {}).length : 0,
        ingestions: connector ? connectorToIngestionRows(connector) : [],
      },
    };
  },

  async listConnectorActions(connectorId) {
    const connector = mockState.connectors.find((row) => row.connector_id === connectorId);
    return {
      success: true,
      message: 'Mock connector actions loaded',
      data: {
        total: connector ? Object.keys(connector.actions || {}).length : 0,
        actions: connector ? connectorToActionRows(connector) : [],
      },
    };
  },

  async listTenantIntegrations(tenantId, params = {}) {
    const resolvedTenantId = getTenantIdOrDefault(tenantId);

    let rows = mockState.integrations.map((row) => makeIntegrationResponse(row, resolvedTenantId));

    if (params.connector_id) {
      rows = rows.filter((row) => row.connector_id === params.connector_id);
    }

    if (params.status) {
      rows = rows.filter((row) => {
        const status = mockState.statusByIntegrationId[row.integration_id] || 'Idle';
        return String(status).toLowerCase() === String(params.status).toLowerCase();
      });
    }

    return {
      success: true,
      message: 'Mock tenant integrations loaded',
      data: {
        tenant_id: resolvedTenantId,
        integrations: deepClone(rows),
        total: rows.length,
        size: rows.length,
      },
    };
  },

  async listIntegratedConnectors() {
    return {
      success: true,
      message: 'Mock integrated connectors loaded',
      data: {
        connectors: deepClone(mockState.connectors),
      },
    };
  },

  async getConnectorStatus(tenantId) {
    const resolvedTenantId = getTenantIdOrDefault(tenantId);
    return {
      success: true,
      message: 'Mock status loaded',
      data: deepClone(buildStatusRows(resolvedTenantId)),
    };
  },

  async createIntegration(payload) {
    const tenantId = getTenantIdOrDefault(payload?.tenant_id);
    const connectorId = payload?.connector_id || mockState.connectors[0]?.connector_id;
    const integrationId = `int_mock_${Date.now()}`;

    const nextIntegration = {
      integration_id: integrationId,
      connector_id: connectorId,
      identifier: payload?.identifier || `Mock Integration ${mockState.integrations.length + 1}`,
      tenant_id: tenantId,
      replaceables: payload?.replaceables || null,
      applicables: payload?.applicables || null,
      ingestions: payload?.ingestions || [`${connectorId}_ingestion`],
      actions: payload?.actions || [`${connectorId}_action`],
    };

    mockState.integrations.push(nextIntegration);
    mockState.statusByIntegrationId[integrationId] = 'Idle';
    mockState.historyByIntegrationId[integrationId] = [
      {
        group_id: nextIntegration.ingestions?.[0] || 'group',
        status: 'completed',
        started_at: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
        stopped_at: new Date(Date.now() - 1000 * 60 * 6).toISOString(),
        log_collector_count: 220,
        normalizer_count: 215,
        publisher_count: 210,
      },
    ];

    return {
      success: true,
      message: 'Mock integration created',
      data: deepClone(nextIntegration),
    };
  },

  async updateIntegration(_tenantId, integrationId, payload) {
    const index = mockState.integrations.findIndex((row) => row.integration_id === integrationId);
    if (index >= 0) {
      const existing = mockState.integrations[index];
      mockState.integrations[index] = {
        ...existing,
        ...payload,
        integration_id: integrationId,
        connector_id: payload?.connector_id || existing.connector_id,
        identifier: payload?.identifier || existing.identifier,
      };
    }

    return {
      success: true,
      message: 'Mock integration updated',
      data: index >= 0 ? deepClone(mockState.integrations[index]) : null,
    };
  },

  async deleteIntegration(_tenantId, integrationId) {
    mockState.integrations = mockState.integrations.filter((row) => row.integration_id !== integrationId);
    delete mockState.statusByIntegrationId[integrationId];
    delete mockState.historyByIntegrationId[integrationId];

    return {
      success: true,
      message: 'Mock integration deleted',
      data: { integration_id: integrationId },
    };
  },

  async startIntegration(integrationId) {
    mockState.statusByIntegrationId[integrationId] = 'running';
    appendHistory(integrationId, 'running');
    return { success: true, message: 'Mock start applied' };
  },

  async pauseIntegration(integrationId) {
    mockState.statusByIntegrationId[integrationId] = 'Paused';
    appendHistory(integrationId, 'completed');
    return { success: true, message: 'Mock pause applied' };
  },

  async stopIntegration(integrationId) {
    mockState.statusByIntegrationId[integrationId] = 'stopped';
    appendHistory(integrationId, 'completed');
    return { success: true, message: 'Mock stop applied' };
  },

  async killIntegration(integrationId) {
    mockState.statusByIntegrationId[integrationId] = 'Terminated';
    appendHistory(integrationId, 'failed');
    return { success: true, message: 'Mock kill applied' };
  },

  async forceStartIntegration(integrationId) {
    mockState.statusByIntegrationId[integrationId] = 'Force_Started';
    appendHistory(integrationId, 'running');
    return { success: true, message: 'Mock force start applied' };
  },

  async getIntegrationHistory(integrationId, tenantId) {
    const resolvedTenantId = getTenantIdOrDefault(tenantId);
    const rows = mockState.historyByIntegrationId[integrationId] || [];

    const grouped = {};
    rows.forEach((row) => {
      const key = `${resolvedTenantId}:${integrationId}:${row.group_id}`;
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push({ ...row });
    });

    return {
      success: true,
      message: 'Mock history loaded',
      data: grouped,
    };
  },
};

export default sacunxtMockApi;
