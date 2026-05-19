import React, { useState } from 'react';
import { X, Database, Send } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import labValidationApi from '../services/labValidation.api';

const RequestDataGenerationModal = ({ sandbox, onClose, onSuccess }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!notes.trim()) {
      setError('Please describe the type of test data you need — this field cannot be empty.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await labValidationApi.requestDataGeneration(sandbox.id, notes);
      onSuccess('Data generation request submitted successfully!');
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to submit request.');
    } finally {
      setSubmitting(false);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              width: '40px', height: '40px', borderRadius: '10px',
              background: 'rgba(0,180,216,0.1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Database size={20} color="#00B4D8" />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: isDark ? '#fff' : '#0f172a' }}>
                Request Data Generation
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>
                {sandbox.system_name || sandbox.name}
                {sandbox.connector_type ? ` · ${sandbox.connector_type}` : ''}
              </p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {/* Info banner */}
        <div style={{
          background: isDark ? 'rgba(0,180,216,0.08)' : '#ecfeff',
          border: `1px solid ${isDark ? 'rgba(0,180,216,0.2)' : '#a5f3fc'}`,
          borderRadius: '10px', padding: '12px 14px', marginBottom: '16px',
          fontSize: '13px', color: isDark ? '#67e8f9' : '#0e7490',
        }}>
          Describe the type of test data you need. A request will be submitted to the admin for review.
        </div>

        {error && (
          <div style={{ background: '#fee2e2', color: '#ef4444', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        {/* Notes textarea — fills the scroll area like the endpoint list does in ModifyEndpointsModal */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', marginBottom: '16px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: isDark ? '#94a3b8' : '#64748b', display: 'block', marginBottom: '8px' }}>
            Description
          </label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder="Describe the type of test data you need (e.g. number of records, date range, specific event types)..."
            style={{
              width: '100%', padding: '12px 14px',
              border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
              borderRadius: '10px', fontSize: '14px',
              background: isDark ? '#0f1117' : '#f8fafc',
              color: isDark ? '#e2e8f0' : '#0f172a',
              minHeight: '140px', resize: 'vertical',
              fontFamily: 'inherit', boxSizing: 'border-box',
              lineHeight: 1.5,
            }}
          />
        </div>

        {/* Warning note */}
        <div style={{
          background: isDark ? 'rgba(245,158,11,0.08)' : '#fffbeb',
          border: `1px solid ${isDark ? 'rgba(245,158,11,0.2)' : '#fde68a'}`,
          borderRadius: '10px', padding: '10px 14px', marginBottom: '16px',
          fontSize: '12px', color: isDark ? '#fbbf24' : '#b45309',
        }}>
          ⚠ Additional charges may apply for high-volume data generation.
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={submitting}
          style={{
            width: '100%', padding: '13px',
            background: 'linear-gradient(135deg, #00B4D8 0%, #0284c7 100%)',
            border: 'none', borderRadius: '10px',
            color: 'white', fontSize: '14px', fontWeight: '600',
            cursor: submitting ? 'not-allowed' : 'pointer',
            opacity: submitting ? 0.6 : 1,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
          }}
        >
          <Send size={16} />
          {submitting ? 'Submitting...' : 'Submit Request'}
        </button>

      </div>
    </div>
  );
};

export default RequestDataGenerationModal;