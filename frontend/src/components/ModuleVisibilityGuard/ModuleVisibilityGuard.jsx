import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useModuleVisibility } from '../../contexts/ModuleVisibilityContext';
import { useAuth } from '../../common/hooks/useAuth';

const ModuleVisibilityGuard = ({ moduleId, children }) => {
  const { user } = useAuth();
  const location = useLocation();
  
  let isModuleVisible, loading;
  
  try {
    const context = useModuleVisibility();
    isModuleVisible = context.isModuleVisible;
    loading = context.loading;
  } catch (error) {
    // If context is not available, allow access (this shouldn't happen in normal flow)
    return children;
  }

  // Show loading spinner while checking module visibility
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bg-page)' }}>
        <div className="text-center">
          <div className="w-12 h-12 border-4 rounded-full animate-spin mx-auto mb-4" style={{ borderColor: 'var(--brand-primary)', borderTopColor: 'transparent' }}></div>
          <p style={{ color: 'var(--text-muted)' }} className="font-medium">Checking access...</p>
        </div>
      </div>
    );
  }

  // Super admins have access to all modules
  if (user?.superadmin) {
    return children;
  }

  // If module is not visible, redirect to overview with a message
  if (!isModuleVisible(moduleId)) {
    // Store the attempted access in sessionStorage for the overview page to show a message
    const moduleNames = {
      'pre-built': 'Pre-built Connectors',
      'lab-validation': 'Labs',
      'agentic-monitor': 'AI Monitoring',
      'automated-testing': 'AI Testing',
      'sacunxt': 'SacuNXT',
      'support': 'Support'
    };
    
    const moduleName = moduleNames[moduleId] || 'this module';
    sessionStorage.setItem('moduleAccessDenied', `Access to ${moduleName} is not available for your organization.`);
    
    return <Navigate to="/overview" replace state={{ from: location }} />;
  }

  // If module is visible, render the children
  return children;
};

export default ModuleVisibilityGuard;
