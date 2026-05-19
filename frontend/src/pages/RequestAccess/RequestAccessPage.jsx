import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Building, User, Mail, Phone, MapPin, Briefcase, FileText, CheckCircle, RefreshCw } from 'lucide-react';
import PhoneInput from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import './PhoneInputStyles.css';
import apiClient from '../../common/services/apiClient';
import { validateFieldInRealTime, validateAccessRequest, sanitizeInput, validatePhoneNumber } from '../../common/utils/validationUtils';
import { logError } from '../../common/utils/errorHandler';

export default function RequestAccessPage() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    company_name: '',
    customer_name: '',
    email: '',
    mobile_number: '',
    company_address: '',
    designation: '',
    description: ''
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [countdown, setCountdown] = useState(8);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showPendingRequestModal, setShowPendingRequestModal] = useState(false);
  const [showDomainRestrictedModal, setShowDomainRestrictedModal] = useState(false);
  const [domainRestrictedMessage, setDomainRestrictedMessage] = useState('');
  const [showDuplicateRequestModal, setShowDuplicateRequestModal] = useState(false);
  const [duplicateRequestMessage, setDuplicateRequestMessage] = useState('');
  const [showAlreadyOnboardedModal, setShowAlreadyOnboardedModal] = useState(false);
  const [alreadyOnboardedMessage, setAlreadyOnboardedMessage] = useState('');

  useEffect(() => {
    let timer;
    if (showSuccess && countdown > 0) {
      timer = setTimeout(() => {
        setCountdown(countdown - 1);
      }, 1000);
    } else if (showSuccess && countdown === 0) {
      navigate('/login');
    }
    return () => clearTimeout(timer);
  }, [showSuccess, countdown, navigate]);

  // Pre-fill form with Google information if available
  useEffect(() => {
    const googleInfo = localStorage.getItem('google_request_info');
    if (googleInfo) {
      try {
        const googleData = JSON.parse(googleInfo);
        setFormData(prev => ({
          ...prev,
          customer_name: googleData.name || prev.customer_name,
          email: googleData.email || prev.email
        }));
        
        localStorage.removeItem('google_request_info');
      } catch (error) {
        logError('RequestAccessPage.googleInfo', error);
      }
    }
  }, []);

  const validateForm = () => {
    const validation = validateAccessRequest(formData);
    setErrors(validation.errors);
    return validation.isValid;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      return;
    }
    
    setIsSubmitting(true);
    
    try {
      const response = await apiClient.post('/access-requests', formData);
      
      if (response.data) {
        setShowSuccess(true);
        setCountdown(8); // Reset countdown to 8 seconds
        // Reset form
        setFormData({
          company_name: '',
          customer_name: '',
          email: '',
          mobile_number: '',
          company_address: '',
          designation: '',
          description: ''
        });
      } else {
        setErrors({ submit: 'No data received from server' });
      }
    } catch (error) {
      const errorMessage = error.response?.data?.detail || 'Failed to submit request. Please try again.';
      
      // Check if it's the pending request error
      if (errorMessage === 'You already have a pending access request. Please wait for approval.') {
        setShowPendingRequestModal(true);
      } else if (errorMessage.includes('is restricted')) {
        // Handle domain restriction
        setDomainRestrictedMessage(errorMessage);
        setShowDomainRestrictedModal(true);
      } else if (errorMessage.includes('already been submitted for ConnectX')) {
        // Handle duplicate access request
        setDuplicateRequestMessage(errorMessage);
        setShowDuplicateRequestModal(true);
      } else if (errorMessage.includes('already registered with ConnectX')) {
        // Handle already onboarded user
        setAlreadyOnboardedMessage(errorMessage);
        setShowAlreadyOnboardedModal(true);
      } else {
        setErrors({ submit: errorMessage });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMobileNumberChange = (value) => {
    // Store the raw phone number value from the PhoneInput component
    setFormData(prev => ({ ...prev, mobile_number: value || '' }));
    
    // Validate phone number using the proper validator
    let error = null;
    if (!value) {
      error = 'Mobile number is required';
    } else if (!validatePhoneNumber(value)) {
      error = 'Please enter a valid phone number';
    }
    
    setErrors(prev => {
      const newErrors = { ...prev };
      if (error) {
        newErrors.mobile_number = error;
      } else {
        delete newErrors.mobile_number;
      }
      return newErrors;
    });
  };

  const handleInputChange = (field, value) => {
    // Sanitize input for text fields
    const sanitizedValue = typeof value === 'string' ? value : value;
    
    setFormData(prev => ({ ...prev, [field]: sanitizedValue }));
    
    // Real-time validation for immediate feedback
    validateFieldInRealTime(field, sanitizedValue, errors, setErrors);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    // Reset form
    setFormData({
      company_name: '',
      customer_name: '',
      email: '',
      mobile_number: '',
      company_address: '',
      designation: '',
      description: ''
    });
    // Clear errors
    setErrors({});
    // Stop rotation after 1 second
    setTimeout(() => setIsRefreshing(false), 1000);
  };

  if (showSuccess) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="max-w-md w-full space-y-8"
        >
          <div className="text-center">
            {/* ConnectX Logo */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, duration: 0.5, type: "spring" }}
              className="mb-6 flex items-center justify-center"
            >
              <img 
                src="/assets/connectx-logo-black.png" 
                alt="Connect" 
                className="h-12 w-auto object-contain"
              />
              <span className="font-display text-5xl font-bold text-gray-900 ml-1" style={{ color: 'hsl(25 95% 55%)' }}>X</span>
            </motion.div>
            
            {/* Success Icon */}
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.4, duration: 0.5, type: "spring" }}
              className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6"
            >
              <CheckCircle className="w-10 h-10 text-green-600" />
            </motion.div>
            
            <h3 className="text-2xl font-bold text-gray-900 mb-4">
              Request Submitted Successfully!
            </h3>
            
            <p className="text-gray-600 mb-8">
              We'll review your request and get back to you soon
            </p>
            
            <div className="space-y-3">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => navigate('/login')}
                className="w-full py-3 px-4 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition-colors duration-200"
              >
                Back to Login
              </motion.button>
            </div>
            
            <div className="mt-6 text-center">
              <p className="text-sm text-gray-500">
                Redirecting to login page in <span className="font-semibold text-blue-600">{countdown}</span> seconds...
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          {/* Top Row with Logo and Back Button */}
          <div className="flex items-center justify-between w-full mb-6">
            <div className="flex items-center">
              <img 
                src="/assets/connectx-logo-black.png" 
                alt="Connect" 
                className="h-8 w-auto object-contain"
              />
            </div>
            
            <motion.button
              onClick={() => navigate('/login')}
              whileHover={{ x: 5 }}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors duration-200"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-sm font-medium">Back to Login</span>
            </motion.button>
          </div>
          
          {/* Centered Title */}
          <div className="text-center">
            <h1 className="text-lg font-bold text-gray-900 mb-1">
              Request Access to ConnectX
            </h1>
            <p className="text-sm text-gray-600">
              Fill in your details to request access to the platform
            </p>
          </div>
        </div>

        {/* Form Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="bg-white shadow-lg rounded-lg p-8"
        >
          {/* Refresh Icon */}
          <div className="flex justify-end mb-4">
            <motion.button
              type="button"
              onClick={handleRefresh}
              whileTap={{ scale: 0.9 }}
              animate={{ rotate: isRefreshing ? 360 : 0 }}
              transition={{ duration: 0.5 }}
              className="p-2 text-gray-400 hover:text-gray-600 transition-colors duration-200"
              title="Refresh form"
            >
              <RefreshCw className="w-5 h-5" />
            </motion.button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* First Row - Company Name and Customer Name */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Company Name */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-gray-400" />
                    Company Name *
                  </span>
                  <span className={`text-xs ${
                    formData.company_name.length > 255 ? 'text-red-500' : 'text-gray-500'
                  }`}>
                    {formData.company_name.length}/255
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.company_name}
                  onChange={(e) => handleInputChange('company_name', e.target.value)}
                  placeholder="Enter your company name"
                  className={`w-full px-4 py-3 rounded-lg border ${
                    errors.company_name ? 'border-red-300' : 'border-gray-300'
                  } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300`}
                  disabled={isSubmitting}
                />
                {errors.company_name && (
                  <p className="mt-1 text-sm text-red-600">{errors.company_name}</p>
                )}
              </div>

              {/* Customer Name */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <User className="w-4 h-4 text-gray-400" />
                    Customer Name *
                  </span>
                  <span className={`text-xs ${
                    formData.customer_name.length > 255 ? 'text-red-500' : 'text-gray-500'
                  }`}>
                    {formData.customer_name.length}/255
                  </span>
                </label>
                <input
                  type="text"
                  value={formData.customer_name}
                  onChange={(e) => handleInputChange('customer_name', e.target.value)}
                  placeholder="Enter your full name"
                  className={`w-full px-4 py-3 rounded-lg border ${
                    errors.customer_name ? 'border-red-300' : 'border-gray-300'
                  } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300`}
                  disabled={isSubmitting}
                />
                {errors.customer_name && (
                  <p className="mt-1 text-sm text-red-600">{errors.customer_name}</p>
                )}
              </div>
            </div>

            {/* Second Row - Email and Mobile Number */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Email */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-gray-400" />
                  Email Address *
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="Enter your corporate email"
                  className={`w-full px-4 py-3 rounded-lg border ${
                    errors.email ? 'border-red-300' : 'border-gray-300'
                  } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300`}
                  disabled={isSubmitting}
                />
                {errors.email && (
                  <p className="mt-1 text-sm text-red-600">{errors.email}</p>
                )}
              </div>

              {/* Mobile Number */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                  <Phone className="w-4 h-4 text-gray-400" />
                  Mobile Number
                  <span className="text-red-500">*</span>
                </label>
                <PhoneInput
                  international
                  countryCallingCodeEditable={false}
                  defaultCountry="US"
                  value={formData.mobile_number}
                  onChange={handleMobileNumberChange}
                  placeholder="+1 (555) 123-4567"
                  className={`w-full ${
                    errors.mobile_number ? 'phone-input-error' : ''
                  }`}
                  disabled={isSubmitting}
                />
                {errors.mobile_number && (
                  <p className="mt-1 text-sm text-red-600">{errors.mobile_number}</p>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Select country and enter your phone number
                </p>
              </div>
            </div>

            {/* Third Row - Company Address (Full Width) */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-gray-400" />
                  Company Address
                  <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                </span>
                <span className="text-xs text-gray-500">
                  {formData.company_address.length}/1000
                </span>
              </label>
              <textarea
                value={formData.company_address}
                onChange={(e) => handleInputChange('company_address', e.target.value)}
                placeholder="Enter your company address"
                rows={3}
                className={`w-full px-4 py-3 rounded-lg border ${
                  errors.company_address ? 'border-red-300' : 'border-gray-300'
                } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300 resize-none`}
                disabled={isSubmitting}
              />
              {errors.company_address && (
                <p className="mt-1 text-sm text-red-600">{errors.company_address}</p>
              )}
            </div>

            {/* Fourth Row - Designation (Full Width) */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-gray-400" />
                  Designation
                  <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                </span>
                <span className="text-xs text-gray-500">
                  {formData.designation.length}/255
                </span>
              </label>
              <input
                type="text"
                value={formData.designation}
                onChange={(e) => handleInputChange('designation', e.target.value)}
                placeholder="Enter your job title"
                className={`w-full px-4 py-3 rounded-lg border ${
                  errors.designation ? 'border-red-300' : 'border-gray-300'
                } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300`}
                disabled={isSubmitting}
              />
              {errors.designation && (
                <p className="mt-1 text-sm text-red-600">{errors.designation}</p>
              )}
            </div>

            {/* Fifth Row - Description (Full Width) */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-gray-400" />
                  Request Description *
                </span>
                <span className={`text-xs ${
                  formData.description.length > 2000 ? 'text-red-500' : 'text-gray-500'
                }`}>
                  {formData.description.length}/2000
                </span>
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                placeholder="Please describe your request for access to ConnectX platform..."
                rows={4}
                className={`w-full px-4 py-3 rounded-lg border ${
                  errors.description ? 'border-red-300' : 'border-gray-300'
                } focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none transition-all duration-300 resize-none`}
                disabled={isSubmitting}
              />
              {errors.description && (
                <p className="mt-1 text-sm text-red-600">{errors.description}</p>
              )}
              <div className="mt-2 flex justify-between items-center">
                <p className="text-xs text-gray-500">
                  Minimum 10 characters. Provide details about your use case and requirements.
                </p>
                {formData.description.length > 0 && formData.description.length < 10 && (
                  <span className="text-xs text-amber-600 font-medium">
                    {10 - formData.description.length} more characters needed
                  </span>
                )}
              </div>
            </div>

        {/* Submit Error */}
        {errors.submit && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-600">{errors.submit}</p>
          </div>
        )}

        {/* Submit Button */}
        <div className="flex justify-end">
          <motion.button
            type="submit"
            whileHover={{ scale: 1.02, y: -1 }}
            whileTap={{ scale: 0.98 }}
            disabled={isSubmitting}
            className={`px-6 py-2 rounded-lg font-semibold flex items-center gap-2 transition-all duration-300 ${
              isSubmitting
                ? 'bg-gray-400 text-gray-200 cursor-not-allowed opacity-60'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Submitting...
              </>
            ) : (
              <>
                Request Access
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </>
            )}
          </motion.button>
        </div>
      </form>
        </motion.div>
        
        <p className="text-center text-gray-500 text-xs mt-6">
          * Required fields. We'll review your request and contact you.
        </p>
      </div>

      {/* Pending Request Modal */}
      {showPendingRequestModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center mr-3">
                <svg className="w-6 h-6 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Pending Request</h3>
              </div>
            </div>
            
            <p className="text-gray-600 mb-6">
              You already have a pending access request. Please wait for approval before submitting another request.
            </p>
            
            <div className="flex justify-end">
              <button
                onClick={() => setShowPendingRequestModal(false)}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Domain Restricted Modal */}
      {showDomainRestrictedModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mr-3">
                <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Domain Restricted</h3>
              </div>
            </div>
            
            <p className="text-gray-600 mb-6">
              {domainRestrictedMessage}
            </p>
            
            <div className="flex justify-end">
              <button
                onClick={() => setShowDomainRestrictedModal(false)}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Request Modal */}
      {showDuplicateRequestModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center mr-3">
                <svg className="w-6 h-6 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Request Already Exists</h3>
              </div>
            </div>
            
            <p className="text-gray-600 mb-6">
              {duplicateRequestMessage}
            </p>
            
            <div className="flex justify-end">
              <button
                onClick={() => setShowDuplicateRequestModal(false)}
                className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors duration-200"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Already Onboarded Modal */}
      {showAlreadyOnboardedModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mr-3">
                <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Already Onboarded</h3>
              </div>
            </div>
            
            <p className="text-gray-600 mb-6">
              {alreadyOnboardedMessage}
            </p>
            
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowAlreadyOnboardedModal(false)}
                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors duration-200"
              >
                Close
              </button>
              <button
                onClick={() => navigate('/login')}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors duration-200"
              >
                Go to Login
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
