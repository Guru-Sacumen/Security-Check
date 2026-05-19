import React from 'react';
import { Outlet } from 'react-router-dom';
import Header from './Header/Header';
import SideNav from './SideNav/SideNav';
import { ChatWidget } from '../modules/Chat';
import { useModuleVisibility } from '../contexts/ModuleVisibilityContext';

const MainLayout = () => {
  const { isModuleVisible } = useModuleVisibility();

  return (
    <div className="app-shell flex h-screen overflow-hidden bg-bg-page">
      <SideNav />
      <main className="app-main flex flex-1 flex-col relative min-w-0 bg-bg-page">
        <Header />
        <Outlet />
      </main>
      {isModuleVisible('ai-chat') && <ChatWidget />}
    </div>
  );
};

export default MainLayout;
