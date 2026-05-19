export function mapConnector(rawConnector = {}) {
  const ingestions = rawConnector.ingestions && typeof rawConnector.ingestions === 'object'
    ? Object.keys(rawConnector.ingestions).length
    : Number(rawConnector.numberOfIngestions || 0);

  const actions = rawConnector.actions && typeof rawConnector.actions === 'object'
    ? Object.keys(rawConnector.actions).length
    : Number(rawConnector.numberOfActions || 0);

  return {
    id: rawConnector.connector_id,
    connectorId: rawConnector.connector_id,
    name: rawConnector.connector_name || 'Unknown Connector',
    iconName: rawConnector.iconName || 'Database',
    activeIntegrations: Number(rawConnector.activeIntegrations || 0),
    numberOfIngestions: ingestions,
    numberOfActions: actions,
    raw: rawConnector,
  };
}

function extractSourceDestination(connectorRow) {
  let source = '-';
  let destination = '-';

  const ingestions = connectorRow?.ingestions;
  if (ingestions && typeof ingestions === 'object') {
    const firstIngestion = Object.values(ingestions)[0];

    if (firstIngestion?.source_node?.base_url) {
      source = firstIngestion.source_node.base_url;
    }

    if (firstIngestion?.destination_endpoint && typeof firstIngestion.destination_endpoint === 'object') {
      const firstDestination = Object.values(firstIngestion.destination_endpoint)[0];
      if (firstDestination?.endpoint_type) {
        destination = firstDestination.endpoint_type;
      } else if (firstDestination?.topic) {
        destination = firstDestination.topic;
      }
    }
  }

  return { source, destination };
}

function normalizeStatusRows(statusResponse) {
  if (!statusResponse) {
    return [];
  }

  if (Array.isArray(statusResponse?.data?.jobs)) {
    return statusResponse.data.jobs;
  }

  if (Array.isArray(statusResponse?.data)) {
    return statusResponse.data;
  }

  if (Array.isArray(statusResponse?.jobs)) {
    return statusResponse.jobs;
  }

  return [];
}

export function mapIntegrations({ listResponse, integratedResponse, statusResponse }) {
  const integrationRows = listResponse?.data?.integrations || [];
  const integratedConnectors = integratedResponse?.data?.connectors || [];
  const statusRows = normalizeStatusRows(statusResponse);

  const connectorMetaMap = {};
  integratedConnectors.forEach((row) => {
    if (!row?.connector_id) {
      return;
    }
    connectorMetaMap[row.connector_id] = {
      connectorName: row.connector_name || 'Unknown',
      ...extractSourceDestination(row),
    };
  });

  const statusMap = {};
  statusRows.forEach((statusItem) => {
    const compositeId = statusItem?.id || '';
    const parts = String(compositeId).split(':');
    const integrationId = parts.length >= 2 ? parts[1] : compositeId;

    if (!integrationId) {
      return;
    }

    statusMap[integrationId] = {
      status: statusItem.job_status || 'Idle',
      startedAt: statusItem?.track?.started_at || statusItem.started_at || null,
    };
  });

  return integrationRows.map((row) => {
    const connectorMeta = connectorMetaMap[row.connector_id] || {
      connectorName: 'Unknown',
      source: '-',
      destination: '-',
    };

    const statusMeta = statusMap[row.integration_id] || {
      status: 'Idle',
      startedAt: null,
    };

    return {
      id: row.integration_id,
      integrationId: row.integration_id,
      connectorId: row.connector_id,
      name: row.identifier || 'Unnamed Integration',
      tenantId: row.tenant_id,
      replaceables: row.replaceables,
      applicables: row.applicables,
      ingestions: row.ingestions,
      actions: row.actions,
      connectorName: connectorMeta.connectorName,
      source: connectorMeta.source,
      destination: connectorMeta.destination,
      status: statusMeta.status,
      lastRun: statusMeta.startedAt,
      raw: row,
    };
  });
}

export function mapHistoryRows(historyResponse) {
  const payload = historyResponse?.data || historyResponse || {};

  return Object.entries(payload).flatMap(([key, records]) => {
    const keyParts = String(key).split(':');
    const groupId = keyParts.length >= 3 ? keyParts[2] : key;

    if (!Array.isArray(records)) {
      return [];
    }

    return records.map((record) => ({
      id: groupId,
      status: String(record.status || 'Unknown'),
      startedAt: record.started_at || null,
      stoppedAt: record.stopped_at || null,
      logCollectorCount: Number(record.log_collector_count || 0),
      normalizerCount: Number(record.normalizer_count || 0),
      publisherCount: Number(record.publisher_count || 0),
      raw: record,
    }));
  });
}

export function buildIntegrationsCountByConnector(integrations = []) {
  return integrations.reduce((acc, row) => {
    if (!row?.connectorId) {
      return acc;
    }

    const key = String(row.connectorId).toLowerCase();
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}
