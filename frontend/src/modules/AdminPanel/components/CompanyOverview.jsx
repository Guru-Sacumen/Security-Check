import React from 'react';
import { Card, CardContent, Typography, Grid, Avatar, Box, Chip } from '@mui/material';
import {
  Business as BusinessIcon,
  ElectricalServices as ElectricalServicesIcon,
  ArrowUpward as ArrowUpIcon,
  Add as AddIcon,
  Visibility as VisibilityIcon,
  PendingActions as PendingIcon,
  Block as BlockIcon,
  Security as SecurityIcon,
  SupportAgent as SupportIcon,
  Science as LabIcon,
  Domain as DomainIcon,
  HowToReg as ApproveIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';

const CompanyOverview = ({ companies, totalCompanies, oauthUsers, connectorCatalog, accessRequestsStats, restrictedDomainsStats, onToggleCompanyForm, setActiveTab, isSuper }) => {
  const navigate = useNavigate();
  const stats = [
    {
      title: 'Total Companies',
      value: totalCompanies || 0,
      icon: BusinessIcon,
      color: 'from-purple-500 to-purple-700',
      description: 'Active enterprises'
    },
    {
      title: 'Pending Requests',
      value: accessRequestsStats?.total || 0,
      icon: ApproveIcon,
      color: 'from-amber-500 to-amber-700',
      description: 'Access requests awaiting approval'
    },
    {
      title: 'Available Connectors',
      value: connectorCatalog?.length || 0,
      icon: ElectricalServicesIcon,
      color: 'from-blue-500 to-blue-700',
      description: 'Integration options'
    },
    {
      title: 'Restricted Domains',
      value: restrictedDomainsStats?.total || 0,
      icon: BlockIcon,
      color: 'from-red-500 to-red-700',
      description: 'Blocked email domains'
    }
  ];

  return (
    <Box sx={{ width: '100%' }}>
      {/* Stats Grid */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {stats.map((stat, index) => (
          <Grid item xs={12} sm={6} md={3} key={index}>
            <Card 
              sx={{ 
                height: '100%',
                background: 'white',
                border: '1px solid #e5e7eb',
                borderRadius: '16px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)',
                transition: 'all 0.3s ease',
                cursor: 'pointer',
                '&:hover': {
                  transform: 'translateY(-4px)',
                  boxShadow: '0 10px 25px rgba(0,0,0,0.1), 0 4px 10px rgba(0,0,0,0.04)'
                }
              }}
            >
              <CardContent sx={{ p: 3 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
                  <Box sx={{ 
                    width: 56, 
                    height: 56, 
                    borderRadius: '14px',
                    background: `linear-gradient(135deg, ${stat.color.split(' ')[0].replace('from-', '#').replace('-500', '')} 0%, ${stat.color.split(' ')[1].replace('to-', '#').replace('-700', '')} 100%)`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white'
                  }}>
                    <stat.icon sx={{ fontSize: 28 }} />
                  </Box>
                  
                  {/* Icon Badge */}
                  <Box sx={{ 
                    width: 40,
                    height: 40,
                    borderRadius: '10px',
                    backgroundColor: '#f3f4f6',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    {stat.title === 'Total Companies' ? (
                      <BusinessIcon sx={{ fontSize: 20, color: '#8b5cf6' }} />
                    ) : stat.title === 'Pending Requests' ? (
                      <ApproveIcon sx={{ fontSize: 20, color: '#f59e0b' }} />
                    ) : stat.title === 'Restricted Domains' ? (
                      <BlockIcon sx={{ fontSize: 20, color: '#ef4444' }} />
                    ) : stat.title === 'Available Connectors' ? (
                      <ElectricalServicesIcon sx={{ fontSize: 20, color: '#3b82f6' }} />
                    ) : (
                      <BusinessIcon sx={{ fontSize: 20, color: '#8b5cf6' }} />
                    )}
                  </Box>
                </Box>
                
                <Typography variant="h4" fontWeight={700} sx={{ mb: 1, color: '#1f2937' }}>
                  {stat.value}
                </Typography>
                <Typography variant="body1" fontWeight={600} sx={{ mb: 0.5, color: '#6b7280' }}>
                  {stat.title}
                </Typography>
                <Typography variant="body2" sx={{ color: '#9ca3af' }}>
                  {stat.description}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Quick Actions Section */}
      <Card sx={{ 
        background: 'white',
        border: '1px solid #e5e7eb',
        borderRadius: '16px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1), 0 1px 2px rgba(0,0,0,0.06)'
      }}>
        <CardContent sx={{ p: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 4 }}>
            <Box>
              <Typography variant="h6" fontWeight={700} sx={{ color: '#1f2937', mb: 1 }}>
                Quick Actions
              </Typography>
              <Typography variant="body2" sx={{ color: '#6b7280' }}>
                Manage your admin tasks efficiently
              </Typography>
            </Box>
            <Chip 
              label={`${totalCompanies || 0} Total Companies`}
              variant="outlined"
              size="small"
              sx={{ 
                borderColor: '#e5e7eb',
                color: '#6b7280',
                fontWeight: 500
              }}
            />
          </Box>
          
          {/* Primary Actions */}
          <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle2" fontWeight={600} sx={{ color: '#374151', mb: 2 }}>
              Company Management
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
              <button
                onClick={() => setActiveTab && setActiveTab("companies")}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 hover:border-gray-300 transition-all duration-200 shadow-sm"
              >
                <VisibilityIcon sx={{ fontSize: 16 }} />
                View All Companies
              </button>
            </Box>
          </Box>

          {/* Secondary Actions */}
          <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle2" fontWeight={600} sx={{ color: '#374151', mb: 2 }}>
              System Administration
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 3 }}>
              <button
                onClick={() => navigate('/admin/access-requests')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-700 text-sm font-medium rounded-md hover:bg-amber-100 hover:border-amber-300 transition-all duration-200 shadow-sm"
              >
                <PendingIcon sx={{ fontSize: 16 }} />
                Access Requests
                {accessRequestsStats?.total > 0 && (
                  <Chip 
                    label={accessRequestsStats.total}
                    size="small"
                    sx={{ 
                      backgroundColor: '#f59e0b',
                      color: 'white',
                      fontWeight: 600,
                      fontSize: '0.7rem',
                      height: '18px',
                      minWidth: '18px'
                    }}
                  />
                )}
              </button>
              
              <button
                onClick={() => navigate('/admin/domains')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 text-sm font-medium rounded-md hover:bg-red-100 hover:border-red-300 transition-all duration-200 shadow-sm"
              >
                <DomainIcon sx={{ fontSize: 16 }} />
                Domain Management
                {restrictedDomainsStats?.total > 0 && (
                  <Chip 
                    label={restrictedDomainsStats.total}
                    size="small"
                    sx={{ 
                      backgroundColor: '#ef4444',
                      color: 'white',
                      fontWeight: 600,
                      fontSize: '0.7rem',
                      height: '18px',
                      minWidth: '18px'
                    }}
                  />
                )}
              </button>
              
              <button
                onClick={() => navigate('/admin/marketplace')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 text-sm font-medium rounded-md hover:bg-blue-100 hover:border-blue-300 transition-all duration-200 shadow-sm"
              >
                <ElectricalServicesIcon sx={{ fontSize: 16 }} />
                Connector Marketplace
              </button>
            </Box>
          </Box>

          {/* Tertiary Actions */}
          <Box>
            <Typography variant="subtitle2" fontWeight={600} sx={{ color: '#374151', mb: 2 }}>
              Support & Labs
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <button
                onClick={() => navigate('/admin/support')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 border border-green-200 text-green-700 text-sm font-medium rounded-md hover:bg-green-100 hover:border-green-300 transition-all duration-200 shadow-sm"
              >
                <SupportIcon sx={{ fontSize: 16 }} />
                Support Portal
              </button>
              
              <button
                onClick={() => navigate('/admin/lab')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 border border-purple-200 text-purple-700 text-sm font-medium rounded-md hover:bg-purple-100 hover:border-purple-300 transition-all duration-200 shadow-sm"
              >
                <LabIcon sx={{ fontSize: 16 }} />
                Lab Management
              </button>
            </Box>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
};

export default CompanyOverview;
