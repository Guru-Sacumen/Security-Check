import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Monitor, Server, CheckCircle, Send } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import Toast from './Toast';
import labValidationApi from '../services/labValidation.api';

const VIRTUAL_BENEFITS = [
  'Pre-loaded sample data for integration testing',
  'API endpoint access for connector validation',
  'Automated test data generation',
];

const LIVE_NOTES = [
  'No automated data generation for live environments',
  'Limited sample data available depending on system permissions',
  'Session duration and data access subject to review',
  'This environment cannot be used for performance testing',
];

const METHOD_COLORS = {
  GET:    { bg: '#dbeafe', color: '#1d4ed8' },
  POST:   { bg: '#dcfce7', color: '#15803d' },
  PUT:    { bg: '#f3e8ff', color: '#7e22ce' },
  PATCH:  { bg: '#fef3c7', color: '#b45309' },
  DELETE: { bg: '#fee2e2', color: '#b91c1c' },
};

const CONNECTOR_TYPES = [
  'SIEM', 'SOAR', 'EDR/XDR', 'ITSM', 'IAM',
  'Cloud Security', 'Network Security', 'Firewall',
  'Monitoring', 'Email Security', 'CNAPP', 'XDR',
];

const ProvisionSandboxModal = ({ onClose, onSubmit }) => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const isDark = theme === 'dark';

  const [sandboxType, setSandboxType] = useState('virtual');
  const [systemName, setSystemName] = useState('');
  const [connectorType, setConnectorType] = useState('SIEM');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState(null);
  const [endpoints, setEndpoints] = useState([]);
  const [selectedEndpoints, setSelectedEndpoints] = useState([]);
  const [customDataVolume, setCustomDataVolume] = useState('');
  const [loadingEndpoints, setLoadingEndpoints] = useState(false);
  const [errors, setErrors] = useState({});
  const [dueDate, setDueDate] = useState('');
  const [dueDateError, setDueDateError] = useState('');
  const [dataVolumeError, setDataVolumeError] = useState('');

  const isVirtual = sandboxType === 'virtual';

  useEffect(() => {
    const fetchEndpoints = async () => {
      setLoadingEndpoints(true);
      try {
        const res = await labValidationApi.getDefaultEndpoints(connectorType);
        setEndpoints(res?.endpoints || []);
        setSelectedEndpoints(res?.endpoints?.map((_, i) => i) || []);
      } catch (err) {
        setEndpoints([]);
      } finally {
        setLoadingEndpoints(false);
      }
    };
    if (isVirtual) fetchEndpoints();
  }, [isVirtual, connectorType]);

  const toggleEndpoint = (index) => {
    setSelectedEndpoints(prev =>
      prev.includes(index) ? prev.filter(i => i !== index) : [...prev, index]
    );
  };

  const validate = () => {
    const newErrors = {};
    if (!systemName.trim()) newErrors.system_name = 'System name is required';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    
    // Validate mandatory due date
    if (!dueDate) {
      setDueDateError('Due date is required');
      return;
    }
    setDueDateError('');
    
    if (customDataVolume && (isNaN(customDataVolume) || parseInt(customDataVolume) > 10000 || parseInt(customDataVolume) < 1)) {
      setDataVolumeError('Data volume must be a number between 1 and 10,000');
      return;
    }
    setDataVolumeError('');
    setIsSubmitting(true);

    try {
      const payload = {
        sandbox_type: sandboxType,
        system_name: systemName,
        connector_type: connectorType,
        priority: 'medium',
        due_date: dueDate || null,
      };

      if (isVirtual) {
        payload.description = `Virtual sandbox request for ${systemName}. Selected ${selectedEndpoints.length} endpoints.${customDataVolume ? ` Custom data volume: ${customDataVolume}` : ''}`;
        payload.selected_endpoints = selectedEndpoints.map(i => endpoints[i]);
        payload.custom_data_volume = customDataVolume ? parseInt(customDataVolume) : null;
      } else {
        payload.description = `Live environment support request for ${systemName}.`;
      }

      const result = await onSubmit(payload);
      const ticketId = result?.ticket_id;

      setToast({
        type: 'success',
        message: `Sandbox for ${systemName} submitted successfully.${ticketId ? ` Ticket #${ticketId} created.` : ''}`
      });

      setTimeout(() => {
        onClose();
      }, 2000);

    } catch (err) {
      let errorMessage = 'Failed to provision sandbox. Please try again.';
      if (err.response?.data?.detail?.message) errorMessage = err.response.data.detail.message;
      else if (err.response?.data?.message) errorMessage = err.response.data.message;
      setToast({ type: 'error', message: errorMessage });
    } finally {
      setIsSubmitting(false);
    }
  };

  const s = {
    overlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
    modal: { background: isDark ? '#1a1f2e' : 'white', borderRadius: '16px', padding: '28px', width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' },
    label: { fontSize: '11px', fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: '12px', display: 'block' },
    typeCard: { flex: 1, padding: '16px', border: `2px solid ${isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '12px', cursor: 'pointer', background: isDark ? '#0f1117' : 'white', display: 'flex', flexDirection: 'column', gap: '6px', transition: 'all 0.2s ease' },
    typeCardActive: { borderColor: '#6366f1', background: isDark ? 'rgba(99,102,241,0.1)' : '#f5f3ff' },
    infoBox: { background: isDark ? '#0f1117' : '#f8fafc', border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '10px', padding: '16px', marginBottom: '16px' },
    input: { width: '100%', padding: '10px 12px', border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '8px', background: isDark ? '#0f1117' : 'white', color: isDark ? '#fff' : '#0f172a', fontSize: '14px', boxSizing: 'border-box' },
    select: { width: '100%', padding: '10px 12px', border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '8px', background: isDark ? '#0f1117' : 'white', color: isDark ? '#fff' : '#0f172a', fontSize: '14px', boxSizing: 'border-box' },
    error: { color: '#ef4444', fontSize: '12px', marginTop: '4px' },
    submitBtn: { width: '100%', padding: '14px', background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)', border: 'none', borderRadius: '10px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: isSubmitting ? 'not-allowed' : 'pointer', opacity: isSubmitting ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '20px' },
  };

  return (
    <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <div style={s.overlay} onClick={onClose}>
        <div style={s.modal} onClick={e => e.stopPropagation()}>

          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: isDark ? '#fff' : '#0f172a' }}>
              Provision New Sandbox
            </h2>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
              <X size={20} />
            </button>
          </div>

          {/* System Name */}
          <div style={{ marginBottom: '20px' }}>
            <label style={s.label}>System Name <span style={{ color: '#ef4444' }}>*</span></label>
            <input
              type="text" style={s.input} value={systemName}
              onChange={e => { setSystemName(e.target.value); setErrors({}); }}
              placeholder="e.g. Splunk Enterprise Security"
            />
            {errors.system_name && <div style={s.error}>{errors.system_name}</div>}
          </div>

          {/* Environment Type */}
          <label style={s.label}>Select Environment Type <span style={{ color: '#ef4444' }}>*</span></label>
          <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
            <div style={{ ...s.typeCard, ...(isVirtual ? s.typeCardActive : {}) }} onClick={() => setSandboxType('virtual')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Monitor size={18} color={isVirtual ? '#6366f1' : '#64748b'} />
                <span style={{ fontWeight: '700', fontSize: '14px', color: isDark ? '#fff' : '#0f172a' }}>Virtual Sandbox</span>
              </div>
              <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>Automated test data. Isolated environment.</p>
            </div>
            <div style={{ ...s.typeCard, ...(!isVirtual ? s.typeCardActive : {}) }} onClick={() => setSandboxType('live')}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Server size={18} color={!isVirtual ? '#6366f1' : '#64748b'} />
                <span style={{ fontWeight: '700', fontSize: '14px', color: isDark ? '#fff' : '#0f172a' }}>Live Environment</span>
              </div>
              <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>Limited sample records. Processed as support request.</p>
            </div>
          </div>

          {/* Connector Type — shown for BOTH */}
          <div style={{ marginBottom: '20px' }}>
            <label style={s.label}>Connector Type <span style={{ color: '#ef4444' }}>*</span></label>
            <select style={s.select} value={connectorType} onChange={e => setConnectorType(e.target.value)}>
              {CONNECTOR_TYPES.map(ct => (
                <option key={ct} value={ct}>{ct}</option>
              ))}
            </select>
          </div>

          {/* Due Date — Mandatory for BOTH */}
          <div style={{ marginBottom: '20px' }}>
            <label style={s.label}>Due Date <span style={{ color: '#ef4444' }}>*</span></label>
            <input
              type="date"
              value={dueDate}
              min={new Date().toISOString().split('T')[0]}
              onChange={e => { setDueDate(e.target.value); setDueDateError(''); }}
              style={{ width: '100%', padding: '10px 12px', border: `1px solid ${dueDateError ? '#ef4444' : isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '8px', fontSize: '14px', background: isDark ? '#0f1117' : 'white', color: isDark ? '#fff' : '#0f172a', boxSizing: 'border-box' }}
            />
            {dueDateError && <p style={{ color: '#ef4444', fontSize: '12px', margin: '4px 0 0' }}>{dueDateError}</p>}
          </div>

          {/* ── VIRTUAL ── */}
          {isVirtual && (
            <>
              <div style={s.infoBox}>
                <label style={s.label}>Select Endpoints for Testing <span style={{ color: '#ef4444' }}>*</span></label>
                <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#64748b' }}>
                  Choose which API endpoints you want available in your sandbox.
                </p>
                {loadingEndpoints ? (
                  <p style={{ fontSize: '13px', color: '#94a3b8' }}>Loading endpoints...</p>
                ) : endpoints.length === 0 ? (
                  <p style={{ fontSize: '13px', color: '#94a3b8' }}>No endpoints available for this category.</p>
                ) : (
                  endpoints.map((ep, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0,padding: '10px 0', borderBottom: i < endpoints.length - 1 ? `1px solid ${isDark ? '#1e293b' : '#f1f5f9'}` : 'none' }}>
                      <input type="checkbox" checked={selectedEndpoints.includes(i)} onChange={() => toggleEndpoint(i)} style={{ marginTop: '3px', cursor: 'pointer', accentColor: '#6366f1' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                          <span style={{ padding: '2px 7px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', background: METHOD_COLORS[ep.method]?.bg || '#f1f5f9', color: METHOD_COLORS[ep.method]?.color || '#374151' }}>
                            {ep.method}
                          </span>
                          <code style={{ fontSize: '13px', color: isDark ? '#e2e8f0' : '#0f172a',wordBreak: 'break-word',whiteSpace: 'pre-wrap',overflowWrap: 'break-word', flex: 1, minWidth: 0, maxWidth: '100%', display: 'block'}}>{ep.path}</code>
                        </div>
                        <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>{ep.description}</p>
                        {ep.mcp_tool && <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#8b5cf6' }}>MCP: <code>{ep.mcp_tool}</code></p>}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div style={s.infoBox}>
                <label style={s.label}>Data Volume</label>
                <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#64748b' }}>
                  Limited sample records available for testing. Additional charges applicable for higher data generation.
                </p>
                <input
                  type="number" min="1" max="10000"
                  value={customDataVolume}
                  onChange={e => { setCustomDataVolume(e.target.value); setDataVolumeError(''); }}
                  placeholder="e.g. 500 (max 10,000)"
                  style={{ width: '100%', padding: '10px 12px', border: `1px solid ${dataVolumeError ? '#ef4444' : isDark ? '#1e293b' : '#e2e8f0'}`, borderRadius: '8px', fontSize: '14px', background: isDark ? '#0f1117' : 'white', color: isDark ? '#fff' : '#0f172a', boxSizing: 'border-box' }}
                />
                {dataVolumeError && <p style={{ color: '#ef4444', fontSize: '12px', margin: '4px 0 0' }}>{dataVolumeError}</p>}
              </div>
            </>
          )}

          {/* ── LIVE ── */}
          {!isVirtual && (
            <>
            </>
          )}

          {/* Dialogue Boxes - MOVED TO END FOR BOTH */}
          {isVirtual && (
            <div style={s.infoBox}>
              <label style={s.label}>What you'll get</label>
              {VIRTUAL_BENEFITS.map((b, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: i < VIRTUAL_BENEFITS.length - 1 ? '8px' : 0 }}>
                  <CheckCircle size={16} color="#10b981" />
                  <span style={{ fontSize: '13px', color: isDark ? '#e2e8f0' : '#374151' }}>{b}</span>
                </div>
              ))}
            </div>
          )}

          {!isVirtual && (
            <>
              <div style={{ ...s.infoBox, borderLeft: '4px solid #6366f1' }}>
                <label style={s.label}>Live Environment — Support Request</label>
                <p style={{ margin: 0, fontSize: '13px', color: isDark ? '#e2e8f0' : '#374151', lineHeight: '1.6' }}>
                  Live environment access requires manual provisioning and security review. Limited sample data available depending on system permissions.
                </p>
                <p style={{ margin: '10px 0 0', fontSize: '13px', color: isDark ? '#e2e8f0' : '#374151' }}>
                  This request will be submitted as a <strong>Support Ticket</strong>.
                </p>
              </div>
              <div style={{ ...s.infoBox, background: isDark ? 'rgba(245,158,11,0.05)' : '#fffbeb', border: `1px solid ${isDark ? '#44380a' : '#fde68a'}` }}>
                <label style={{ ...s.label, color: '#b45309' }}>Important Notes</label>
                {LIVE_NOTES.map((note, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: i < LIVE_NOTES.length - 1 ? '8px' : 0 }}>
                    <span style={{ color: '#ef4444', fontSize: '16px', lineHeight: '1.2' }}>•</span>
                    <span style={{ fontSize: '13px', color: isDark ? '#fcd34d' : '#92400e' }}>{note}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Submit */}
          <button onClick={handleSubmit} disabled={isSubmitting} style={s.submitBtn}>
            <Send size={16} />
            {isSubmitting ? 'Submitting...' : !isVirtual ? 'Submit Support Request' : 'Provision Sandbox'}
          </button>

        </div>
      </div>
    </>
  );
};

export default ProvisionSandboxModal;