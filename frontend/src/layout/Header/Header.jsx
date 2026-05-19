import React, { useState, useEffect } from 'react';
import { Shield, ArrowLeft, User } from 'lucide-react';
import { getFrontendUrl } from '@/common/utils/apiUtils.js';
import { useAuth } from '../../common/hooks/useAuth.js';
import { clearAllAuthData } from '../../common/utils/authUtils.js';
// import ThemeToggle from '../../components/ThemeToggle';
import NotificationBell from '../../components/Notifications/NotificationBell';
import UserProfilePopup from '../../components/UserProfilePopup/UserProfilePopup';
import { normalizeApiOrigin } from '../../common/utils/apiUtils.js';

const Header = () => {
  const { user, verifyAuth } = useAuth();
  const [isProfilePopupOpen, setIsProfilePopupOpen] = useState(false);
  
  // Check if user is impersonating (Super Admin acting as tenant admin)
  // Check multiple sources for impersonation state
  const userData = JSON.parse(localStorage.getItem('userData') || '{}');
  const isImpersonating = user?.is_impersonating || user?.impersonated_by || userData.is_impersonating || userData.impersonated_by || false;
  const tenantName = user?.tenant_name || userData.tenant_name || '';
  

  
  const handleExitImpersonation = async () => {
    try {
      const exitUrl = `${normalizeApiOrigin()}/superadmin/impersonate/exit`;
      
      const response = await fetch(exitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      });
      
      if (!response.ok) {
        if (response.status === 401) {
          // Token expired or invalid - clear everything and force login
          clearAllAuthData();
          window.location.href = '/login';
          return;
        }
        throw new Error('Failed to exit impersonation');
      }
      
      const result = await response.json();
      
      // CRITICAL: Remove old impersonation tokens completely
      // The backend has set a new superadmin cookie, so we must NOT keep old bearer tokens
      // Use comprehensive clearing but preserve essential data for impersonation exit
      const essentialKeys = ['connectx_user', 'userData']; // Preserve these temporarily
      const tempData = {};
      essentialKeys.forEach(key => {
        const value = localStorage.getItem(key);
        if (value) tempData[key] = value;
      });
      
      clearAllAuthData();
      
      // Restore essential data temporarily
      Object.entries(tempData).forEach(([key, value]) => {
        localStorage.setItem(key, value);
      });
      
      // Update user data to reflect superadmin context
      const userData = {
        ...JSON.parse(localStorage.getItem('userData') || '{}'),
        tenant_id: null,
        tenant_name: '',
        role: 'super_admin',
        is_impersonating: false,
        impersonated_by: null,
        token_tenant_id: null,
      };
      localStorage.setItem('userData', JSON.stringify(userData));

      // CRITICAL: Refresh user context from backend to get updated user data
      // This ensures the header and popup show correct superadmin info
      await verifyAuth(true); // Force verification to get fresh user data
      
      // Update connectx_user with superadmin context for immediate UI updates
      const currentUserData = JSON.parse(localStorage.getItem('connectx_user') || '{}');
      const updatedConnectxUser = {
        ...currentUserData,
        tenant_id: null,
        tenant_name: '',
        role: 'super_admin',
        is_impersonating: false,
        impersonated_by: null,
        token_tenant_id: null,
      };
      localStorage.setItem('connectx_user', JSON.stringify(updatedConnectxUser));
      
      // Redirect to admin dashboard
      window.location.href = getFrontendUrl('/admin/companies');
    } catch (error) {
      // Fallback: clear impersonation state and redirect
      clearAllAuthData();
      
      // Force refresh user context even on error
      await verifyAuth(true);
      
      window.location.href = getFrontendUrl('/admin/companies');
    }
  };
  
  // Extract user information from different possible field names
  const getUserName = (user) => {
    if (!user) return 'Global Superadmin';
    return user.name || user.full_name || user.username || user.email || 'User';
  };
  
  const getUserRole = (user) => {
    if (!user) return 'super_admin';
    return user.role || (user.superadmin ? 'super_admin' : 'admin');
  };
  
  // Fallback user data if auth user is not available
  const currentUser = user || {
    name: 'Global Superadmin',
    role: 'super_admin',
    initials: 'GS'
  };

  // Use dynamic user data
  const userName = getUserName(user);
  const userRole = getUserRole(user);

  return (
    <header className="h-20 flex-shrink-0 flex items-center justify-between px-8 sticky top-0 z-50 gap-6 border-b" style={{ backgroundColor: 'rgba(250, 250, 250, 0.9)', borderBottom: '1px solid rgba(17, 24, 39, 0.14)' }}>
      {/* Super Admin Impersonation Indicator */}
      {isImpersonating && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 shadow-sm">
          <Shield className="w-4 h-4 text-amber-600" />
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-amber-800">Viewing as: {tenantName}</span>
            <span className="text-xs text-amber-600">Super Admin Mode</span>
          </div>
          <button
            onClick={handleExitImpersonation}
            className="flex items-center gap-1 bg-amber-600 text-white px-3 py-1 rounded-md text-xs font-medium hover:bg-amber-700 transition-colors"
            title="Return to Super Admin"
          >
            <ArrowLeft className="w-3 h-3" />
            Exit
          </button>
        </div>
      )}
      
      <div className="flex-1"></div>
      
      <div className="flex items-center gap-6 flex-shrink-0">
        {/* Theme Toggle */}
        {/* <ThemeToggle /> */}
        
        {/* Notification Bell */}
        <NotificationBell />
        
        {/* User Profile */}
        <div 
          className="flex items-center gap-2 cursor-pointer p-2 rounded-xl transition-all hover:bg-brand-hover whitespace-nowrap"
          onClick={() => setIsProfilePopupOpen(true)}
          title={`${userName} (${userRole})`}
        >
          <User className="w-5 h-5 text-text-main" />
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-text-muted">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>
      </div>
      
      <UserProfilePopup 
        isOpen={isProfilePopupOpen} 
        onClose={() => setIsProfilePopupOpen(false)} 
      />
    </header>
  );
};

export default Header;
