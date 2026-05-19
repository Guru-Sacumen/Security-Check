import React, { createContext, useContext, useState, useEffect } from 'react';
import apiClient from '../common/services/apiClient';
import { logError } from '../common/utils/errorHandler';
import { useAuth } from '../common/hooks/useAuth';

const ModuleVisibilityContext = createContext();

export const useModuleVisibility = () => {
  const context = useContext(ModuleVisibilityContext);
  if (!context) {
    throw new Error('useModuleVisibility must be used within a ModuleVisibilityProvider');
  }
  return context;
};

export const ModuleVisibilityProvider = ({ children }) => {
  const [visibleModules, setVisibleModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { user, isAuthenticated } = useAuth();
  const [lastUserId, setLastUserId] = useState(null);

  const fetchModuleVisibility = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // If not authenticated, don't fetch
      if (!isAuthenticated || !user) {
        setVisibleModules([]);
        return;
      }
      
      // If user is superadmin, they see all modules - no need to call the endpoint
      if (user.superadmin) {
        setVisibleModules(['pre-built', 'lab-validation', 'agentic-monitor', 'automated-testing', 'sacunxt', 'support', 'ai-chat']);
        return;
      }
      
      // For regular users and admins, get their tenant's module visibility
      const response = await apiClient.get('/modules/visible');
      const data = response.data;
      
      setVisibleModules(data.visible_modules || []);
    } catch (err) {
      logError('ModuleVisibility.fetchModuleVisibility', err);
      setError(err);
      // Default to all modules visible on error
      setVisibleModules(['pre-built', 'lab-validation', 'agentic-monitor', 'automated-testing', 'sacunxt', 'support', 'ai-chat']);
    } finally {
      setLoading(false);
    }
  };

  const fetchModuleVisibilityWithUser = async (userData) => {
    try {
      setLoading(true);
      setError(null);
      
      // If user is superadmin, they see all modules - no need to call the endpoint
      if (userData.superadmin) {
        setVisibleModules(['pre-built', 'lab-validation', 'agentic-monitor', 'automated-testing', 'sacunxt', 'support', 'ai-chat']);
        return;
      }
      
      // For regular users and admins, get their tenant's module visibility
      const response = await apiClient.get('/modules/visible');
      const data = response.data;
      
      setVisibleModules(data.visible_modules || []);
    } catch (err) {
      logError('ModuleVisibility.fetchModuleVisibilityWithUser', err);
      setError(err);
      // Default to all modules visible on error
      setVisibleModules(['pre-built', 'lab-validation', 'agentic-monitor', 'automated-testing', 'sacunxt', 'support', 'ai-chat']);
    } finally {
      setLoading(false);
    }
  };

  // Listen for auth changes
  useEffect(() => {
    // Only fetch if we have a user and it's different from the last user we fetched for
    if (isAuthenticated && user && user.id !== lastUserId) {
      setLastUserId(user.id);
      fetchModuleVisibility();
    } else if (!isAuthenticated && lastUserId) {
      // User logged out
      setLastUserId(null);
      setVisibleModules([]);
      setLoading(false);
    }
  }, [isAuthenticated, user, lastUserId]);

  // Also listen for custom login events
  useEffect(() => {
    const handleLoginEvent = (event) => {      
      // Longer delay to ensure auth state is updated
      setTimeout(() => {
        
        // Force fetch with the event user data if auth state hasn't updated yet
        if (!isAuthenticated || !user) {
          fetchModuleVisibilityWithUser(event.detail);
        } else {
          fetchModuleVisibility();
        }
      }, 300); // Reduced delay for faster module visibility
    };

    // Add event listener
    window.addEventListener('userLoggedIn', handleLoginEvent);
    
    return () => {
      window.removeEventListener('userLoggedIn', handleLoginEvent);
    };
  }, [isAuthenticated, user]);

  const isModuleVisible = (moduleId) => {
    return visibleModules.includes(moduleId);
  };

  const refetchVisibility = () => {
    setLastUserId(null); // Reset to force refetch
    fetchModuleVisibility();
  };

  const value = {
    visibleModules,
    loading,
    error,
    isModuleVisible,
    refetchVisibility,
  };

  return (
    <ModuleVisibilityContext.Provider value={value}>
      {children}
    </ModuleVisibilityContext.Provider>
  );
};
