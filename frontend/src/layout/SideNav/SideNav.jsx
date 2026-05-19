import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  Grid, 
  Box, 
  Activity, 
  DollarSign, 
  MessageSquare, 
  User, 
  Settings, 
  FileText, 
  LogOut, 
  LayoutDashboard,
  Building2,
  Network
} from 'lucide-react';
import { useAuth } from '../../common/hooks/useAuth';
import { useModuleVisibility } from '../../contexts/ModuleVisibilityContext';

const SideNav = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  const { isModuleVisible, loading: modulesLoading } = useModuleVisibility();
  const logoUrl = '/assets/connectx-logo-black.png';

  const normalizedRole = String(user?.role || '').trim().toLocaleLowerCase();
  const isAdmin = normalizedRole === 'admin';

  const allMenuItems = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, route: '/overview', moduleId: null },
    { id: 'connectors', label: 'Pre-Built Connectors', icon: Grid, route: '/integration-library', moduleId: 'pre-built' },
    { id: 'lab', label: 'Labs', icon: Box, route: '/lab-validation', moduleId: 'lab-validation' },
    { id: 'monitor', label: 'AI Monitoring', icon: DollarSign, route: '/agentic-monitor', moduleId: 'agentic-monitor' },
    { id: 'testing', label: 'AI Testing', icon: Activity, route: '/automated-testing', moduleId: 'automated-testing' },
    { id: 'sacunxt', label: 'SacuNXT', icon: Network, route: '/sacunxt', moduleId: 'sacunxt' },
    { id: 'support', label: 'Support', icon: MessageSquare, route: '/support', moduleId: 'support' },
  ];

  // Filter menu items based on module visibility
  const filteredMenuItems = allMenuItems.filter(item => {
    // Always show overview (dashboard) and items without moduleId
    if (!item.moduleId) return true;
    
    // For super admins, show all modules in admin context
    if (user?.superadmin) return true;
    
    // For regular users, check module visibility
    return isModuleVisible(item.moduleId);
  });

  let baseMenuItems = filteredMenuItems;

  if (isAdmin) {
    baseMenuItems.push(
          { type: 'divider' },
          { type: 'label', label: 'Organization' },
          { id: 'my-company', label: 'My Company', icon: Building2, route: '/users' }
        );
  }

  const menuItems = [
    {
      label: 'Main',
      items: baseMenuItems
    }
  ];

  const bottomMenuItems = [
    // { id: 'settings', label: 'Settings', icon: Settings, route: '/settings' },
    // { id: 'profile', label: 'Profile', icon: User, route: '/profile' },
  ];

  const getDisplayName = () => {
    const rawName = user?.name || user?.full_name || user?.username || user?.email;
    return rawName || 'User';
  };

  const displayName = getDisplayName();
  const roleLabel = user?.job_title || user?.designation || user?.role || 'Member';
  const userInitial = displayName.charAt(0).toUpperCase();

  const isActive = (route) => {
    return location.pathname === route || location.pathname.startsWith(route + '/');
  };

  const handleNavClick = async (route) => {
    if (route === '/logout') {
      // Handle logout logic
      await logout();
      navigate('/login');
      return;
    }
    navigate(route);
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <aside className="app-sidebar w-[256px] flex-shrink-0 flex flex-col">
      {/* Logo */}
      <div className="h-20 px-6 flex items-center border-b sidebar-divider">
        <img
          src={logoUrl}
          alt="ConnectX"
          className="h-8 w-auto object-contain"
          loading="eager"
        />
      </div>

      <nav className="flex-1 py-3 flex flex-col gap-1">
        {menuItems.map((section, sectionIndex) => (
          <div key={sectionIndex}>
            <div className="text-[11px] uppercase tracking-[1.2px] font-semibold px-6 mb-2 mt-3 text-[#9CA3AF]">
              {section.label}
            </div>
            {section.items.map((item, itemIndex) => {
              if (item.type === 'divider') {
                return (
                  <div key={`divider-${itemIndex}`} className="mx-3 my-2 border-t border-[#E5E7EB]"></div>
                );
              }
              
              if (item.type === 'label') {
                return (
                  <div key={`label-${itemIndex}`} className="text-[11px] uppercase tracking-[1.2px] font-semibold px-6 py-2 text-[#9CA3AF]">
                    {item.label}
                  </div>
                );
              }
              
              if (!item.route) {
                return null;
              }
              
              const Icon = item.icon;
              const active = isActive(item.route);
              return (
                <div
                  key={item.id}
                  className={`mx-3 px-3 py-2.5 cursor-pointer flex items-center gap-3 text-sm font-medium rounded-[1.25rem] transition-all duration-200 ${
                    active
                      ? 'bg-[#4c44e41a] text-[#4c44e4] font-semibold border border-[#4c44e433]'
                      : 'hover:bg-[#EEF2FF]'
                  }`}
                  onClick={() => handleNavClick(item.route)}
                >
                  <Icon 
                    className={`w-5 h-5 stroke-2 fill-none flex-shrink-0 ${active ? 'text-[#4c44e4]' : 'text-[#6B7280]'}`} 
                  />
                  <span className="font-inter">{item.label}</span>
                </div>
              );
            })}
          </div>
        ))}
        <div className="mt-auto py-3 border-t border-[#EEF0F4]">
          {bottomMenuItems.length > 0 && (<>
            <div className="text-[11px] uppercase tracking-[1.2px] font-semibold px-6 mb-2 text-[#9CA3AF]">
              Account
            </div>
            {bottomMenuItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.route);
              return (
                <div
                  key={item.id}
                  className={`ml-3 sidebar-nav-item mx-1 px-3 py-2.5 cursor-pointer flex items-center gap-3 text-sm font-medium rounded-[1.25rem] transition-all duration-200 ${
                    active ? 'bg-[#4c44e41a] text-[#4c44e4] font-semibold border border-[#4c44e433]' : ''
                  }`}
                  onClick={() => handleNavClick(item.route)}
                >
                  <Icon className={`w-5 h-5 stroke-2 fill-none flex-shrink-0 ${active ? 'text-[#4c44e4]' : 'text-[#6B7280]'}`} />
                  <span className="font-inter">{item.label}</span>
                </div>
              );
            })}
        </>
      )}
        <div className="sidebar-user-area sidebar-user-area-inline ml-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="sidebar-user-initial">{userInitial}</div>
            <div>
              <p className="sidebar-user-name">{displayName}</p>
              <p className="sidebar-user-role">{roleLabel}</p>
            </div>
          </div>
          <button type="button" onClick={handleSignOut} className="sidebar-signout-btn ml-1">
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
        </div>
      {/* </nav> */}

      </nav>
    </aside>
  );
};

export default SideNav;
