import { useState, useEffect, useRef } from 'react';
import apiClient from '../services/apiClient';
import { normalizeApiOrigin } from '../utils/apiUtils';
import { clearAllAuthData, getCurrentUser } from '../utils/authUtils';
import { logWarning } from '../utils/errorHandler';
import tokenRefreshService from '../services/tokenRefreshService';

// Module-level flag to prevent multiple verification calls across all hook instances
let isVerifyingGlobal = false;
let lastVerificationTime = 0;
const VERIFICATION_COOLDOWN = 5000; // 5 seconds cooldown between verifications

export const useAuth = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const hasVerified = useRef(false);
  const tokenRefreshListenerRef = useRef(null);

  // Function to clear authentication data and disable impersonation
  const clearAuth = () => {
    // Stop token refresh service
    tokenRefreshService.stop();
    
    // Remove token refresh listener
    if (tokenRefreshListenerRef.current) {
      tokenRefreshListenerRef.current();
      tokenRefreshListenerRef.current = null;
    }
    
    // Use comprehensive utility function for clearing all auth data
    clearAllAuthData();
    
    setIsAuthenticated(false);
    setUser(null);
    hasVerified.current = false; // Reset verification flag to allow re-checking
  };

  // Function to verify authentication with backend
  const verifyAuth = async (force = false) => {
    const now = Date.now();
    
    // Prevent multiple simultaneous verification calls (module-level check)
    if (isVerifyingGlobal) {
      return false;
    }
    
    // Prevent too frequent verification calls unless forced
    if (!force && (now - lastVerificationTime) < VERIFICATION_COOLDOWN) {
      return true; // Assume still valid within cooldown
    }
    
    isVerifyingGlobal = true;
    lastVerificationTime = now;
    
    try {
      const response = await apiClient.get('/users/me');
      const userData = response.data;
      
      setIsAuthenticated(true);
      setUser(userData);
      // Store user data in localStorage for quick access
      localStorage.setItem('connectx_user', JSON.stringify(userData));
      
      // Check if user was impersonating and is now superadmin (token refresh scenario)
      const currentUser = getCurrentUser();
      if (currentUser?.is_impersonating && userData.role === 'super_admin') {
        // Clear impersonation state since we're now superadmin
        localStorage.removeItem('userData');
      }
      
      return true;
    } catch (error) {
      // Clear auth data if verification fails (401 or other errors)
      clearAuth();
      return false;
    } finally {
      isVerifyingGlobal = false;
    }
  };

  useEffect(() => {
    // Prevent multiple verifications from the same hook instance
    if (hasVerified.current) {
      return;
    }
    
    // Initialize token refresh service
    tokenRefreshService.initialize();
    
    // Check if user data exists using utility function
    const storedUser = getCurrentUser();
    
    if (storedUser) {
      setUser(storedUser);
      setIsAuthenticated(true);
      setLoading(false);
      
      // Mark as verified to prevent re-verification on re-renders
      hasVerified.current = true;
      
      // Start token refresh service if not already started
      tokenRefreshService.start();
      
      // Add token refresh event listener
      tokenRefreshListenerRef.current = tokenRefreshService.addListener((event, data) => {
        switch (event) {
          case 'token-refreshed':
            // Access token refreshed successfully
            break;
          case 'refresh-warning':
            // Refresh token expiring soon
            break;
          case 'refresh-failed':
            // Token refresh failed
            break;
          case 'force-logout':
            clearAuth();
            break;
          default:
            break;
        }
      });
      
      // Verify with backend to ensure session is still valid
      verifyAuth(true); // Force verification to check session validity
    } else {
      // No stored user - set loading to false immediately
      setLoading(false);
      hasVerified.current = true; // Mark as verified
    }
    
    // Cleanup on unmount
    return () => {
      if (tokenRefreshListenerRef.current) {
        tokenRefreshListenerRef.current();
        tokenRefreshListenerRef.current = null;
      }
    };
  }, []);

  const login = async (token, userData) => {
    // Token is null for cookie-based auth, userData contains user info
    // Store user data in localStorage (no token needed)
    localStorage.setItem('connectx_user', JSON.stringify(userData));
    if (userData.tenant_id) {
      localStorage.setItem('connectx_tenant_id', userData.tenant_id);
    }
    
    // Fetch connector count from public/stat endpoint
    try {
      const statsResponse = await fetch(`${normalizeApiOrigin()}/public/stats`);
      if (statsResponse.ok) {
        const statsData = await statsResponse.json();
        localStorage.setItem('connector_count', JSON.stringify(statsData.connectors || 0));
      }
    } catch (error) {
      // If fetching fails, set default value
      localStorage.setItem('connector_count', JSON.stringify(0));
    }
    
    // Add small delay to ensure state is stable before navigation
    await new Promise(resolve => setTimeout(resolve, 100));
    
    setIsAuthenticated(true);
    setUser(userData);
    
    // Start token refresh service
    tokenRefreshService.start();
    
    // Add token refresh event listener
    tokenRefreshListenerRef.current = tokenRefreshService.addListener((event, data) => {
      switch (event) {
        case 'token-refreshed':
          // Access token refreshed successfully
          break;
        case 'refresh-warning':
          // Refresh token expiring soon
          break;
        case 'refresh-failed':
          // Token refresh failed
          break;
        case 'force-logout':
          clearAuth();
          break;
        default:
          break;
      }
    });
  };

  const logout = async () => {
    try {
      // Check if user is impersonating before logout
      const currentUser = getCurrentUser();
      const isImpersonating = currentUser?.is_impersonating || currentUser?.impersonated_by;
      
      if (isImpersonating) {
      }
      
      // CRITICAL: Always use same hostname as current page for cookies to work
      const logoutUrl = normalizeApiOrigin() + '/auth/logout';

      const response = await fetch(logoutUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      
      if (!response.ok) {
        throw new Error('Failed to logout');
      }
      
    } catch (error) {
      // Logout request failed, continue with local cleanup
    }
    
    // Use comprehensive clearAuth function
    clearAuth();
    
    // Redirect to login page
    window.location.href = '/login';
  };

  const logoutAllDevices = async () => {
    try {
      const logoutAllUrl = normalizeApiOrigin() + '/auth/logout-all';

      const response = await fetch(logoutAllUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      
      if (!response.ok) {
        throw new Error('Failed to logout from all devices');
      }
      
    } catch (error) {
      logWarning('Logout all devices request failed, performing local cleanup:', error);
    }
    
    // Use comprehensive clearAuth function
    clearAuth();
    
    // Redirect to login page
    window.location.href = '/login';
  };

  return {
    isAuthenticated,
    user,
    loading,
    login,
    logout,
    logoutAllDevices,
    verifyAuth,
  };
};
