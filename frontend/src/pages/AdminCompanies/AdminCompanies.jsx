import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../common/hooks/useAuth';
import AdminUsersModular from '../../modules/AdminPanel/AdminUsersModular';
 
const AdminCompanies = () => {
  const location = useLocation();
  const { verifyAuth, isAuthenticated, user } = useAuth();
  const hasVerifiedRef = useRef(false);
  
  // Check for URL parameters that might trigger authentication refresh
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const refreshToken = urlParams.get('refresh_token');
    const forceAuth = urlParams.get('force_auth');
    const forceCookieRefresh = urlParams.get('force_cookie_refresh');
    const tokenRefresh = urlParams.get('token_refresh');
    
    // Only force verification if we have URL parameters indicating exit impersonation
    if (refreshToken || forceAuth || forceCookieRefresh || tokenRefresh) {
      verifyAuth(true);
      hasVerifiedRef.current = true;
      
      // Clean up URL parameter
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, [location.search, verifyAuth]);
  
  // Monitor authentication state changes, but only verify once if needed
  useEffect(() => {
    if (isAuthenticated && user && !hasVerifiedRef.current) {
      
      // Only force verification if user is still showing impersonation flags AND we haven't verified yet
      if (user.is_impersonating || user.impersonated_by || user.tenant_id) {
        verifyAuth(true);
        hasVerifiedRef.current = true;
      }
    }
  }, [isAuthenticated, user, verifyAuth]);
  
  // Reset verification flag when component unmounts or location changes
  useEffect(() => {
    hasVerifiedRef.current = false;
  }, [location]);
  
  return (
    <div className="p-4">
      {/* <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2 tracking-[-0.5px]">Companies Management</h1>
        <p className="text-text-muted text-lg font-medium max-w-4xl">
          Manage all registered companies, their users, and system configurations.
        </p>
      </div> */}
      
      {/* Render the companies component without tabs */}
      <AdminUsersModular showOnlyCompanies={true} />
    </div>
  );
};

export default AdminCompanies;
