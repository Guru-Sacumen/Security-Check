import React, { createContext, useContext, useState } from 'react';
import Snackbar from './Snackbar';

const SnackbarContext = createContext();

export const useSnackbar = () => {
  const context = useContext(SnackbarContext);
  if (!context) {
    throw new Error('useSnackbar must be used within a SnackbarProvider');
  }
  return context;
};

export const SnackbarProvider = ({ children }) => {
  const [snackbars, setSnackbars] = useState([]);

  const showSnackbar = (message, type = 'info', duration = 3000) => {
    const id = Date.now() + Math.random();
    const newSnackbar = { id, message, type, duration };
    
    setSnackbars(prev => [...prev, newSnackbar]);
  };

  const removeSnackbar = (id) => {
    setSnackbars(prev => prev.filter(snackbar => snackbar.id !== id));
  };

  const showSuccess = (message, duration) => showSnackbar(message, 'success', duration);
  const showError = (message, duration) => showSnackbar(message, 'error', duration);
  const showInfo = (message, duration) => showSnackbar(message, 'info', duration);
  const showWarning = (message, duration) => showSnackbar(message, 'warning', duration);

  return (
    <SnackbarContext.Provider value={{
      showSnackbar,
      showSuccess,
      showError,
      showInfo,
      showWarning,
      removeSnackbar
    }}>
      {children}
      <div className="snackbar-container">
        {snackbars.map(snackbar => (
          <Snackbar
            key={snackbar.id}
            message={snackbar.message}
            type={snackbar.type}
            duration={snackbar.duration}
            onClose={() => removeSnackbar(snackbar.id)}
          />
        ))}
      </div>
    </SnackbarContext.Provider>
  );
};
