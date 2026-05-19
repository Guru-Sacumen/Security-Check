/**
 * Authentication utility functions for comprehensive token management
 */

import { logError } from "./errorHandler";

/**
 * Comprehensive token clearing function
 * Clears all authentication-related data from localStorage and sessionStorage
 */
export const clearAllAuthData = () => {
  // Comprehensive list of all possible auth-related localStorage keys
  const authKeys = [
    'connectx_user',
    'connectx_tenant_id', 
    'authToken',
    'connectx_token',
    'userData',
    'aitesting_cache_v1',
    'aimonitoring_cache_v1',
    'google_request_info',
    'reset_token',
    'forgot_password_email',
    'google_oauth_state'
  ];
  
  // Clear each auth key if it exists
  authKeys.forEach(key => {
    localStorage.removeItem(key);
  });
  
  // Also clear sessionStorage for OAuth state and other session data
  const sessionKeys = [
    'google_oauth_state',
    'oauth_state',
    'impersonation_state'
  ];
  
  sessionKeys.forEach(key => {
    sessionStorage.removeItem(key);
  });
  
};

/**
 * Check if any auth data exists
 * @returns {boolean} True if auth data exists
 */
export const hasAuthData = () => {
  const authKeys = [
    'connectx_user',
    'connectx_tenant_id', 
    'authToken',
    'connectx_token',
    'userData'
  ];
  
  return authKeys.some(key => localStorage.getItem(key) !== null);
};

/**
 * Get current user data from localStorage
 * @returns {Object|null} Parsed user data or null
 */
export const getCurrentUser = () => {
  try {
    const userData = localStorage.getItem('connectx_user');
    return userData ? JSON.parse(userData) : null;
  } catch (error) {
    logError('Error parsing user data:', error);
    return null;
  }
};

/**
 * Check if user is currently impersonating
 * @returns {boolean} True if user is impersonating
 */
export const isImpersonating = () => {
  const user = getCurrentUser();
  return !!(user?.is_impersonating || user?.impersonated_by);
};
