import React, { useState, useEffect } from 'react';
import { X, Settings, Save } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import labValidationApi from '../services/labValidation.api';

const METHOD_COLORS = {
  GET:    { bg: '#dbeafe', color: '#1d4ed8' },
  POST:   { bg: '#dcfce7', color: '#15803d' },
  PUT:    { bg: '#f3e8ff', color: '#7e22ce' },
  PATCH:  { bg: '#fef3c7', color: '#b45309' },
  DELETE: { bg: '#fee2e2', color: '#b91c1c' },
};

const ModifyEndpointsModal = ({ sandbox, onClose, onSuccess, userRole }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const isAdmin = ['ADMIN', 'admin', 'super_admin', 'SUPER_ADMIN'].includes(userRole);

  const [allEndpoints, setAllEndpoints] = useState([]);   // full list from category
  const [selected, setSelected] = useState(new Set());    // indices of checked endpoints
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        let defaults = [];
        
        // 1. Try to use url_endpoints from sandbox/system first
        if (sandbox.url_endpoints) {
          try {
            const parsed = JSON.parse(sandbox.url_endpoints);
            defaults = Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            // If not JSON, split by newlines
            defaults = sandbox.url_endpoints
              .split('\n')
              .filter(line => line.trim())
              .map(line => ({
                method: 'GET',
                path: line.trim(),
                description: '',
                mcp_tool: line.trim().replace(/[^a-zA-Z0-9]/g, '_')
              }));
          }
        }
        
        // 2. Fallback to API call if no url_endpoints
        if (defaults.length === 0) {
          const category = sandbox.connector_type || 'SIEM';
          const defaultRes = await labValidationApi.getDefaultEndpoints(category);
          defaults = defaultRes?.endpoints || [];
        }
        
        setAllEndpoints(defaults);

        // 3. Get current sandbox endpoints to pre-check
        const currentRes = await labValidationApi.getSandboxEndpoints(sandbox.id);
        const currentPaths = new Set(
          (currentRes?.endpoints || []).map(ep => `${ep.method}::${ep.path}`)
        );

        // Pre-select indices that match current endpoints
        const preSelected = new Set();
        defaults.forEach((ep, i) => {
          if (currentPaths.has(`${ep.method}::${ep.path}`)) {
            preSelected.add(i);
          }
        });
        setSelected(preSelected);
      } catch (err) {
        setError('Failed to load endpoints. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [sandbox.id, sandbox.connector_type, sandbox.url_endpoints]);

  const toggle = (index) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(allEndpoints.map((_, i) => i)));
  const clearAll  = () => setSelected(new Set());

  const handleSubmit = async () => {
    // Validate first
    if (selected.size === 0) {
      setError('Please select at least one endpoint.');
      return;
    }

    // Get selected endpoints
    const chosenEndpoints = allEndpoints.filter((_, i) => selected.has(i));

    setSaving(true);
    setError('');
    try {
      if (isAdmin) {
        // Admin: directly update endpoints
        await labValidationApi.updateSandboxEndpoints(sandbox.id, chosenEndpoints);
        onSuccess('Endpoints updated successfully!');
      } else {
        // Regular user: send request with proposed endpoints
        const endpointSummary = chosenEndpoints
          .map(ep => `${ep.method} ${ep.path} — ${ep.description}`)
          .join('\n');
        
        await labValidationApi.modifyEndpoints(sandbox.id, {
          notes: `Endpoint modification requested.\n\nSelected ${chosenEndpoints.length} endpoints:\n${endpointSummary}`,
          proposed_endpoints: chosenEndpoints
        });
        onSuccess('Endpoint modification request submitted successfully!');
      }
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to process request.');
    } finally {
      setSaving(false);
    }
  };

  const s = {
    overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
    modal:   { background: isDark ? '#1a1f2e' : 'white', borderRadius: '16px', padding: '28px', width: '100%', maxWidth: '600px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' },
  };

  return (
    <div style={s.overlay} onClick={onClose}>
      <div style={s.modal} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px'}}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(139,92,246,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Settings size={20} color="#8b5cf6" />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: isDark ? '#fff' : '#0f172a' }}>
                Modify Endpoints
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>
                {sandbox.system_name || sandbox.name} · {sandbox.connector_type || 'SIEM'}
              </p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {/* Info banner */}
        <div style={{ background: isDark ? 'rgba(139,92,246,0.08)' : '#f5f3ff', border: `1px solid ${isDark ? 'rgba(139,92,246,0.2)' : '#ddd6fe'}`, borderRadius: '10px', padding: '12px 14px', marginBottom: '16px', fontSize: '13px', color: isDark ? '#c4b5fd' : '#6d28d9' }}>
          {isAdmin
            ? 'Select which endpoints to enable for this sandbox. Your changes will apply immediately.'
            : 'Select which endpoints you need. A request will be submitted to the admin for review.'}
        </div>

        {error && (
          <div style={{ background: '#fee2e2', color: '#ef4444', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        {/* Select all / clear controls */}
        {!loading && allEndpoints.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              {selected.size} of {allEndpoints.length} selected
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={selectAll} style={{ padding: '4px 10px', fontSize: '12px', fontWeight: '500', border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`, borderRadius: '6px', background: 'transparent', color: '#8b5cf6', cursor: 'pointer' }}>
                Select all
              </button>
              <button onClick={clearAll} style={{ padding: '4px 10px', fontSize: '12px', fontWeight: '500', border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}`, borderRadius: '6px', background: 'transparent', color: '#64748b', cursor: 'pointer' }}>
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Endpoint list */}
        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>Loading endpoints...</div>
          ) : allEndpoints.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>No endpoints available for this connector type.</div>
          ) : (
            allEndpoints.map((ep, i) => {
              const isChecked = selected.has(i);
              const mc = METHOD_COLORS[ep.method] || { bg: '#f1f5f9', color: '#374151' };
              return (
                <div
                  key={i}
                  onClick={() => toggle(i)}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: '12px', minWidth: 0,
                    padding: '12px 14px', borderRadius: '10px', cursor: 'pointer',
                    border: `1px solid ${isChecked ? '#8b5cf6' : isDark ? '#1e293b' : '#e2e8f0'}`,
                    background: isChecked
                      ? isDark ? 'rgba(139,92,246,0.1)' : '#f5f3ff'
                      : isDark ? '#0f1117' : '#f8fafc',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {/* Checkbox */}
                  <div style={{
                    width: '18px', height: '18px', borderRadius: '5px', flexShrink: 0, marginTop: '1px',
                    border: `2px solid ${isChecked ? '#8b5cf6' : isDark ? '#475569' : '#cbd5e1'}`,
                    background: isChecked ? '#8b5cf6' : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    transition: 'all 0.15s',
                  }}>
                    {isChecked && (
                      <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                        <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </div>

                  {/* Content */}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <span style={{ padding: '2px 7px', borderRadius: '4px', fontSize: '11px', fontWeight: '700', background: mc.bg, color: mc.color }}>
                        {ep.method}
                      </span>
                      <code style={{ fontSize: '13px', color: isDark ? '#e2e8f0' : '#0f172a', fontFamily: 'monospace',wordBreak: 'break-word', whiteSpace: 'pre-wrap',overflowWrap: 'break-word',flex: 1,minWidth: 0, maxWidth: '100%',display: 'block' }}>
                        {ep.path}
                      </code>
                    </div>
                    <p style={{ margin: 0, fontSize: '12px', color: '#64748b' }}>{ep.name || ep.description}</p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={saving || loading}
          style={{
            width: '100%', padding: '13px',
            background: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
            border: 'none', borderRadius: '10px',
            color: 'white', fontSize: '14px', fontWeight: '600',
            cursor: (saving || loading) ? 'not-allowed' : 'pointer',
            opacity: (saving || loading) ? 0.6 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
          }}
        >
          <Save size={16} />
          {saving
            ? (isAdmin ? 'Saving...' : 'Submitting...')
            : isAdmin
              ? `Save Changes (${selected.size} endpoints)`
              : `Submit Request (${selected.size} endpoints)`
          }
        </button>

      </div>
    </div>
  );
};

export default ModifyEndpointsModal;