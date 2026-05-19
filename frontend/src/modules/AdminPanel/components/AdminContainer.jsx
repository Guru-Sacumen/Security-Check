import React from 'react';
import CommonSnackbar from '../../../common/components/CommonSnackbar';

const AdminContainer = ({ isSuper, children, error, info, success, onClearMessages }) => {
  return (
    <div className={`admin-container ${isSuper ? 'superadmin-theme' : 'admin-theme'}`}>
      <CommonSnackbar 
        open={!!error} 
        message={error} 
        severity="error"
        onClose={onClearMessages}
      />
      <CommonSnackbar 
        open={!!info} 
        message={info} 
        severity="success"
        onClose={onClearMessages}
      />
      <CommonSnackbar 
        open={!!success} 
        message={success} 
        severity="success"
        onClose={onClearMessages}
      />
      {children}
    </div>
  );
};

export default AdminContainer;
