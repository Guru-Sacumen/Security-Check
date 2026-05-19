import axios from 'axios';
import { normalizeApiOrigin } from "../../../common/utils/apiUtils.js";

// Configure axios to include cookies for authentication
const apiClient = axios.create({
  baseURL: normalizeApiOrigin(),
  withCredentials: true, // This includes cookies in requests
  headers: {
    'Content-Type': 'application/json',
  },
});

export const labValidationApi = {

  getSandboxes: async (page = 1, limit = 10) => {
    const response = await apiClient.get(
      `/lab/sandbox?page=${page}&limit=${limit}`
    );
    return response.data;
  },

  getSandbox: async (sandboxId) => {
    const response = await apiClient.get(
      `/lab/sandbox/${sandboxId}`
    );
    return response.data;
  },

  createSandbox: async (sandboxData) => {
    const response = await apiClient.post(
      '/lab/sandbox',
      sandboxData
    );
    return response.data;
  },

  terminateSandbox: async (sandboxId, reason) => {
    const response = await apiClient.post(
      `/lab/sandbox/${sandboxId}/terminate`,
      {},
      { params: { reason } }
    );
    return response.data;
  },

  getCredentialLink: async (sandboxId) => {
    const response = await apiClient.post(
      `/lab/sandbox/${sandboxId}/credential-link`,
      {}
    );
    return response.data;
  },

  accessCredentials: async (token) => {
    const response = await apiClient.get(
      `/lab/credentials/${token}`
    );
    return response.data;
  },

  // name filter + pagination support
  getSystems: async ({ page = 1, limit = 10, name = '', category = '' } = {}) => {
    const params = new URLSearchParams({ page, limit });
    if (name)     params.append('name', name);
    if (category) params.append('category', category);

    const response = await apiClient.get(
      `/lab/systems?${params.toString()}`
    );
    return response.data;
  },

  getDashboardSummary: async () => {
    const response = await apiClient.get(
      '/lab/dashboard/summary'
    );
    return response.data;
  },

  getSystemCategories: async () => {
    const response = await apiClient.get(
      '/lab/systems/categories'
    );
    return response.data;
  },

  // Used by RequestAccessModal — system-specific sandbox request
  requestAccess: async (requestData) => {
    const response = await apiClient.post(
      '/lab/sandbox',
      requestData
    );
    return response.data;
  },

  // Used by ProvisionSandboxModal — general sandbox provision
  provisionSandbox: async (sandboxData) => {
    const response = await apiClient.post(
      '/lab/sandbox',
      sandboxData
    );
    return response.data;
  },

  requestDataGeneration: async (sandboxId, notes = '') => {
    const response = await apiClient.post(
      `/lab/sandbox/${sandboxId}/request-data-generation`,
      { notes }
    );
    return response.data;
  },

  getAccessDetails: async (sandboxId) => {
    const response = await apiClient.get(
      `/lab/sandbox/${sandboxId}/access-details`
    );
    return response.data;
  },

  getSandboxEndpoints: async (sandboxId) => {
    const response = await apiClient.get(
      `/lab/sandbox/${sandboxId}/endpoints`
    );
    return response.data;
  },

  modifyEndpoints: async (sandboxId, payload = {}) => {
    const response = await apiClient.post(
      `/lab/sandbox/${sandboxId}/modify-endpoints`,
      typeof payload === 'string' ? { notes: payload } : payload
    );
    return response.data;
  },

  updateSandboxEndpoints: async (sandboxId, endpoints) => {
    const response = await apiClient.put(
      `/lab/sandbox/${sandboxId}/endpoints`,
      { endpoints }
    );
    return response.data;
  },

  getDefaultEndpoints: async (category) => {
    const response = await apiClient.get(
      `/lab/systems/endpoints?category=${category}`
    );
    return response.data;
  },

  requestCredentials: async (sandboxId, systemName) => {
    const response = await apiClient.post(
      `/lab/sandbox/${sandboxId}/request-credentials`,
      {}
    );
    return response.data;
  },
};

export default labValidationApi;