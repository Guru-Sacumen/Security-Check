import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../common/hooks/useAuth';
import { Snackbar, Alert } from '@mui/material';
import adminService from '../../modules/AdminPanel/services/adminService';
import TenantDetailView from '../../modules/AdminPanel/components/TenantDetailView';
import { useAdminData } from '../../modules/AdminPanel/hooks/useAdminData';
import { logError, copyToClipboard } from '../../common/utils/errorHandler';

const Users = () => {
  const { user } = useAuth();
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentTenant, setCurrentTenant] = useState('');
  const [error, setError] = useState(null);
  const [detailTab, setDetailTab] = useState('admin');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });

  // Use the admin data hook for pagination functionality
  const {
    users,
    usersPagination,
    fetchUsersList,
    fetchAdminUsersList,
    token,
  } = useAdminData();

  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  const closeSnackbar = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };

  // Get current tenant from user context or default to user's tenant
  useEffect(() => {
    if (user) {
      const TENANT_ID = import.meta.env.VITE_TENANT_ID || '';
      const tenantFromStorage = localStorage.getItem('connectx_tenant_id') || '';
      const tenantId = user.tenant_id || user.tenantId || user.tenant || tenantFromStorage || TENANT_ID;
      setCurrentTenant(tenantId);
    }
  }, [user]);

  // Fetch tenant details and users
  const fetchTenantData = async () => {
    if (!currentTenant) return;
    
    try {
      setLoading(true);
      setError(null);
      
      // Fetch users with pagination (first page)
      await fetchUsersList(currentTenant, 1, 10);
      
      // Fetch actual company details from API
      const companyData = await adminService.getCompanyDetails(currentTenant);
      setSelectedCompany(companyData);
    } catch (err) {
      logError('Users.fetchTenantData', err);
      setError(err.message || 'Failed to load tenant data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentTenant) {
      fetchTenantData();
    }
  }, [currentTenant, fetchUsersList]);

  const handleRefreshTenantData = () => {
    fetchTenantData();
  };

  const handleCopyTenantId = async () => {
    if (currentTenant) {
      await copyToClipboard(currentTenant, 'Users.handleCopyTenantId');
    }
  };

  const handleDetailTabChange = (newValue) => {
    // Ensure newValue is a string
    const tabValue = typeof newValue === 'string' ? newValue : String(newValue);
    setDetailTab(tabValue);
    // Don't reset tenantLoading on tab change - let it stay false after initial load
  };

  const isImpersonating = user?.is_impersonating || user?.impersonated_by || 
                          (JSON.parse(localStorage.getItem('userData') || '{}').is_impersonating) ||
                          (JSON.parse(localStorage.getItem('userData') || '{}').impersonated_by);
  const isSuper = user?.superadmin && !isImpersonating;

  const handleUsersUpdate = (updatedUsers) => {
    // The useAdminData hook manages users state internally
    // We just need to refresh the data to get the latest
    fetchTenantData();
  };

  if (loading && !selectedCompany) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-500">Loading company details...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="text-red-500 mb-4">⚠️</div>
          <p className="text-red-600 mb-4">{error}</p>
          <button 
            onClick={fetchTenantData}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!selectedCompany) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-gray-500">No company details available</p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-auto">
      <TenantDetailView
        selectedCompany={selectedCompany}
        isSuper={isSuper}
        detailTab={detailTab}
        users={users}
        usersPagination={usersPagination}
        fetchUsersList={fetchUsersList}
        fetchAdminUsersList={fetchAdminUsersList}
        token={token}
        adminUser={user}
        connectorLoading={false}
        tenantLoading={loading}
        lastRefreshedAt={new Date().toISOString()}
        companyNameDraft={selectedCompany?.name || ''}
        onBackToCompanies={() => {}}
        onBackToLanding={() => {}}
        onRefreshTenantData={handleRefreshTenantData}
        onCopyTenantId={handleCopyTenantId}
        onDetailTabChange={handleDetailTabChange}
        onCompanyNameDraftChange={(value) => {}}
        onSaveName={() => {}}
        onDeleteCompany={() => {}}
        onRemoveAdmin={() => {}}
        onUsersUpdate={handleUsersUpdate}
        onConnectorsUpdate={() => {}}
        onShowSuccess={showSnackbar}
        onShowError={(message) => showSnackbar(message, 'error')}
        currentTenant={currentTenant}
        catalogById={new Map()}
        // Connector management props (minimal implementation for super admin)
        purchasedCatalog={[]}
        marketplaceCatalog={[]}
        filteredPurchasedCatalog={[]}
        filteredMarketplaceCatalog={[]}
        selectedMarketConns={new Set()}
        selectedPurchasedConns={new Set()}
        connectorRequests={[]}
        filteredConnectorRequests={[]}
        connectorBusy={false}
        requestBusyId=""
        connectorSubTab="installed"
        connectorSearch=""
        connectorTypeFilter="ALL"
        connectorSort="asc"
        connectorDensity="cozy"
        notificationSearch=""
        notificationStatusFilter="ALL"
        notificationSort="newest"
        connectorTypeOptions={["ALL", "API", "DATABASE", "FILE", "STREAMING"]}
        canManageConnectors={user?.superadmin}
        onConnectorSubTabChange={() => {}}
        onConnectorSearchChange={() => {}}
        onConnectorTypeFilterChange={() => {}}
        onConnectorSortChange={() => {}}
        onConnectorDensityChange={() => {}}
        onNotificationSearchChange={() => {}}
        onNotificationStatusFilterChange={() => {}}
        onNotificationSortChange={() => {}}
        onToggleMarketplaceSelection={() => {}}
        onTogglePurchasedSelection={() => {}}
        onSelectAllFilteredMarketplace={() => {}}
        onSelectAllFilteredPrebuilt={() => {}}
        onClearMarketplaceSelection={() => {}}
        onClearPrebuiltSelection={() => {}}
        onPurchaseSelectedConnectors={() => {}}
        onMoveSelectedToMarketplace={() => {}}
        onConnectorRequestDecision={() => {}}
        onToggleRequestSelection={() => {}}
        onSelectAllPendingRequests={() => {}}
        selectedRequestIds={new Set()}
        onClearSelectedRequests={() => {}}
        onBulkConnectorRequestDecision={() => {}}
      />
      
      {/* Snackbar for notifications */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert 
          onClose={closeSnackbar} 
          severity={snackbar.severity}
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </div>
  );
};

export default Users;
