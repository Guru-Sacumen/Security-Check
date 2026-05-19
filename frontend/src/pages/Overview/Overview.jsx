import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../common/hooks/useAuth';
import { useModuleVisibility } from '../../contexts/ModuleVisibilityContext';
import { Navigate } from 'react-router-dom';
import { getConnectorStats, getOverviewData } from './services/overviewService';
import { motion } from 'framer-motion';
import './Overview.css';
import { 
  Plug,
  FlaskConical,
  Radar,
  Microscope,
  LifeBuoy,
  Network,
  AlertTriangle,
  ArrowRight,
  XCircle
} from 'lucide-react';
import { logError } from '../../common/utils/errorHandler';

const Overview = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [overviewData, setOverviewData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState(null);

  // Module visibility filtering
  const { isModuleVisible, loading: moduleLoading, refetchVisibility } = useModuleVisibility();

  // Check for access denied message on mount
  useEffect(() => {
    const message = sessionStorage.getItem('moduleAccessDenied');
    if (message) {
      setAccessDeniedMessage(message);
      sessionStorage.removeItem('moduleAccessDenied');
      // Clear the message after 15 seconds (increased from 5 seconds)
      setTimeout(() => setAccessDeniedMessage(null), 15000);
    }
  }, []);

  // Debug: Add manual trigger for testing
  useEffect(() => {
    // Add global function for debugging
    window.debugModuleVisibility = () => {
      refetchVisibility();
    };
    return () => {
      delete window.debugModuleVisibility;
    };
  }, [refetchVisibility]);

  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  // Redirect only true superadmin sessions (not impersonated tenant sessions)
  const isSuperadmin = !isImpersonating && (user?.superadmin === true || user?.superadmin === 'true');
  const profileName =
    user?.name ||
    user?.full_name ||
    user?.username ||
    user?.email ||
    'User';

  useEffect(() => {
    const fetchOverviewData = async () => {
      try {
        setLoading(true);
        try {
          const connectorData = await getConnectorStats();
          setOverviewData((prev) => ({
            ...(prev || {}),
            connectors: connectorData,
          }));
        } catch (connectorErr) {
          logError('Overview.connectorData', connectorErr);
        }

        const data = await getOverviewData();
        setOverviewData((prev) => ({
          ...(prev || {}),
          ...data,
          connectors: data?.connectors ?? prev?.connectors ?? null,
        }));
      } catch (err) {
        logError('Overview.fetchOverviewData', err);
        setError('Failed to load dashboard data');
      } finally {
        setLoading(false);
      }
    };

    fetchOverviewData();
  }, []);

  const monitoringAlerts =
    Number(overviewData?.monitoring?.total_connectors) ||
    Number(overviewData?.monitoring?.connectors_monitored) ||
    0;
  const testingResults =
    Number(overviewData?.testing?.failed_tests) ||
    Number(overviewData?.connectors?.failed) ||
    0;
  const testingConnectorsCount = Array.isArray(overviewData?.testingConnectors)
    ? overviewData.testingConnectors.length
    : Number(overviewData?.testingConnectors?.total_connectors) ||
      Number(overviewData?.testingConnectors?.total) ||
      Number(overviewData?.testingConnectors?.count) ||
      0;

  useEffect(() => {
    if (!Array.isArray(overviewData?.testingConnectors)) return;
    const testingCacheKey = 'aitesting_cache_v1';
    try {
      const cachedRaw = localStorage.getItem(testingCacheKey);
      const cached = cachedRaw ? JSON.parse(cachedRaw) : {};
      localStorage.setItem(
        testingCacheKey,
        JSON.stringify({
          ...(cached || {}),
          connectors: overviewData.testingConnectors,
        })
      );
    } catch {
      localStorage.setItem(
        testingCacheKey,
        JSON.stringify({ connectors: overviewData.testingConnectors })
      );
    }
  }, [overviewData?.testingConnectors]);

  // Count up animation hook
  const useCountUp = (end, duration = 1400) => {
    const [count, setCount] = useState(0);
    useEffect(() => {
      let startTime;
      let animationFrame;
      const animate = (timestamp) => {
        if (!startTime) startTime = timestamp;
        const progress = Math.min((timestamp - startTime) / duration, 1);
        setCount(Math.floor(progress * end));
        if (progress < 1) {
          animationFrame = requestAnimationFrame(animate);
        }
      };
      animationFrame = requestAnimationFrame(animate);
      return () => cancelAnimationFrame(animationFrame);
    }, [end, duration]);
    return count;
  };

  const StatNumber = ({ value }) => {
    const count = useCountUp(value, 1400);
    return <span>{count}</span>;
  };

  // Health stats for hero section
  const healthStats = [
    { 
      icon: Plug, 
      label: 'Total Connectors', 
      value: Number(overviewData?.connectors?.total_purchased) || 0, 
      color: 'text-blue-500' 
    },
    { 
      icon: FlaskConical, 
      label: 'Active Labs', 
      value: Number(overviewData?.labs?.active_labs) || 0, 
      color: 'text-green-500' 
    },
    { 
      icon: AlertTriangle, 
      label: 'Monitored Connectors', 
      value: monitoringAlerts, 
      color: monitoringAlerts > 0 ? 'text-orange-500' : 'text-green-500' 
    },
    { 
      icon: XCircle, 
      label: 'Connectors Failed', 
      value: testingResults, 
      color: 'text-red-500' 
    }
  ];

  const services = [
    {
      icon: Plug,
      title: 'Pre-Built Connectors',
      link: '/integration-library',
      gradient: 'from-[hsl(210,100%,50%)] to-[hsl(190,90%,50%)]',
      bgGlow: 'hsl(210 100% 50% / 0.08)',
      stats: [
        { label: 'Active Connectors', value: Number(overviewData?.connectors?.total_purchased) || 0 },
        { label: 'In Progress', value: Number(overviewData?.connectors?.in_progress) || 0 }
      ],
      description: 'Manage your integration connectors',
      alert: false
    },
    {
      icon: FlaskConical,
      title: 'Labs',
      link: '/lab-validation',
      gradient: 'from-[hsl(152,60%,42%)] to-[hsl(170,70%,45%)]',
      bgGlow: 'hsl(152 60% 42% / 0.08)',
      stats: [
        { label: 'Active Labs', value: Number(overviewData?.labs?.active_labs) || 0 },
        { label: 'Available', value: Number(overviewData?.labs?.total_labs) || 0 }
      ],
      description: 'Virtual & live sandbox environments',
      alert: false
    },
    {
      icon: Radar,
      title: 'AI Monitoring',
      link: '/agentic-monitor',
      gradient: 'from-[hsl(258,89%,66%)] to-[hsl(243,75%,58%)]',
      bgGlow: 'hsl(258 89% 66% / 0.08)',
      stats: [
        { label: 'Connectors Monitored', value: monitoringAlerts },
        { label: 'Health Status', value: `${Number(overviewData?.monitoring?.health_percentage) || 0}` }
      ],
      alert: (Number(overviewData?.monitoring?.warning) || 0) + (Number(overviewData?.monitoring?.broken) || 0) > 0,
      alertCount: (Number(overviewData?.monitoring?.warning) || 0) + (Number(overviewData?.monitoring?.broken) || 0),
      description: 'Real-time API drift detection & self-healing'
    },
    {
      icon: Microscope,
      title: 'AI Testing',
      link: '/automated-testing',
      gradient: 'from-[hsl(38,92%,50%)] to-[hsl(25,95%,55%)]',
      bgGlow: 'hsl(38 92% 50% / 0.08)',
      stats: [
        { label: 'Total Connectors', value: testingConnectorsCount },
        { label: 'Failed', value: Number(overviewData?.testing?.failed_tests) || 0 }
      ],
      description: 'Automated connector testing & self-healing',
      alert: false
    },
    {
      icon: LifeBuoy,
      title: 'Support',
      link: '/support',
      gradient: 'from-[hsl(340,80%,55%)] to-[hsl(0,72%,50%)]',
      bgGlow: 'hsl(340 80% 55% / 0.08)',
      stats: [
        { label: 'Open Tickets', value: Number(overviewData?.support?.open_tickets) || 0 },
        { label: 'Total Tickets', value: Number(overviewData?.support?.total_tickets || overviewData?.support?.length) || 0 }
      ],
      description: 'Tickets & support',
      alert: false
    },
    {
      icon: Network,
      title: 'SacuNXT',
      link: '/sacunxt',
      gradient: 'from-[hsl(280,84%,67%)] to-[hsl(260,75%,60%)]',
      bgGlow: 'hsl(280 84% 67% / 0.08)',
      stats: [
        { label: 'Active Services', value: Number(overviewData?.sacunxt?.active_services) || 0 },
        { label: 'Total Services', value: Number(overviewData?.sacunxt?.total_services) || 0 }
      ],
      description: 'Advanced networking services',
      alert: false
    }
  ];

  // Map services to their module IDs
  const serviceModuleMap = {
    'Pre-Built Connectors': 'pre-built',
    'Labs': 'lab-validation',
    'AI Monitoring': 'agentic-monitor',
    'AI Testing': 'automated-testing',
    'Support': 'support',
    'SacuNXT': 'sacunxt'
  };

  // Filter services based on module visibility
  const visibleServices = services.filter(service => {
    const moduleId = serviceModuleMap[service.title];
    
    // If no module ID mapping, show the service (fallback)
    if (!moduleId) return true;
    
    // Super admins see all modules
    if (user?.superadmin) return true;
    
    // Check if module is visible
    return isModuleVisible(moduleId);
  });

  return (
    <div className="overview-page pt-4 px-8 pb-8 overflow-y-auto space-y-8" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 64px)' }}>
      {/* Access Denied Message - Top of Page */}
      {accessDeniedMessage && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <div>
                <p className="font-medium">{accessDeniedMessage}</p>
                <p className="text-sm mt-1 opacity-90">Contact your administrator if you need access to additional services.</p>
              </div>
            </div>
            <button
              onClick={() => setAccessDeniedMessage(null)}
              className="text-amber-600 hover:text-amber-800 transition-colors p-1 rounded hover:bg-amber-100"
            >
              <XCircle className="w-5 h-5" />
            </button>
          </div>
        </motion.div>
      )}
      
      <motion.div 
        initial={{ opacity: 0, y: 30 }} 
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-2xl border border-[#dcd7e5]/60 p-6 lg:p-8 text-slate-900"
        style={{ background: '#4c44e40f' }}
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-bl from-[#f1edfb]/50 to-transparent rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
        <div className="relative z-10 space-y-2">
          <h1 className="overview-welcome-title">
            Welcome back, <span className="overview-welcome-name">{profileName}</span>
          </h1>
          <p className="overview-welcome-subtext">
            <span>End-to-End Connector Testing Platform —</span>
            <span className="overview-welcome-subline">Build, test, monitor, and manage all your connectors.</span>
          </p>
          {loading && (
            <p className="text-xs mt-2 text-muted-foreground">
              Fetching latest dashboard metrics...
            </p>
          )}
          {error && (
            <p className="text-xs mt-2 text-red-500">
              {error}
            </p>
          )}
        </div>

        {/* Health stats row */}
        <div className="relative z-10 mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {healthStats.map((stat, i) => (
            <motion.div 
              key={stat.label}
              initial={{ opacity: 0, y: 15 }} 
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.06, duration: 0.5 }}
              className="backdrop-blur-sm rounded-xl border border-border/50 p-3 flex items-center gap-3"
              style={{ backgroundColor: '#FAFAFACC' }}
            >
              <div className={`${stat.color} opacity-80`}>
                <stat.icon className="w-4 h-4" />
              </div>
              <div>
                <p className="text-lg font-bold leading-tight">
                  <StatNumber value={stat.value} />
                </p>
                <p className="text-[10px] text-muted-foreground leading-tight">{stat.label}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </motion.div>

      {/* Service Cards */}
      <div>
        <motion.h2 
          initial={{ opacity: 0 }} 
          animate={{ opacity: 1 }} 
          transition={{ delay: 0.4 }}
          className="font-display text-lg font-semibold mb-4 flex items-center gap-2"
        >
          Your Services
        </motion.h2>
        
        {/* Show loading state while checking module visibility */}
        {moduleLoading && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map(i => (
              <div key={i} className="bg-card border border-border/60 rounded-2xl p-5">
                <div className="animate-pulse">
                  <div className="w-8 h-8 bg-muted rounded-lg mb-3"></div>
                  <div className="h-6 bg-muted rounded mb-2"></div>
                  <div className="h-4 bg-muted rounded w-3/4"></div>
                </div>
              </div>
            ))}
          </div>
        )}
        
        {/* Show visible services when loaded */}
        {!moduleLoading && visibleServices.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleServices.map(({ icon: Icon, title, link, gradient, bgGlow, stats, alert, alertCount, description }, i) => (
            <motion.button 
              key={title}
              initial={{ opacity: 0, y: 24 }} 
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ y: -6, scale: 1.02, boxShadow: `0 20px 40px -12px ${bgGlow}` }}
              whileTap={{ scale: 0.98 }}
              onClick={() => navigate(link)}
              className="relative overflow-hidden bg-card border border-border/60 rounded-2xl p-5 text-left group transition-all duration-300"
            >
              <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${gradient} opacity-80 group-hover:opacity-100 transition-opacity`} />

              <motion.div 
                className={`w-11 h-11 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center mb-4 shadow-lg`}
                whileHover={{ rotate: [0, -8, 8, 0], scale: 1.15 }} 
                transition={{ duration: 0.5 }}
              >
                <Icon className="w-5 h-5 text-card" />
              </motion.div>

              <p className="font-display font-bold text-sm mb-1">{title}</p>
              <p className="text-[11px] text-muted-foreground mb-4 leading-relaxed">{description}</p>

              <div className="grid grid-cols-2 gap-3">
                {stats.map((stat, si) => (
                  <div key={si}>
                    <p className="text-xl font-bold tracking-tight">
                      <StatNumber value={stat.value} />
                    </p>
                    <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">{stat.label}</p>
                  </div>
                ))}
              </div>

              {alert && alertCount > 0 && (
                <div className="mt-3 flex items-center gap-1 text-[10px] text-orange-500 font-semibold bg-orange-500/10 px-2 py-1 rounded-full w-fit">
                  <AlertTriangle className="w-3 h-3 animate-pulse" /> {alertCount} Active Alert{alertCount > 1 ? 's' : ''}
                </div>
              )}

              <div className="mt-4 flex items-center gap-1 text-primary text-xs font-medium opacity-0 group-hover:opacity-100 transition-all duration-300">
                <span>View Details</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-300" />
              </div>
            </motion.button>
          ))}
          </div>
        )}
        
        {/* Show empty state when no services are visible */}
        {!moduleLoading && visibleServices.length === 0 && (
          <div className="text-center py-12">
            <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
              <XCircle className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold mb-2">No services available</h3>
            <p className="text-muted-foreground">Your organization doesn't have access to any services yet.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Overview;
