import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, Smartphone, CheckCircle, AlertCircle, RefreshCw } from 'lucide-react';
import apiClient from '../../common/services/apiClient';
import ModernLoginLayout from '../../components/ModernLoginLayout/ModernLoginLayout';

export default function Setup2FAPage() {
  const navigate = useNavigate();
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState(1); // 1: setup, 2: verify, 3: success

  useEffect(() => {
    generate2FASecret();
  }, []);

  const generate2FASecret = async () => {
    setIsLoading(true);
    setError('');
    
    try {
      const response = await apiClient.post('/auth/2fa/setup');
      const data = response.data;
      
      setQrCode(data.qr_code);
      setSecret(data.secret);
      setStep(1);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to setup 2FA');
    } finally {
      setIsLoading(false);
    }
  };

  const verifyAndEnable2FA = async () => {
    if (!verificationCode || verificationCode.length !== 6) {
      setError('Please enter a 6-digit verification code');
      return;
    }

    setIsVerifying(true);
    setError('');
    
    try {
      const response = await apiClient.post('/auth/2fa/verify', {
        token: verificationCode,
        secret: secret
      });
      
      if (response.data.success) {
        setStep(3);
        // Redirect to dashboard after 2 seconds
        setTimeout(() => {
          navigate('/overview');
        }, 2000);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid verification code');
    } finally {
      setIsVerifying(false);
    }
  };

  const renderStep1 = () => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="text-center"
    >
      <div className="mb-8">
        <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Shield className="w-8 h-8 text-blue-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Set Up Two-Factor Authentication</h2>
        <p className="text-gray-600">Scan the QR code below with Google Authenticator</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : qrCode ? (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-lg border border-gray-200 inline-block">
            <img src={qrCode} alt="2FA QR Code" className="w-48 h-48" />
          </div>
          
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <div className="flex items-start gap-2">
              <Smartphone className="w-5 h-5 text-amber-600 mt-0.5" />
              <div className="text-left">
                <p className="text-sm font-medium text-amber-800">Can't scan?</p>
                <p className="text-xs text-amber-700 mt-1">Enter this code manually in Google Authenticator:</p>
                <code className="block text-xs bg-white p-2 rounded border mt-1">{secret}</code>
              </div>
            </div>
          </div>

          <button
            onClick={() => setStep(2)}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
          >
            I've scanned the QR code
          </button>
        </div>
      ) : null}
    </motion.div>
  );

  const renderStep2 = () => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-md mx-auto"
    >
      <div className="mb-8 text-center">
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Verify Setup</h2>
        <p className="text-gray-600">Enter the 6-digit code from Google Authenticator</p>
      </div>

      <div className="space-y-4">
        <div>
          <input
            type="text"
            value={verificationCode}
            onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full text-center text-2xl font-mono py-3 px-4 border border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none"
            maxLength={6}
          />
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-sm text-red-700">{error}</span>
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={() => setStep(1)}
            className="flex-1 bg-gray-200 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-300 transition-colors"
          >
            Back
          </button>
          <button
            onClick={verifyAndEnable2FA}
            disabled={isVerifying || verificationCode.length !== 6}
            className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isVerifying ? 'Verifying...' : 'Verify & Enable'}
          </button>
        </div>

        <button
          onClick={generate2FASecret}
          className="w-full text-blue-600 text-sm hover:text-blue-700 transition-colors flex items-center justify-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          Generate new QR code
        </button>
      </div>
    </motion.div>
  );

  const renderStep3 = () => (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="text-center"
    >
      <div className="mb-8">
        <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-8 h-8 text-green-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">2FA Setup Complete!</h2>
        <p className="text-gray-600">Your account is now protected with two-factor authentication</p>
      </div>

      <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
        <p className="text-sm text-green-800">
          <strong>Important:</strong> Save your backup codes in a safe place. You'll need them if you lose access to your authenticator app.
        </p>
      </div>

      <div className="animate-pulse">
        <p className="text-gray-600">Redirecting to dashboard...</p>
      </div>
    </motion.div>
  );

  return (
    <ModernLoginLayout 
      title="Two-Factor Authentication" 
      subtitle="Secure your account with 2FA"
      showLeftContent={false}
    >
      {step === 1 && renderStep1()}
      {step === 2 && renderStep2()}
      {step === 3 && renderStep3()}
    </ModernLoginLayout>
  );
}
