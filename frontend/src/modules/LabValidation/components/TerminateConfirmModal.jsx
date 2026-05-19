import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';

const TerminateConfirmModal = ({ title, titleColor, message, onConfirm, onCancel }) => {
  const { theme } = useTheme();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const modalStyles = {
    overlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    },
    modal: {
      background: theme === 'dark' ? '#1a1f2e' : 'white',
      borderRadius: '12px',
      padding: '24px',
      width: '100%',
      maxWidth: '400px',
      position: 'relative',
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      marginBottom: '16px',
    },
    icon: {
      color: titleColor || '#ef4444',
    },
    title: {
      fontSize: '18px',
      fontWeight: '600',
      color: titleColor || (theme === 'dark' ? '#ffffff' : '#0f172a'),
      margin: 0,
    },
    message: {
      fontSize: '14px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      marginBottom: '16px',
      lineHeight: '1.5',
    },
    label: {
      fontSize: '13px',
      fontWeight: '600',
      color: theme === 'dark' ? '#e2e8f0' : '#0f172a',
      marginBottom: '8px',
      display: 'block',
    },
    textarea: {
      width: '100%',
      padding: '10px 12px',
      border: `1px solid ${error ? '#ef4444' : theme === 'dark' ? '#1e293b' : '#e2e8f0'}`,
      borderRadius: '8px',
      fontSize: '14px',
      background: theme === 'dark' ? '#0f1117' : 'white',
      color: theme === 'dark' ? '#fff' : '#0f172a',
      boxSizing: 'border-box',
      resize: 'vertical',
      minHeight: '80px',
      marginBottom: '8px',
      fontFamily: 'inherit',
    },
    error: {
      color: '#ef4444',
      fontSize: '12px',
      marginBottom: '16px',
    },
    actions: {
      display: 'flex',
      gap: '12px',
      justifyContent: 'flex-end',
    },
    cancelBtn: {
      padding: '10px 20px',
      background: theme === 'dark' ? '#0f1117' : 'white',
      border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
      borderRadius: '8px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
    },
    confirmBtn: {
      padding: '10px 20px',
      background: '#ef4444',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
    },
  };

  const handleConfirm = () => {
    if (!reason.trim()) {
      setError('Please provide a reason for termination');
      return;
    }
    setError('');
    onConfirm(reason);
  };

  return (
    <div style={modalStyles.overlay} onClick={onCancel}>
      <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={modalStyles.header}>
          <AlertTriangle size={24} style={modalStyles.icon} />
          <h2 style={modalStyles.title}>{title}</h2>
        </div>
        <p style={modalStyles.message}>{message}</p>
        
        <label style={modalStyles.label}>
          Reason for Termination <span style={{ color: '#ef4444' }}>*</span>
        </label>
        <textarea
          value={reason}
          onChange={(e) => { setReason(e.target.value); setError(''); }}
          placeholder="Please describe why you need to terminate this lab environment..."
          style={modalStyles.textarea}
        />
        {error && <p style={modalStyles.error}>{error}</p>}
        
        <div style={modalStyles.actions}>
          <button style={modalStyles.cancelBtn} onClick={onCancel}>
            No
          </button>
          <button style={modalStyles.confirmBtn} onClick={handleConfirm}>
            Yes
          </button>
        </div>
      </div>
    </div>
  );
};

export default TerminateConfirmModal;