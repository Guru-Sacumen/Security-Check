import axios from 'axios';
import { normalizeApiOrigin } from '../utils/apiUtils.js';

const API_BASE_URL = `${normalizeApiOrigin()}`;

// Create axios instance with cookie-based authentication
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Enable sending cookies with requests
});

// Handle response errors
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Session expired or invalid, clear all auth data including impersonation
      localStorage.removeItem('connectx_user');
      localStorage.removeItem('connectx_tenant_id');
      localStorage.removeItem('connectx_token');
      localStorage.removeItem('authToken');
      localStorage.removeItem('userData'); // Clear impersonation state
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const userService = {
  // Get current user details
  getCurrentUser: async () => {
    try {
      const response = await apiClient.get('/users/me');
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Update current user details
  updateCurrentUser: async (userData) => {
    try {
      const response = await apiClient.patch('/me', userData);
      return response.data;
    } catch (error) {
      throw error;
    }
  },

  // Change password
  changePassword: async (passwordData) => {
    try {
      const response = await apiClient.patch('/me/password', passwordData);
      return response.data;
    } catch (error) {
      throw error;
    }
  }
};

export default userService;
