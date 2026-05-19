import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Grid,
  User,
  Users,
  Settings,
  FileText,
  LogOut,
  Store,
  Headphones,
  MessageSquare,
  ClipboardList,
  Shield,
  FlaskConical,
  Zap
} from "lucide-react";
import { useAuth } from "../../common/hooks/useAuth";

const AdminSideNav = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout, user } = useAuth();
  
  // Check if user is impersonating - if so, treat as regular admin
  const isImpersonating = user?.is_impersonating || user?.impersonated_by;
  const isSuperAdmin = user?.superadmin && !isImpersonating;

  const menuItems = [
    ...(isSuperAdmin
      ? [
          {
            label: "Superadmin Console",
            items: [
              {
                id: "overview",
                label: "Overview",
                icon: Grid,
                route: "/admin/overview",
              },
              {
                id: "companies",
                label: "Companies",
                icon: User,
                route: "/admin/companies",
              },
              {
                id: "marketplace",
                label: "Marketplace",
                icon: Store,
                route: "/admin/marketplace",
              },
              {
                id: "lab",
                label: "Lab",
                icon: FlaskConical,
                route: "/admin/lab",
              },
              {
                id: "access-requests",
                label: "Requests",
                icon: ClipboardList,
                route: "/admin/access-requests",
              },
              {
                id: "domains",
                label: "Domain Management",
                icon: Shield,
                route: "/admin/domains",
              },
              {
                id: "user-management",
                label: "User Management",
                icon: Users,
                route: "/admin/user-management",
              },
              { id: 'support', label: 'Support', icon: Headphones, route: '/admin/support' },
              { id: 'chat-usage', label: 'AI Chat Usage', icon: Zap, route: '/admin/chat-usage' },
      ],
          },
        ]
      : [
          {
            label: "Admin Console",
            items: [
              {
                id: "company",
                label: "My Company",
                icon: User,
                route: "/admin/company",
              },
            ],
          },
        ]),
  ];

  const bottomMenuItems = [
    { id: "logout", label: "Logout", icon: LogOut, route: "/logout" },
  ];

  const isActive = (route) => {
    return location.pathname === route;
  };

  const handleNavClick = async (route) => {
    if (route === "/logout") {
      // Handle logout logic
      await logout();
      // Manually navigate to login after logout completes
      navigate("/login");
    } else {
      navigate(route);
    }
  };

  return (
    <aside className="w-[240px] flex-shrink-0 flex flex-col z-100 border-r border-[#E5E7EB] bg-[#F8F9FC] text-[#111827]">
      <div className="px-6 py-7 flex items-center tracking-[-0.5px] border-b border-[#EEF0F4]">
        <img 
          src="/assets/connectx-logo-black.png" 
          alt="Connect" 
          className="h-8 w-auto object-contain"
        />
      </div>

      <nav className="flex-1 py-3 flex flex-col gap-1 overflow-y-auto">
        {menuItems.map((section, sectionIndex) => (
          <div key={sectionIndex}>
            <div className="text-[11px] uppercase tracking-[1.2px] font-semibold px-6 mb-2 mt-3 text-[#9CA3AF]">
              {section.label}
            </div>
            {section.items.map((item) => {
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
      </nav>

      <div className="mt-auto py-3 border-t border-[#EEF0F4]">
        <div className="text-[11px] uppercase tracking-[1.2px] font-semibold px-6 mb-2 text-[#9CA3AF]">
          Account
        </div>
        {bottomMenuItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.route);
          return (
            <div
              key={item.id}
              className={`mx-3 px-3 py-2.5 cursor-pointer flex items-center gap-3 text-sm font-medium rounded-[1.25rem] transition-all duration-200 ${
                active ? 'bg-[#4c44e41a] text-[#4c44e4] font-semibold border border-[#4c44e433]' : ''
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

      {/* Powered by */}
      <div className="px-6 py-4 text-center border-t border-[#EEF0F4]">
        <p className="text-xs text-[#9CA3AF]">Powered by</p>
        <p className="text-sm font-bold text-[#374151] font-inter">Sacumen</p>
      </div>
    </aside>
  );
};

export default AdminSideNav;
