import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../common/hooks/useAuth';
import adminService from '../../modules/AdminPanel/services/adminService';
import CompanyOverview from '../../modules/AdminPanel/components/CompanyOverview';
import { connectorsSuperadminApi } from '../../modules/Integrationlibrary/services/connectors/superadmin.api';
import { logError } from '../../common/utils/errorHandler';

const AdminOverview = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, verifyAuth } = useAuth();
  
  const [companies, setCompanies] = useState([]);
  const [totalCompanies, setTotalCompanies] = useState(0);
  const [oauthUsers, setOauthUsers] = useState([]);
  const [connectorCatalog, setConnectorCatalog] = useState([]);
  const [accessRequestsStats, setAccessRequestsStats] = useState(null);
  const [restrictedDomainsStats, setRestrictedDomainsStats] = useState(null);
  const [loading, setLoading] = useState(true);

  // Check for token refresh parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const refreshToken = urlParams.get('refresh_token');
    const forceAuth = urlParams.get('force_auth');
    const forceCookieRefresh = urlParams.get('force_cookie_refresh');
    const tokenRefresh = urlParams.get('token_refresh');
    
    if (refreshToken || forceAuth || forceCookieRefresh || tokenRefresh) {
      
      // Force token verification to refresh super admin authentication
      verifyAuth(true);
      
      // Clean up URL parameter
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, [location.search, verifyAuth]);

  // Fetch data for the overview
  useEffect(() => {
    const fetchData = async () => {
      if (!isAuthenticated) return;
      
      try {
        setLoading(true);
        
        // Fetch total companies count
        try {
          const totalCompaniesData = await adminService.getTotalCompanies(user?.superadmin);
          setTotalCompanies(totalCompaniesData.total_companies || 0);
        } catch (totalCompaniesError) {
          logError('AdminOverview.totalCompanies', totalCompaniesError);
          setTotalCompanies(0);
        }

        // const companiesData = await adminService.getCompanies(user?.superadmin);
        // setCompanies(companiesData);

        // Connector catalog not needed for overview - removed to avoid unnecessary API calls
        setConnectorCatalog([]);

        // Fetch access requests stats
        try {
          const accessRequestsData = await adminService.getAccessRequestsStats();
          setAccessRequestsStats(accessRequestsData);
        } catch (accessRequestsError) {
          logError('AdminOverview.accessRequestsData', accessRequestsError);
          setAccessRequestsStats({ total: 0 });
        }

        // Fetch restricted domains stats
        try {
          const restrictedDomainsData = await adminService.getRestrictedDomainsStats();
          setRestrictedDomainsStats(restrictedDomainsData);
        } catch (restrictedDomainsError) {
          logError('Error fetching restricted domains stats:', restrictedDomainsError);
          setRestrictedDomainsStats({ total: 0 });
        }

        // OAuth users endpoint doesn't exist - set empty array
        setOauthUsers([]);
        
      } catch (error) {
        logError('AdminOverview.fetchData', error);
        setCompanies([]);
        setTotalCompanies(0);
        setOauthUsers([]);
        setConnectorCatalog([]);
        setAccessRequestsStats({ total: 0 });
        setRestrictedDomainsStats({ total: 0 });
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [isAuthenticated]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50/30 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-brand-purple border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <h2 className="text-2xl font-semibold text-gray-700 mb-2">Loading Dashboard...</h2>
          <p className="text-gray-500">Preparing your overview</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50/30 p-4 md:p-8">
      {/* Modern Header Section */}
      <div className="mb-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-3">
              {/* <div className="w-1 h-8 bg-gradient-to-b from-brand-purple to-brand-blue rounded-full"></div> */}
              <h1 className="text-2xl font-bold  bg-clip-text ">
                Superadmin Overview
              </h1>
            </div>
            <p className="text-gray-500 text-base max-w-2xl leading-relaxed">
              Manage your enterprise ecosystem with comprehensive insights into companies, connectors, and system performance.
            </p>
          </div>
        </div>
      </div>

      <CompanyOverview 
        companies={companies}
        totalCompanies={totalCompanies}
        oauthUsers={oauthUsers}
        connectorCatalog={connectorCatalog}
        accessRequestsStats={accessRequestsStats}
        restrictedDomainsStats={restrictedDomainsStats}
        onToggleCompanyForm={() => navigate('/admin/companies')}
        setActiveTab={() => navigate('/admin/companies')}
        isSuper={user?.superadmin}
      />
    </div>
  );
};

export default AdminOverview;
