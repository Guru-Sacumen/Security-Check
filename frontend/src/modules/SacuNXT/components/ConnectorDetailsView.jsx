import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import sacunxtApi from '../services/sacunxt.api';
import { mapConnector } from '../services/sacunxt.mappers';

const ConnectorDetailsView = ({ dataClient = sacunxtApi, connectorId, connectors, tenantId, onBack, onViewIntegrations }) => {
  const [connector, setConnector] = useState(null);
  const [ingestions, setIngestions] = useState([]);
  const [actions, setActions] = useState([]);
  const [integrationsCount, setIntegrationsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const baseConnector = useMemo(
    () => connectors.find((row) => String(row.id).toLowerCase() === String(connectorId).toLowerCase()),
    [connectors, connectorId],
  );

  const loadData = useCallback(async () => {
    if (!connectorId) {
      return;
    }

    setLoading(true);
    setError('');

    try {
      const [connectorList, ingestionsResponse, actionsResponse, integrationsResponse] = await Promise.all([
        dataClient.listConnectors({ page: 1, limit: 200 }),
        dataClient.listConnectorIngestions(connectorId),
        dataClient.listConnectorActions(connectorId),
        tenantId ? dataClient.listTenantIntegrations(tenantId, { page: 1, limit: 500 }) : Promise.resolve({}),
      ]);

      const connectorRows = connectorList?.data?.connectors || [];
      const currentConnector = connectorRows.find(
        (row) => String(row.connector_id).toLowerCase() === String(connectorId).toLowerCase(),
      );

      setConnector(currentConnector ? mapConnector(currentConnector) : baseConnector || null);
      setIngestions(ingestionsResponse?.data?.ingestions || []);
      setActions(actionsResponse?.data?.actions || []);

      const integrations = integrationsResponse?.data?.integrations || [];
      const count = integrations.filter(
        (row) => String(row.connector_id).toLowerCase() === String(connectorId).toLowerCase(),
      ).length;
      setIntegrationsCount(count);
    } catch (loadError) {
      setError(loadError.message || 'Failed to load connector details');
      setConnector(baseConnector || null);
    } finally {
      setLoading(false);
    }
  }, [baseConnector, connectorId, dataClient, tenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="p-8 overflow-y-auto" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 80px)' }}>
      <button
        className="inline-flex items-center gap-2 text-sm mb-5 px-3 py-2 rounded-lg border border-border-light bg-white"
        onClick={onBack}
      >
        <ArrowLeft className="w-4 h-4" /> Back to Connectors
      </button>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand-purple)' }} />
        </div>
      ) : !connector ? (
        <div className="py-20 text-center text-sm" style={{ color: 'var(--text-muted)' }}>Connector not found.</div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-border-light p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{connector.name}</h1>
                <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
                  Ingestions: {ingestions.length} | Actions: {actions.length} | Integrations: {integrationsCount}
                </p>
              </div>
              <button
                className="px-4 py-2 rounded-lg text-white text-sm font-semibold"
                style={{ backgroundColor: 'var(--brand-purple)' }}
                onClick={() => onViewIntegrations(connector.id)}
              >
                View Integrations
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-border-light p-5">
              <h2 className="text-base font-semibold mb-3">Ingestions</h2>
              {ingestions.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No ingestions configured.</p>
              ) : (
                <div className="space-y-2">
                  {ingestions.map((ingestion) => (
                    <div key={ingestion.group_id} className="rounded-lg border border-border-light p-3">
                      <p className="text-sm font-semibold">{ingestion.group_name || ingestion.group_id}</p>
                      <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Group ID: {ingestion.group_id}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-border-light p-5">
              <h2 className="text-base font-semibold mb-3">Actions</h2>
              {actions.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No actions configured.</p>
              ) : (
                <div className="space-y-2">
                  {actions.map((action) => (
                    <div key={action.group_id} className="rounded-lg border border-border-light p-3">
                      <p className="text-sm font-semibold">{action.group_name || action.group_id}</p>
                      <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Group ID: {action.group_id}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConnectorDetailsView;
