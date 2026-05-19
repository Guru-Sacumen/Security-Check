import React, { useEffect } from 'react';
import { CheckCircle2, XCircle, X, Info } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';

const Toast = ({ message, type = 'success', onClose, duration = 5000 }) => {
  const { theme } = useTheme();

  useEffect(() => {
    if (duration) {
      const timer = setTimeout(() => {
        onClose();
      }, duration);
      return () => clearTimeout(timer);
    }
  }, [duration, onClose]);

  const isSuccess = type === 'success';
  const isError = type === 'error';
  const isInfo = type === 'info';

  return (
    <div
      style={{
        position: 'fixed',
        top: '24px',
        right: '24px',
        zIndex: 9999,
        minWidth: '320px',
        maxWidth: '480px',
        background: theme === 'dark' 
          ? 'linear-gradient(135deg, #1a1f2e 0%, #0f1117 100%)'
          : 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
        border: theme === 'dark' 
          ? `2px solid ${isSuccess ? '#10b981' : isError ? '#ef4444' : '#3b82f6'}`
          : `2px solid ${isSuccess ? '#10b981' : isError ? '#ef4444' : '#3b82f6'}`,
        borderRadius: '12px',
        padding: '16px 20px',
        boxShadow: isSuccess
          ? '0 8px 24px rgba(16, 185, 129, 0.3)'
          : isError
            ? '0 8px 24px rgba(239, 68, 68, 0.3)'
            : '0 8px 24px rgba(59, 130, 246, 0.3)',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
        animation: 'slideInRight 0.3s ease-out, fadeIn 0.3s ease-out'
      }}
    >
      {/* Icon */}
      <div
        style={{
          width: '40px',
          height: '40px',
          borderRadius: '50%',
          background: isSuccess
            ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
            : isError
              ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
              : 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          boxShadow: isSuccess
            ? '0 4px 12px rgba(16, 185, 129, 0.4)'
            : isError
              ? '0 4px 12px rgba(239, 68, 68, 0.4)'
              : '0 4px 12px rgba(59, 130, 246, 0.4)'
        }}
      >
        {isSuccess ? (
          <CheckCircle2 size={22} style={{ color: 'white' }} />
        ) : isError ? (
          <XCircle size={22} style={{ color: 'white' }} />
        ) : (
          <Info size={22} style={{ color: 'white' }} />
        )}
      </div>

      {/* Message */}
      <div style={{ flex: 1, paddingTop: '2px' }}>
        <div
          style={{
            fontSize: '15px',
            fontWeight: '600',
            color: theme === 'dark' ? '#ffffff' : '#0f172a',
            marginBottom: '4px'
          }}
        >
          {isSuccess ? 'Success!' : isError ? 'Error' : 'Info'}
        </div>
        <div
          style={{
            fontSize: '14px',
            color: theme === 'dark' ? '#94a3b8' : '#64748b',
            lineHeight: '1.5'
          }}
        >
          {message}
        </div>
      </div>

      {/* Close Button */}
      <button
        onClick={onClose}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: theme === 'dark' ? '#64748b' : '#94a3b8',
          transition: 'color 0.2s ease',
          flexShrink: 0
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = theme === 'dark' ? '#ffffff' : '#0f172a';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = theme === 'dark' ? '#64748b' : '#94a3b8';
        }}
      >
        <X size={18} />
      </button>
    </div>
  );
};

export default Toast;
