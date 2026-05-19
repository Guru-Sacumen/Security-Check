import React, { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export const ThemeProvider = ({ children }) => {
  // Force light theme only - disable dark theme
  const [theme] = useState('light');

  // Apply light theme to document root
  useEffect(() => {
    const root = document.documentElement;
    
    // Remove existing theme classes
    root.classList.remove('theme-dark', 'theme-light');
    
    // Always use light theme
    root.classList.add('theme-light');
    
    // Save light theme to localStorage
    localStorage.setItem('connectx-theme', 'light');
  }, [theme]);

  // Disabled toggle function - does nothing
  const toggleTheme = () => {
    // Dark theme disabled - always stay light
  };

  const value = {
    theme: 'light',
    toggleTheme,
    isDark: false,
    isLight: true
  };

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export default ThemeContext;
