import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Shield, X } from 'lucide-react';
import './TOTPVerification.css';

export default function TOTPVerification({ onVerify, onCancel, error, loading }) {
  const [code, setCode] = useState(['', '', '', '', '', '']);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (code.join('').length === 6) {
      onVerify(code.join(''));
    }
  };

  const handleInputChange = (index, value) => {
    // Only allow digits
    if (value && !/^\d$/.test(value)) return;
    
    const newCode = [...code];
    newCode[index] = value;
    setCode(newCode);
    
    // Auto-focus next input
    if (value && index < 5) {
      const nextInput = document.getElementById(`totp-input-${index + 1}`);
      if (nextInput) nextInput.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    // Handle backspace to go to previous input
    if (e.key === 'Backspace' && !code[index] && index > 0) {
      const prevInput = document.getElementById(`totp-input-${index - 1}`);
      if (prevInput) prevInput.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    const newCode = pastedData.split('');
    setCode([...newCode, ...Array(6 - newCode.length).fill('')]);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 relative">
        {/* Close Button */}
        <button
          onClick={onCancel}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors"
        >
          <X size={20} />
        </button>

        <div className="p-8">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Shield className="w-8 h-8 text-blue-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Two-Factor Authentication</h2>
            <p className="text-gray-600">Enter the 6-digit code from your Google Authenticator app</p>
          </div>

          {/* Code Input */}
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex justify-center gap-2">
              {code.map((digit, index) => (
                <input
                  key={index}
                  id={`totp-input-${index}`}
                  type="text"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleInputChange(index, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(index, e)}
                  onPaste={index === 0 ? handlePaste : undefined}
                  className="w-12 h-12 text-center text-xl font-semibold border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300"
                  autoFocus={index === 0}
                />
              ))}
            </div>

            {error && (
              <motion.p 
                initial={{ opacity: 0, y: -5 }} 
                animate={{ opacity: 1, y: 0 }} 
                className="text-red-500 text-sm text-center"
              >
                {error}
              </motion.p>
            )}

            <div className="flex gap-3">
              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                className={`flex-1 py-3 rounded-lg font-medium transition-all duration-300 ${
                  loading 
                    ? 'border border-gray-200 text-gray-400 cursor-not-allowed opacity-60 bg-gray-100' 
                    : 'border border-gray-300 text-gray-700 hover:bg-gray-50'
                }`}
                onClick={onCancel}
                disabled={loading}
              >
                Cancel
              </motion.button>
              <motion.button
                type="submit"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                className={`flex-1 py-3 rounded-lg font-semibold transition-all duration-300 ${
                  loading || code.join('').length !== 6
                    ? 'bg-gray-400 text-gray-200 cursor-not-allowed opacity-60' 
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
                disabled={loading || code.join('').length !== 6}
              >
                {loading ? 'Verifying...' : 'Verify'}
              </motion.button>
            </div>
          </form>

          {/* Help Section */}
          <div className="mt-8 p-4 bg-gray-50 rounded-lg">
            <h3 className="text-sm font-semibold text-gray-900 mb-2">Need help?</h3>
            <ul className="text-xs text-gray-600 space-y-1">
              <li>• Make sure your device's time is correct</li>
              <li>• Try generating a new code from your app</li>
              <li>• Contact your administrator if you continue to have issues</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
