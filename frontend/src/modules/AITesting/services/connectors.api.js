import apiClient from '@services/apiClient';

export const automatedTestingApi = {
  getDashboard: async () => {
    const response = await apiClient.get('/testing/dashboard');
    return response.data;
  },

  getConnectorSummaries: async () => {
    const response = await apiClient.get('/testing/connectors');
    return response.data;
  },

  listExecutions: async (page = 1, limit = 20) => {
    const response = await apiClient.get('/testing/executions', { page, limit });
    return response.data;
  },

  getExecutionDetail: async (executionId) => {
    const response = await apiClient.get(`/testing/executions/${executionId}`);
    return response.data;
  },

  triggerTest: async (connectorId, executionType = 'functional') => {
    const response = await apiClient.post('/testing/run', {
      connector_id: connectorId,
      execution_type: executionType,
    });
    return response.data;
  },

  // Platform management endpoints
  getPlatforms: async () => {
    const response = await apiClient.get('/testing/platforms');
    return response.data;
  },

  getConnectorTestcaseResults: async (connectorId, connectionName) => {
    const response = await apiClient.get('/testing/connector-testcase-results', {
      params: {
        connector_id: connectorId,
        connection_name: connectionName,
      },
    });
    return response.data;
  },
};
