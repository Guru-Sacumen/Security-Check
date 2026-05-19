import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Eye, EyeOff, CheckCircle, XCircle } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
// import ThemeToggle from '../../components/ThemeToggle';
import ModernLoginLayout from '../../components/ModernLoginLayout/ModernLoginLayout';
import './ResetPassword.css';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import { logError } from '../../common/utils/errorHandler';

const API_BASE_URL = normalizeApiOrigin();

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();

  // Reset token is passed via navigation state (in-memory) to avoid XSS exposure via localStorage
  const [resetToken] = useState(() => location.state?.resetToken || null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  // Redirect back to forgot-password if no reset token in state (e.g. direct URL access or page refresh)
  useEffect(() => {
    if (!resetToken) {
      navigate('/forgot-password', { replace: true });
    }
  }, [navigate, resetToken]);

  const validatePassword = (pwd) => {
    const requirements = [
      { test: pwd.length >= 8, message: 'At least 8 characters' },
      { test: /[A-Z]/.test(pwd), message: 'One uppercase letter' },
      { test: /[a-z]/.test(pwd), message: 'One lowercase letter' },
      { test: /\d/.test(pwd), message: 'One number' },
      { test: /[!@#$%^&*(),.?":{}|<>]/.test(pwd), message: 'One special character' }
    ];
    
    return requirements;
  };

  const passwordRequirements = validatePassword(password);
  const isPasswordValid = passwordRequirements.every(req => req.test);
  const doPasswordsMatch = password === confirmPassword && password !== '';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!isPasswordValid) {
      setError('Password does not meet all requirements');
      return;
    }

    if (!doPasswordsMatch) {
      setError('Passwords do not match');
      return;
    }

    if (!resetToken) {
      setError('Reset token not found. Please start over.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          token: resetToken,
          new_password: password 
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setSuccess(true);
        // Clean up any legacy localStorage entries
        localStorage.removeItem('reset_token');
        localStorage.removeItem('forgot_password_email');
      } else {
        setError(data.detail || 'Failed to reset password');
      }
    } catch (err) {
      logError('ResetPasswordPage.handleSubmit', err);
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <ModernLoginLayout 
        title="Password Reset Successful!" 
        subtitle="Your password has been successfully reset. You can now use your new password to sign in to your account."
        showLeftContent={true}
      >
        <div className="text-center">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-8 h-8 text-green-600" />
          </div>
          
          <motion.button 
            whileHover={{ scale: 1.01, y: -1 }} 
            whileTap={{ scale: 0.98 }}
            className="w-full py-3 rounded-lg bg-blue-600 text-white font-semibold transition-all duration-300 hover:bg-blue-700"
            onClick={() => navigate('/login')}
          >
            Sign In with New Password
          </motion.button>
        </div>

        {/* Theme Toggle - Top Right */}
        <div className="absolute top-4 right-4 z-10">
          {/* <ThemeToggle /> */}
        </div>
      </ModernLoginLayout>
    );
  }

  return (
    <ModernLoginLayout 
      title="Reset Password" 
      subtitle="Enter your new password below. Make sure it's strong and secure."
      showLeftContent={true}
    >
      <div className="text-center mb-8">
        <Lock className="w-16 h-16 text-blue-500 mx-auto mb-4" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-2 block">New Password</label>
          <div className="relative group">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-colors group-focus-within:text-blue-500" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter new password"
              disabled={loading}
              className="w-full pl-10 pr-12 py-3 rounded-lg bg-white border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none text-gray-900 placeholder:text-gray-500 transition-all duration-300"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-700 mb-2 block">Confirm New Password</label>
          <div className="relative group">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-colors group-focus-within:text-blue-500" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              disabled={loading}
              className="w-full pl-10 pr-12 py-3 rounded-lg bg-white border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none text-gray-900 placeholder:text-gray-500 transition-all duration-300"
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
            >
              {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        {/* Password Requirements */}
        {password && (
          <div className="bg-gray-50 p-4 rounded-lg">
            <p className="text-sm font-medium text-gray-700 mb-2">Password must contain:</p>
            <ul className="space-y-1">
              {passwordRequirements.map((req, index) => (
                <li key={index} className="flex items-center gap-2 text-sm">
                  {req.test ? (
                    <CheckCircle size={16} className="text-green-500" />
                  ) : (
                    <XCircle size={16} className="text-red-500" />
                  )}
                  <span className={req.test ? 'text-green-700' : 'text-gray-600'}>
                    {req.message}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Password Match Indicator */}
        {confirmPassword && (
          <div className="flex items-center gap-2 text-sm">
            {doPasswordsMatch ? (
              <CheckCircle size={16} className="text-green-500" />
            ) : (
              <XCircle size={16} className="text-red-500" />
            )}
            <span className={doPasswordsMatch ? 'text-green-700' : 'text-red-700'}>
              {doPasswordsMatch ? 'Passwords match' : 'Passwords do not match'}
            </span>
          </div>
        )}

        {error && (
          <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="text-red-500 text-sm">
            {error}
          </motion.p>
        )}

        <motion.button 
          type="submit"
          whileHover={{ scale: 1.01, y: -1 }} 
          whileTap={{ scale: 0.98 }}
          className={`w-full py-3 rounded-lg font-semibold transition-all duration-300 ${
            loading || !isPasswordValid || !doPasswordsMatch
              ? 'bg-gray-400 text-gray-200 cursor-not-allowed opacity-60' 
              : 'bg-blue-600 text-white hover:bg-blue-700'
          }`}
          disabled={loading || !isPasswordValid || !doPasswordsMatch}
        >
          {loading ? 'Resetting...' : 'Reset Password'}
        </motion.button>

        <div className="text-center">
          <button
            type="button"
            className="text-blue-600 hover:text-blue-700 text-sm font-medium transition-colors"
            onClick={() => navigate('/login')}
          >
            Remember your password? Sign in
          </button>
        </div>
      </form>

      {/* Theme Toggle - Top Right */}
      <div className="absolute top-4 right-4 z-10">
        {/* <ThemeToggle /> */}
      </div>
    </ModernLoginLayout>
  );
}
