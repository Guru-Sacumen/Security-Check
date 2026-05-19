import React, { useState, useEffect } from 'react';
import { Mail, Monitor, Server, ExternalLink } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import labValidationApi from '../services/labValidation.api';
import { logError } from '../../../common/utils/errorHandler';

const ViewAccessModal = ({ sandbox, onClose, onRequestCredentials }) => {
  const { theme } = useTheme();
  const [accessDetails, setAccessDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    const fetchDetails = async () => {
      try {
        setLoading(true);
        const res = await labValidationApi.getAccessDetails(sandbox.id);
        setAccessDetails({
          sandbox_id: sandbox.id,
          system_name: res?.system_name || sandbox.system_name || sandbox.name,
          sandbox_type: res?.sandbox_type || sandbox.sandbox_type,
          environment_type: res?.environment_type || (sandbox.sandbox_type === 'live' ? 'Live Environment' : 'Virtual Sandbox'),
          environment_url: res?.environment_url || null,
          username: res?.username || null,
          has_password: !!res?.has_password,
        });
      } catch (err) {
        logError('ViewAccessModal.fetchDetails', err);
        setAccessDetails({
          sandbox_id: sandbox.id,
          system_name: sandbox.system_name || sandbox.name,
          sandbox_type: sandbox.sandbox_type,
          environment_type: sandbox.sandbox_type === 'live' ? 'Live Environment' : 'Virtual Sandbox',
          environment_url: null,
          username: null,
          has_password: false,
        });
      } finally {
        setLoading(false);
      }
    };
    fetchDetails();
  }, [sandbox.id]);

  const handleRequestCredentials = async () => {
    setRequesting(true);
    try {
      await onRequestCredentials(sandbox.id, sandbox.system_name || sandbox.name);
      onClose();
    } finally {
      setRequesting(false);
    }
  };

  const isDark = theme === 'dark';

  const s = {
    overlay: {
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000,
    },
    modal: {
      background: isDark ? '#1a1f2e' : 'white',
      borderRadius: '16px',
      padding: '28px',
      width: '100%', maxWidth: '460px',
      boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
    },
    label: {
      fontSize: '11px', fontWeight: '600',
      color: '#94a3b8', textTransform: 'uppercase',
      letterSpacing: '0.8px', marginBottom: '6px', display: 'block',
    },
    value: {
      fontSize: '14px', color: isDark ? '#e2e8f0' : '#0f172a',
      background: isDark ? '#0f1117' : '#f8fafc',
      border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
      borderRadius: '8px', padding: '10px 14px',
    },
    row: { marginBottom: '16px' },
  };

  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={s.modal} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: isDark ? '#fff' : '#0f172a' }}>
              {sandbox.system_name || sandbox.name}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>Lab Access Details</p>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>
            Loading access details...
          </div>
        ) : (
          <>
            {/* Environment Type */}
            <div style={s.row}>
              <label style={s.label}>Environment Type</label>
              <div style={{ ...s.value, display: 'flex', alignItems: 'center', gap: '10px' }}>
                {accessDetails?.sandbox_type === 'virtual'
                  ? <Monitor size={16} color="#3b82f6" />
                  : <Server size={16} color="#8b5cf6" />
                }
                {accessDetails?.environment_type}
              </div>
            </div>

            {/* Access Details */}
            <div style={{
              background: isDark ? '#0f1117' : '#f8fafc',
              border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
              borderRadius: '10px', padding: '16px', marginBottom: '16px'
            }}>
              <p style={{ margin: '0 0 12px', fontSize: '12px', fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.8px' }}>
                Access Details
              </p>

              {/* URL */}
              <div style={{ marginBottom: '12px' }}>
                <label style={s.label}>URL</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ ...s.value, flex: 1, fontSize: '13px', color: accessDetails?.environment_url ? '#00B4D8' : '#94a3b8' }}>
                    {accessDetails?.environment_url || 'Will be provided by admin'}
                  </div>
                  {accessDetails?.environment_url && (
                    <a href={accessDetails.environment_url} target="_blank" rel="noreferrer"
                      style={{ color: '#00B4D8', padding: '10px', background: '#f0f9ff', borderRadius: '8px', border: '1px solid #bae6fd', display: 'flex' }}>
                      <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </div>

              {/* Username */}
              <div style={{ marginBottom: '12px' }}>
                <label style={s.label}>Username</label>
                <div style={{ ...s.value, color: accessDetails?.username ? (isDark ? '#e2e8f0' : '#0f172a') : '#94a3b8' }}>
                  {accessDetails?.username || 'Will be provided by admin'}
                </div>
              </div>

              {/* Password — never displayed in UI, delivered via email only */}
              <div>
                <label style={s.label}>Password</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{
                    ...s.value, flex: 1,
                    color: isDark ? '#e2e8f0' : '#0f172a',
                    letterSpacing: '3px',
                    fontFamily: 'ui-monospace, Menlo, monospace',
                  }}>
                    {accessDetails?.has_password
                      ? '**********'
                      : 'Will be provided by admin'}
                  </div>
                  <button
                    onClick={handleRequestCredentials}
                    disabled={requesting || !accessDetails?.has_password}
                    title={accessDetails?.has_password
                      ? 'Email these credentials to your registered address'
                      : 'Credentials not ready yet'}
                    style={{
                      padding: '10px 14px',
                      background: (requesting || !accessDetails?.has_password) ? '#f1f5f9' : '#f0f9ff',
                      border: '1px solid #bae6fd', borderRadius: '8px',
                      cursor: (requesting || !accessDetails?.has_password) ? 'not-allowed' : 'pointer',
                      color: '#0284c7', display: 'flex', alignItems: 'center', gap: '6px',
                      fontSize: '12px', fontWeight: '600',
                      opacity: (requesting || !accessDetails?.has_password) ? 0.6 : 1,
                    }}
                  >
                    <Mail size={14} />
                    {requesting ? 'Sending...' : 'Email me'}
                  </button>
                </div>
                <p style={{ fontSize: '11px', color: '#94a3b8', margin: '6px 0 0' }}>
                  Click &ldquo;Email me&rdquo; to receive it at your registered email.
                </p>
              </div>
            </div>

            {/* Close button */}
            <button
              onClick={onClose}
              style={{
                width: '100%', padding: '12px',
                background: isDark ? '#0f1117' : 'white',
                border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
                borderRadius: '10px', color: isDark ? '#94a3b8' : '#64748b',
                fontSize: '14px', fontWeight: '500', cursor: 'pointer',
              }}
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default ViewAccessModal;