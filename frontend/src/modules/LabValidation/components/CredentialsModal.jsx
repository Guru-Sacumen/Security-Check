import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Copy, Check, Eye, EyeOff, ExternalLink, Server, Monitor } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import labValidationApi from '../services/labValidation.api';
import { logError, copyToClipboard } from '../../../common/utils/errorHandler';

const CredentialsModal = ({ sandboxId, systemName, systemCategory, onClose }) => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState(null);
  const [sandbox, setSandbox] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [sandboxNotFound, setSandboxNotFound] = useState(false);
  
  // Request form state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState(false);
  const [formData, setFormData] = useState({
    url: '',
    username: '',
    password: '',
  });

  useEffect(() => {
    const fetchCredentials = async () => {
      try {
        setLoading(true);
        setSandboxNotFound(false);
        // Fetch sandbox details first
        const sandboxData = await labValidationApi.getSandbox(sandboxId);
        setSandbox(sandboxData);
        
        const linkData = await labValidationApi.getCredentialLink(sandboxId);
        if (linkData.token) {
          const credData = await labValidationApi.accessCredentials(linkData.token);
          setCredentials(credData);
        }
      } catch (err) {
        // Check if it's a SANDBOX_NOT_FOUND error
        if (err.response?.data?.error === 'SANDBOX_NOT_FOUND' || 
            err.response?.status === 404 ||
            err.response?.data?.message?.includes('Sandbox does not exist')) {
          setSandboxNotFound(true);
          setError(null);
        } else {
          // Handle other errors
          let errorMessage = 'Failed to fetch credentials';
          if (err.response?.data) {
            const errorData = err.response.data;
            if (typeof errorData === 'string') {
              errorMessage = errorData;
            } else if (errorData.message) {
              errorMessage = errorData.message;
            } else if (errorData.detail) {
              errorMessage = typeof errorData.detail === 'string' 
                ? errorData.detail 
                : JSON.stringify(errorData.detail);
            }
          } else if (err.message) {
            errorMessage = err.message;
          }
          setError(errorMessage);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchCredentials();
  }, [sandboxId]);

  const handleInputChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmitRequest = async () => {
    try {
      setIsSubmitting(true);
      setError(null);
      // Submit credentials and send email notification to superadmin
      const displayNameForSubmit = systemName || 'Unknown System';
      await labValidationApi.submitCredentials(sandboxId, displayNameForSubmit, formData);
      setRequestSuccess(true);
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (err) {
      let errorMessage = 'Failed to submit request';
      if (err.response?.data?.detail) {
        errorMessage = typeof err.response.data.detail === 'string' 
          ? err.response.data.detail 
          : err.response.data.detail.message || JSON.stringify(err.response.data.detail);
      } else if (err.response?.data?.message) {
        errorMessage = err.response.data.message;
      }
      setError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboardLocal = async (text, field) => {
    const success = await copyToClipboard(text, 'CredentialsModal.copyToClipboard');
    if (success) {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    }
  };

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
      maxWidth: '480px',
      maxHeight: '90vh',
      overflow: 'auto',
      position: 'relative',
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '20px',
    },
    title: {
      fontSize: '18px',
      fontWeight: '600',
      color: theme === 'dark' ? '#ffffff' : '#0f172a',
      margin: 0,
    },
    closeBtn: {
      background: 'none',
      border: 'none',
      cursor: 'pointer',
      padding: '4px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
    },
    environmentTypeBadge: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '12px 16px',
      background: theme === 'dark' ? 'rgba(0, 180, 216, 0.1)' : '#f0f9ff',
      border: theme === 'dark' ? '1px solid rgba(0, 180, 216, 0.3)' : '1px solid #bae6fd',
      borderRadius: '8px',
      marginBottom: '20px',
    },
    environmentTypeText: {
      fontSize: '14px',
      fontWeight: '500',
      color: '#0284c7',
      margin: 0,
    },
    environmentTypeDetails: {
      fontSize: '12px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      margin: 0,
    },
    field: {
      marginBottom: '16px',
    },
    label: {
      fontSize: '13px',
      fontWeight: '500',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      marginBottom: '6px',
      display: 'block',
    },
    inputWrapper: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    },
    input: {
      flex: 1,
      padding: '10px 12px',
      border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
      borderRadius: '8px',
      fontSize: '14px',
      color: theme === 'dark' ? '#ffffff' : '#0f172a',
      background: theme === 'dark' ? '#0f1117' : '#f8fafc',
    },
    iconBtn: {
      background: 'none',
      border: 'none',
      cursor: 'pointer',
      padding: '8px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      borderRadius: '6px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    },
    accessBtn: {
      width: '100%',
      padding: '12px',
      background: '#00B4D8',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      marginTop: '20px',
    },
    loading: {
      textAlign: 'center',
      padding: '40px',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
    },
    error: {
      textAlign: 'center',
      padding: '20px',
      color: '#ef4444',
      background: theme === 'dark' ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2',
      borderRadius: '8px',
    },
    requestForm: {
      marginTop: '16px',
    },
    formField: {
      marginBottom: '16px',
    },
    formInput: {
      width: '100%',
      padding: '10px 12px',
      border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
      borderRadius: '8px',
      fontSize: '14px',
      color: theme === 'dark' ? '#ffffff' : '#0f172a',
      background: theme === 'dark' ? '#0f1117' : '#f8fafc',
      boxSizing: 'border-box',
    },
    formInputWrapper: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    },
    requestBtn: {
      width: '100%',
      padding: '12px',
      background: '#00B4D8',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      marginTop: '20px',
    },
    requestBtnDisabled: {
      opacity: 0.6,
      cursor: 'not-allowed',
    },
    successMessage: {
      textAlign: 'center',
      padding: '20px',
      color: '#10b981',
      background: theme === 'dark' ? 'rgba(16, 185, 129, 0.1)' : '#ecfdf5',
      borderRadius: '8px',
    },
    sectionHeader: {
      fontSize: '12px',
      fontWeight: '600',
      color: theme === 'dark' ? '#94a3b8' : '#64748b',
      marginBottom: '16px',
      letterSpacing: '0.5px',
    },
  };

  const isVirtual = sandbox?.sandbox_type === 'virtual';
  const displayName = sandbox?.system_name || systemName || 'Sandbox';

  return (
    <div style={modalStyles.overlay} onClick={onClose}>
      <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={modalStyles.header}>
          <h2 style={modalStyles.title}>{displayName} — Lab Access</h2>
          <button style={modalStyles.closeBtn} onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {loading && <div style={modalStyles.loading}>Loading credentials...</div>}

        {error && !sandboxNotFound && <div style={modalStyles.error}>{error}</div>}

        {/* Request Access Form - shown when sandbox doesn't exist */}
        {sandboxNotFound && !loading && !requestSuccess && (
          <div style={modalStyles.requestForm}>
            <h3 style={modalStyles.sectionHeader}>CREDENTIALS</h3>

            {/* URL Field */}
            <div style={modalStyles.formField}>
              <label style={modalStyles.label}>URL</label>
              <div style={modalStyles.formInputWrapper}>
                <input
                  style={modalStyles.formInput}
                  type="text"
                  placeholder="https://example.com/api"
                  value={formData.url}
                  onChange={(e) => handleInputChange('url', e.target.value)}
                />
                <button
                  style={modalStyles.iconBtn}
                  onClick={() => copyToClipboardLocal(formData.url, 'url')}
                  title="Copy URL"
                >
                  {copiedField === 'url' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                </button>
              </div>
            </div>

            {/* Username Field */}
            <div style={modalStyles.formField}>
              <label style={modalStyles.label}>Username</label>
              <div style={modalStyles.formInputWrapper}>
                <input
                  style={modalStyles.formInput}
                  type="text"
                  placeholder="Enter username"
                  value={formData.username}
                  onChange={(e) => handleInputChange('username', e.target.value)}
                />
                <button
                  style={modalStyles.iconBtn}
                  onClick={() => copyToClipboardLocal(formData.username, 'username')}
                  title="Copy Username"
                >
                  {copiedField === 'username' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                </button>
              </div>
            </div>

            {/* Password Field */}
            <div style={modalStyles.formField}>
              <label style={modalStyles.label}>Password</label>
              <div style={modalStyles.formInputWrapper}>
                <input
                  style={{ ...modalStyles.formInput, flex: 1 }}
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter password"
                  value={formData.password}
                  onChange={(e) => handleInputChange('password', e.target.value)}
                />
                <button
                  style={modalStyles.iconBtn}
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? 'Hide Password' : 'Show Password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
                <button
                  style={modalStyles.iconBtn}
                  onClick={() => copyToClipboardLocal(formData.password, 'password')}
                  title="Copy Password"
                >
                  {copiedField === 'password' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                </button>
              </div>
            </div>

            <button
              style={{
                ...modalStyles.requestBtn,
                ...(isSubmitting ? modalStyles.requestBtnDisabled : {}),
              }}
              onClick={handleSubmitRequest}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        )}

        {/* Success Message */}
        {requestSuccess && (
          <div style={modalStyles.successMessage}>
            <Check size={24} style={{ marginBottom: '8px' }} />
            <p style={{ margin: 0 }}>Access request submitted successfully!</p>
          </div>
        )}

        {credentials && !loading && !sandboxNotFound && (
          <>
            {/* Environment Type Badge */}
            <div style={modalStyles.environmentTypeBadge}>
              {isVirtual ? <Monitor size={16} color="#0284c7" /> : <Server size={16} color="#0284c7" />}
              <div style={{ flex: 1 }}>
                <p style={modalStyles.environmentTypeText}>
                  {isVirtual ? 'Virtual Sandbox' : 'Live Environment'}
                </p>
                <p style={modalStyles.environmentTypeDetails}>
                  {isVirtual ? 'Up to 5 live detection records' : 'Ready for testing'}
                </p>
              </div>
            </div>

            {/* Credentials Section Header */}
            <h3 style={{ fontSize: '14px', fontWeight: '600', color: theme === 'dark' ? '#ffffff' : '#0f172a', marginBottom: '12px', marginTop: '20px' }}>
              CREDENTIALS
            </h3>

            {credentials.url && (
              <div style={modalStyles.field}>
                <label style={modalStyles.label}>URL</label>
                <div style={modalStyles.inputWrapper}>
                  <input
                    style={modalStyles.input}
                    value={credentials.url}
                    readOnly
                  />
                  <button
                    style={modalStyles.iconBtn}
                    onClick={() => copyToClipboardLocal(credentials.url, 'url')}
                    title="Copy URL"
                  >
                    {copiedField === 'url' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                  </button>
                </div>
              </div>
            )}

            {credentials.username && (
              <div style={modalStyles.field}>
                <label style={modalStyles.label}>Username</label>
                <div style={modalStyles.inputWrapper}>
                  <input
                    style={modalStyles.input}
                    value={credentials.username}
                    readOnly
                  />
                  <button
                    style={modalStyles.iconBtn}
                    onClick={() => copyToClipboardLocal(credentials.username, 'username')}
                    title="Copy Username"
                  >
                    {copiedField === 'username' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                  </button>
                </div>
              </div>
            )}

            {credentials.password && (
              <div style={modalStyles.field}>
                <label style={modalStyles.label}>Password</label>
                <div style={modalStyles.inputWrapper}>
                  <input
                    style={modalStyles.input}
                    type={showPassword ? 'text' : 'password'}
                    value={credentials.password}
                    readOnly
                  />
                  <button
                    style={modalStyles.iconBtn}
                    onClick={() => setShowPassword(!showPassword)}
                    title={showPassword ? 'Hide Password' : 'Show Password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                  <button
                    style={modalStyles.iconBtn}
                    onClick={() => copyToClipboardLocal(credentials.password, 'password')}
                    title="Copy Password"
                  >
                    {copiedField === 'password' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                  </button>
                </div>
              </div>
            )}

            {credentials.api_key && (
              <div style={modalStyles.field}>
                <label style={modalStyles.label}>API Key</label>
                <div style={modalStyles.inputWrapper}>
                  <input
                    style={modalStyles.input}
                    type={showPassword ? 'text' : 'password'}
                    value={credentials.api_key}
                    readOnly
                  />
                  <button
                    style={modalStyles.iconBtn}
                    onClick={() => copyToClipboardLocal(credentials.api_key, 'api_key')}
                    title="Copy API Key"
                  >
                    {copiedField === 'api_key' ? <Check size={18} color="#10b981" /> : <Copy size={18} />}
                  </button>
                </div>
              </div>
            )}

            {credentials.url && (
              <a
                href={credentials.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <button style={modalStyles.accessBtn}>
                  <ExternalLink size={16} />
                  Open {displayName}
                </button>
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default CredentialsModal;