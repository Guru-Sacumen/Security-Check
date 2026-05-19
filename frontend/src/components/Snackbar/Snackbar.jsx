import React, { useState, useEffect } from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import InfoIcon from '@mui/icons-material/Info';
import WarningIcon from '@mui/icons-material/Warning';
import CloseIcon from '@mui/icons-material/Close';
import './Snackbar.css';

const Snackbar = ({ message, type = 'info', duration = 3000, onClose }) => {
  const [isVisible, setIsVisible] = useState(false);

  // Parse message to support title and content format
  const parseMessage = (msg) => {
    if (typeof msg === 'string') {
      // Check if message contains a title and content separated by a period or newline
      const parts = msg.split(/\.|\n/);
      if (parts.length >= 2 && parts[0].length < 50) {
        return {
          title: parts[0].trim(),
          content: parts.slice(1).join('.').trim()
        };
      }
    }
    return { title: null, content: msg };
  };

  const { title, content } = parseMessage(message);

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircleIcon className="snackbar__icon snackbar__icon--success" />;
      case 'error':
        return <ErrorIcon className="snackbar__icon snackbar__icon--error" />;
      case 'warning':
        return <WarningIcon className="snackbar__icon snackbar__icon--warning" />;
      default:
        return <InfoIcon className="snackbar__icon snackbar__icon--info" />;
    }
  };

  const getTitle = () => {
    switch (type) {
      case 'success':
        return 'Success';
      case 'error':
        return 'Error';
      case 'warning':
        return 'Warning';
      default:
        return 'Info';
    }
  };

  useEffect(() => {
    setIsVisible(true);
    
    const timer = setTimeout(() => {
      setIsVisible(false);
      setTimeout(onClose, 300); // Allow exit animation
    }, duration);

    return () => clearTimeout(timer);
  }, [duration, onClose]);

  return (
    <div className={`snackbar snackbar--${type} ${isVisible ? 'snackbar--visible' : ''}`}>
      <div className="snackbar__content">
        <div className="snackbar__icon-container">
          {getIcon()}
        </div>
        <div className="snackbar__text-container">
          <div className="snackbar__title">
            {title || getTitle()}
          </div>
          <div className="snackbar__message">
            {content}
          </div>
        </div>
        <button className="snackbar__close" onClick={() => {
          setIsVisible(false);
          setTimeout(onClose, 300);
        }}>
          <CloseIcon className="snackbar__close-icon" />
        </button>
      </div>
    </div>
  );
};

export default Snackbar;
