import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Link as LinkIcon, Network } from 'lucide-react';
import { useAuth } from '../../common/hooks/useAuth';
import { useSnackbar } from '../../contexts/SnackbarContext';
import ConnectorsTab from './components/ConnectorsTab';
import ConnectorDetailsView from './components/ConnectorDetailsView';
import IntegrationsTab from './components/IntegrationsTab';
import IntegrationDetailsView from './components/IntegrationDetailsView';
import sacunxtApi from './services/sacunxt.api';
import sacunxtMockApi from './mock/sacunxt.mock';
import {
  mapConnector,
  mapIntegrations,
  buildIntegrationsCountByConnector,
} from './services/sacunxt.mappers';

function resolveTenantId(user) {
  return (
    user?.tenant_id ||
    user?.tenantId ||
    localStorage.getItem('connectx_tenant_id') ||
    ''
  );
}

const SacuNXT = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { showSuccess, showError } = useSnackbar();
  const useMockData = String(import.meta.env.VITE_SACUNXT_USE_MOCK || 'true').toLowerCase() === 'true';
  const dataClient = useMemo(() => (useMockData ? sacunxtMockApi : sacunxtApi), [useMockData]);

  const tenantId = useMemo(() => resolveTenantId(user), [user]);

  const [connectors, setConnectors] = useState([]);
  const [integrations, setIntegrations] = useState([]);

  const [connectorsLoading, setConnectorsLoading] = useState(false);
  const [integrationsLoading, setIntegrationsLoading] = useState(false);

  const [connectorsError, setConnectorsError] = useState('');
  const [integrationsError, setIntegrationsError] = useState('');

  const pathname = location.pathname.replace(/\/+$/, '') || '/sacunxt';
  const isConnectorRoute = pathname === '/sacunxt/connectors' || pathname.startsWith('/sacunxt/connectors/');
  const isConnectorDetailsRoute = /^\/sacunxt\/connectors\/[^/]+$/.test(pathname);
  const isIntegrationDetailsRoute = /^\/sacunxt\/integrations\/[^/]+$/.test(pathname);
  const activeTab = isConnectorRoute ? 'connectors' : 'integrations';

  const connectorId = isConnectorDetailsRoute ? pathname.split('/').pop() : '';
  const integrationId = isIntegrationDetailsRoute ? pathname.split('/').pop() : '';

  const connectorQueryFilter = new URLSearchParams(location.search).get('connector') || 'All';

  const integrationsCountByConnector = useMemo(
    () => buildIntegrationsCountByConnector(integrations),
    [integrations],
  );

  const selectedIntegration = useMemo(
    () => integrations.find((row) => row.id === integrationId),
    [integrationId, integrations],
  );

  const loadConnectors = useCallback(async () => {
    setConnectorsLoading(true);
    setConnectorsError('');

    try {
      const response = await dataClient.listConnectors({ page: 1, limit: 200 });
      const connectorRows = response?.data?.connectors || [];
      setConnectors(connectorRows.map(mapConnector));
    } catch (error) {
      setConnectorsError(error.message || 'Failed to load connectors');
    } finally {
      setConnectorsLoading(false);
    }
  }, [dataClient]);

  const loadIntegrations = useCallback(async () => {
    if (!tenantId) {
      setIntegrations([]);
      setIntegrationsError('Tenant ID unavailable for integration calls.');
      return;
    }

    setIntegrationsLoading(true);
    setIntegrationsError('');

    try {
      const [listResponse, integratedResponse, statusResponse] = await Promise.all([
        dataClient.listTenantIntegrations(tenantId, { page: 1, limit: 500 }),
        dataClient.listIntegratedConnectors(tenantId),
        dataClient.getConnectorStatus(tenantId),
      ]);

      const mapped = mapIntegrations({
        listResponse,
        integratedResponse,
        statusResponse,
      });

      setIntegrations(mapped);
    } catch (error) {
      setIntegrationsError(error.message || 'Failed to load integrations');
    } finally {
      setIntegrationsLoading(false);
    }
  }, [dataClient, tenantId]);

  useEffect(() => {
    loadConnectors();
  }, [loadConnectors]);

  useEffect(() => {
    loadIntegrations();
  }, [loadIntegrations]);

  const handleImportConnector = async (file) => {
    try {
      await dataClient.importConnector(file);
      showSuccess('Connector imported successfully');
      await loadConnectors();
      if (tenantId) {
        await loadIntegrations();
      }
    } catch (error) {
      showError(error.message || 'Connector import failed');
      throw error;
    }
  };

  const handleCreateIntegration = async (payload) => {
    try {
      await dataClient.createIntegration(payload);
      showSuccess('Integration created successfully');
      await loadIntegrations();
    } catch (error) {
      showError(error.message || 'Failed to create integration');
      throw error;
    }
  };

  const handleUpdateIntegration = async (targetId, payload) => {
    if (!tenantId) {
      showError('Tenant ID is required to update integration');
      return;
    }

    try {
      await dataClient.updateIntegration(tenantId, targetId, payload);
      showSuccess('Integration updated successfully');
      await loadIntegrations();
    } catch (error) {
      showError(error.message || 'Failed to update integration');
      throw error;
    }
  };

  const handleDeleteIntegration = async (targetId) => {
    if (!tenantId) {
      showError('Tenant ID is required to delete integration');
      return;
    }

    const shouldDelete = window.confirm('Are you sure you want to delete this integration?');
    if (!shouldDelete) {
      return;
    }

    try {
      await dataClient.deleteIntegration(tenantId, targetId);
      showSuccess('Integration deleted successfully');
      await loadIntegrations();
    } catch (error) {
      showError(error.message || 'Failed to delete integration');
    }
  };

  const handleRunAction = async (targetId, action) => {
    if (!tenantId) {
      showError('Tenant ID is required for control actions');
      return;
    }

    try {
      switch (action) {
        case 'running':
          await dataClient.startIntegration(targetId, tenantId);
          break;
        case 'Paused':
          await dataClient.pauseIntegration(targetId, tenantId);
          break;
        case 'stopped':
          await dataClient.stopIntegration(targetId, tenantId);
          break;
        case 'Terminated':
          await dataClient.killIntegration(targetId, tenantId);
          break;
        case 'Force_Started':
          await dataClient.forceStartIntegration(targetId, tenantId);
          break;
        default:
          break;
      }

      showSuccess(`Integration action applied: ${action}`);
      await loadIntegrations();
    } catch (error) {
      showError(error.message || 'Failed to run integration action');
      throw error;
    }
  };

  const tabs = [
    { key: 'connectors', label: 'Connectors', icon: LinkIcon, to: '/sacunxt/connectors' },
    { key: 'integrations', label: 'Integrations', icon: Network, to: '/sacunxt' },
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-6 bg-bg-page border-b border-border-light">
        <div className="inline-flex rounded-xl bg-white border border-border-light p-1 gap-1">
          {tabs.map((tab) => {
            const isActive = tab.key === activeTab;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => navigate(tab.to)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  isActive ? 'text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
                style={isActive ? { backgroundColor: 'var(--brand-purple)' } : undefined}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div key={pathname} className="animate-slide-up h-full">
        {activeTab === 'connectors' ? (
          isConnectorDetailsRoute ? (
            <ConnectorDetailsView
              dataClient={dataClient}
              connectorId={connectorId}
              connectors={connectors}
              tenantId={tenantId}
              onBack={() => navigate('/sacunxt/connectors')}
              onViewIntegrations={(id) => navigate(`/sacunxt?connector=${id}`)}
            />
          ) : (
            <ConnectorsTab
              connectors={connectors}
              integrationsCountByConnector={integrationsCountByConnector}
              loading={connectorsLoading}
              error={connectorsError}
              onImport={handleImportConnector}
              onOpenConnector={(id) => navigate(`/sacunxt/connectors/${id}`)}
              onOpenIntegrations={(id) => navigate(`/sacunxt?connector=${id}`)}
            />
          )
        ) : isIntegrationDetailsRoute ? (
          <IntegrationDetailsView
            dataClient={dataClient}
            integration={selectedIntegration}
            integrationId={integrationId}
            tenantId={tenantId}
            onBack={() => navigate('/sacunxt')}
            onRunAction={handleRunAction}
          />
        ) : (
          <IntegrationsTab
            integrations={integrations}
            connectors={connectors}
            loading={integrationsLoading}
            error={integrationsError}
            defaultConnectorFilter={connectorQueryFilter}
            onCreateIntegration={handleCreateIntegration}
            onUpdateIntegration={handleUpdateIntegration}
            onDeleteIntegration={handleDeleteIntegration}
            onRunAction={handleRunAction}
            onOpenIntegration={(id) => navigate(`/sacunxt/integrations/${id}`)}
          />
        )}
      </div>
    </div>
  );
};

export default SacuNXT;
