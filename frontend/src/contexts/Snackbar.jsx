import React, { useState, useEffect } from 'react';
import './Snackbar.css';

const Snackbar = ({ message, type = 'info', duration = 3000, onClose }) => {
  const [isVisible, setIsVisible] = useState(false);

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
        <span className="snackbar__message">{message}</span>
        <button className="snackbar__close" onClick={() => {
          setIsVisible(false);
          setTimeout(onClose, 300);
        }}>
          ×
        </button>
      </div>
    </div>
  );
};

export default Snackbar;
