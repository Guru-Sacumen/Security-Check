import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, RefreshCw } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
// import ThemeToggle from '../../components/ThemeToggle';
import ModernLoginLayout from '../../components/ModernLoginLayout/ModernLoginLayout';
import './VerificationCode.css';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import { logError } from '../../common/utils/errorHandler';

const API_BASE_URL = normalizeApiOrigin();

export default function VerificationCodePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  
  // Get email from navigation state or localStorage
  const email = location.state?.email || localStorage.getItem('forgot_password_email') || '';
  

  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // const [resendLoading, setResendLoading] = useState(false);
  // const [resendSuccess, setResendSuccess] = useState(false);
  // const [timeLeft, setTimeLeft] = useState(600); // 10 minutes in seconds

  // Store email for persistence
  useEffect(() => {
    if (email) {
      localStorage.setItem('forgot_password_email', email);
    }
  }, [email]);

  // Countdown timer
  // useEffect(() => {
  //   if (timeLeft > 0) {
  //     const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000);
  //     return () => clearTimeout(timer);
  //   }
  // }, [timeLeft]);

  // const formatTime = (seconds) => {
  //   const minutes = Math.floor(seconds / 60);
  //   const remainingSeconds = seconds % 60;
  //   return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  // };

  const handleInputChange = (index, value) => {
    // Only allow digits
    if (value && !/^\d$/.test(value)) return;
    
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);

    // Auto-focus next input
    if (value && index < 5) {
      const nextInput = document.getElementById(`code-input-${index + 1}`);
      if (nextInput) nextInput.focus();
    }

    // Clear error when user starts typing
    if (error) setError('');
  };

  const handleKeyDown = (index, e) => {
    // Handle backspace
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      const prevInput = document.getElementById(`code-input-${index - 1}`);
      if (prevInput) prevInput.focus();
    }
    
    // Handle paste
    if (e.key === 'Enter' && code.every(digit => digit !== '')) {
      handleSubmit(e);
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').trim();
    
    // Only allow 6 digits
    if (/^\d{6}$/.test(pastedData)) {
      const digits = pastedData.split('');
      setCode(digits);
      
      // Focus last input
      const lastInput = document.getElementById('code-input-5');
      if (lastInput) lastInput.focus();
    }
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const fullCode = code.join('');
    if (fullCode.length !== 6) {
      setError('Please enter all 6 digits');
      return;
    }

    if (!email) {
      setError('Email not found. Please start over.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/verify-code`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          email, 
          code: fullCode 
        }),
      });

      const data = await response.json();

      if (response.ok) {
        // Pass reset token via in-memory navigation state (not localStorage) to avoid XSS exposure
        localStorage.removeItem('forgot_password_email'); // Clean up
        navigate('/reset-password', { state: { resetToken: data.reset_token }, replace: true });
      } else {
        setError(data.detail || 'Invalid verification code');
      }
    } catch (err) {
      logError('VerificationCodePage.handleSubmit', err);
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // async function handleResendCode() {
  //   if (!email) return;
    
  //   setResendLoading(true);
  //   setError('');
  //   setResendSuccess(false);
    
  //   try {
  //     const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
  //       method: 'POST',
  //       headers: {
  //         'Content-Type': 'application/json',
  //       },
  //       body: JSON.stringify({ email }),
  //     });

  //     const data = await response.json();

  //     if (response.ok) {
  //       setResendSuccess(true);
  //       setTimeLeft(600); // Reset timer
  //       setCode(['', '', '', '', '', '']); // Clear code inputs
        
  //       // Focus first input
  //       const firstInput = document.getElementById('code-input-0');
  //       if (firstInput) firstInput.focus();
        
  //       // Hide success message after 3 seconds
  //       setTimeout(() => setResendSuccess(false), 3000);
  //     } else {
  //       setError(data.detail || 'Failed to resend code');
  //     }
  //   } catch (err) {
  //     logError('VerificationCodePage.handleResendCode', err);
  //     setError('Network error. Please try again.');
  //   } finally {
  //     setResendLoading(false);
  //   }
  // }

  // const isExpired = timeLeft === 0;

  return (
    <ModernLoginLayout 
      title="Enter Verification Code" 
      subtitle={`We've sent a 6-digit code to ${email}. Enter it below to verify your identity.`}
      showLeftContent={true}
    >
      <div className="text-center mb-8">
        <Shield className="w-16 h-16 text-blue-500 mx-auto mb-4" />
        {/* <div className="timer mb-4">
          {isExpired ? (
            <span className="text-red-500 text-sm font-medium">Code expired</span>
          ) : (
            <span className="text-gray-600 text-sm">Code expires in {formatTime(timeLeft)}</span>
          )}
        </div> */}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="flex justify-center gap-2 mb-6">
          {code.map((digit, index) => (
            <input
              key={index}
              id={`code-input-${index}`}
              type="text"
              maxLength={1}
              value={digit}
              onChange={(e) => handleInputChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={index === 0 ? handlePaste : undefined}
              disabled={loading} // || isExpired}
              className="w-12 h-12 text-center text-xl font-semibold border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300"
              autoFocus={index === 0}
            />
          ))}
        </div>

        {error && (
          <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="text-red-500 text-sm text-center">
            {error}
          </motion.p>
        )}
        
        {/* {resendSuccess && (
          <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="text-green-500 text-sm text-center">
            New verification code sent successfully!
          </motion.p>
        )} */}

        <motion.button 
          type="submit" 
          whileHover={{ scale: 1.01, y: -1 }} 
          whileTap={{ scale: 0.98 }}
          className={`w-full py-3 rounded-lg font-semibold transition-all duration-300 ${
            loading || code.join('').length !== 6 // || isExpired
              ? 'bg-gray-400 text-gray-200 cursor-not-allowed opacity-60' 
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
          disabled={loading || code.join('').length !== 6} // || isExpired}
        >
          {loading ? 'Verifying...' : 'Verify Code'}
        </motion.button>
      </form>

      {/* <div className="text-center mt-6">
        <p className="text-gray-600 text-sm mb-3">Didn't receive the code?</p>
        <motion.button
          whileHover={{ scale: 1.01 }} 
          whileTap={{ scale: 0.98 }}
          className={`text-sm font-medium transition-colors inline-flex items-center gap-2 ${
            resendLoading || timeLeft > 0
              ? 'text-gray-400 cursor-not-allowed opacity-60' 
              : 'text-blue-600 hover:text-blue-700'
          }`}
          onClick={handleResendCode}
          disabled={resendLoading || timeLeft > 0}
        >
          {resendLoading ? (
            <>
              <RefreshCw className="animate-spin" size={16} />
              Sending...
            </>
          ) : (
            'Resend Code'
          )}
        </motion.button>
      </div> */}

      <div className="text-center mt-4">
        <button
          type="button"
          className="text-gray-500 hover:text-gray-700 text-sm transition-colors"
          onClick={() => navigate('/forgot-password')}
        >
          ← Back to Forgot Password
        </button>
      </div>

        {/* Theme Toggle - Top Right */}
        <div className="absolute top-4 right-4 z-10">
          {/* <ThemeToggle /> */}
        </div>
    </ModernLoginLayout>
  );
}
