import apiClient from "@services/apiClient";
import { connectorsEndpoints } from "./endpoints";

export const connectorsUserApi = {
  getPurchasedConnectors: async (tenantId) => {
    const response = await apiClient.get(connectorsEndpoints.tenantPurchased(tenantId));
    return response.data;
  },

  refreshConnector: async (tenantId, connectorId) => {
    const response = await apiClient.post(connectorsEndpoints.tenantConnectorRefresh(tenantId, connectorId));
    return response.data;
  },

  getMarketplaceConnectors: async (tenantId, params = {}) => {
    const response = await apiClient.get(connectorsEndpoints.tenantMarketplace(tenantId), params);
    return response.data;
  },

  getConnectorStats: async (tenantId) => {
    const response = await apiClient.get(connectorsEndpoints.tenantStats(tenantId));
    return response.data;
  },

  getConnectorCategories: async () => {
    const response = await apiClient.get(connectorsEndpoints.categories());
    return response.data;
  },

  getConnectorUsecases: async (connectorId) => {
    const response = await apiClient.get(connectorsEndpoints.usecases(connectorId));
    return response.data;
  },
  
  getConnectorGuide: async (connectorId) => {
    const response = await apiClient.get(connectorsEndpoints.guide(connectorId));
    return response.data;
  },

  getConnectorJson: async (connectorId) => {
    const response = await apiClient.get(connectorsEndpoints.json(connectorId));
    return response.data;
  },

  requestConnector: async (tenantId, payload, file = null) => {
    // Always use FormData since backend expects Form parameters
    const formData = new FormData();
    formData.append('connector_id', payload.connector_id);
    formData.append('selected_ingestion', JSON.stringify(payload.selected_ingestion || []));
    formData.append('selected_action', JSON.stringify(payload.selected_action || []));
    formData.append('custom_ingestion_text', payload.custom_ingestion_text || '');
    formData.append('custom_action_text', payload.custom_action_text || '');
    formData.append('needs_guidance', String(payload.needs_guidance || false));
    formData.append('additional_use_cases', payload.additional_use_cases || '');
    if (file) {
      formData.append('uploaded_document', file);
    }
    const response = await apiClient.post(connectorsEndpoints.tenantRequests(tenantId), formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },

  getTenantRequests: async (tenantId) => {
    const response = await apiClient.get(connectorsEndpoints.tenantRequests(tenantId));
    return response.data;
  },

  getRecommendedConnectors: async (tenantId) => {
    const response = await apiClient.get(connectorsEndpoints.tenantRecommended(tenantId));
    return response.data;
  },
};
