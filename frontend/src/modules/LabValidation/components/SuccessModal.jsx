import React from 'react';
import { CheckCircle } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';

const SuccessModal = ({ onClose, message, title }) => {
  const { theme } = useTheme();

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
      padding: '32px',
      width: '100%',
      maxWidth: '450px',
      position: 'relative',
      textAlign: 'center',
    },
    iconWrapper: {
      display: 'flex',
      justifyContent: 'center',
      marginBottom: '20px',
    },
    iconCircle: {
      width: '80px',
      height: '80px',
      borderRadius: '50%',
      background: 'rgba(34, 197, 94, 0.1)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontSize: '22px',
      fontWeight: '600',
      color: theme === 'dark' ? '#ffffff' : '#0f172a',
      marginBottom: '12px',
    },
    message: {
      fontSize: '15px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      lineHeight: '1.6',
      marginBottom: '28px',
      whiteSpace: 'pre-line',
    },
    closeBtn: {
      padding: '12px 32px',
      background: '#00B4D8',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '15px',
      fontWeight: '500',
      cursor: 'pointer',
      transition: 'background 0.2s',
    },
  };

  return (
    <div style={modalStyles.overlay} onClick={onClose}>
      <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={modalStyles.iconWrapper}>
          <div style={modalStyles.iconCircle}>
            <CheckCircle size={48} style={{ color: '#22c55e' }} />
          </div>
        </div>

        <h2 style={modalStyles.title}>
          {title || 'Request Submitted Successfully!'}
        </h2>

        <p style={modalStyles.message}>
          {message || 'Your request has been submitted. You will receive an email notification once it is processed.'}
        </p>

        <button
          onClick={onClose}
          style={modalStyles.closeBtn}
          onMouseOver={(e) => e.target.style.background = '#0096b8'}
          onMouseOut={(e) => e.target.style.background = '#00B4D8'}
        >
          Close
        </button>
      </div>
    </div>
  );
};

export default SuccessModal;