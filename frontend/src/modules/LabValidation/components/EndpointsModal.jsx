import React, { useState, useEffect } from 'react';
import { X, Copy, Check, ExternalLink } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';
import labValidationApi from '../services/labValidation.api';
import { logError, copyToClipboard } from '../../../common/utils/errorHandler';

const MethodBadge = ({ method }) => {
  const colors = {
    GET:    { bg: '#dbeafe', color: '#1d4ed8', border: '#93c5fd' },
    POST:   { bg: '#dcfce7', color: '#15803d', border: '#86efac' },
    PATCH:  { bg: '#fef3c7', color: '#b45309', border: '#fcd34d' },
    DELETE: { bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5' },
    PUT:    { bg: '#f3e8ff', color: '#7e22ce', border: '#d8b4fe' },
  };
  const c = colors[method] || colors.GET;
  return (
    <span style={{
      padding: '3px 8px', borderRadius: '6px', fontSize: '11px',
      fontWeight: '700', letterSpacing: '0.5px',
      background: c.bg, color: c.color, border: `1px solid ${c.border}`,
      minWidth: '52px', textAlign: 'center', display: 'inline-block',
    }}>
      {method}
    </span>
  );
};

const EndpointsModal = ({ sandbox, onClose }) => {
  const { theme } = useTheme();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    const fetch = async () => {
      try {
        setLoading(true);
        const res = await labValidationApi.getSandboxEndpoints(sandbox.id);
        
        // Use url_endpoints from system if available
        if (sandbox.url_endpoints && !res?.endpoints) {
          // Parse url_endpoints - could be JSON or plain text
          let endpoints = [];
          try {
            const parsed = JSON.parse(sandbox.url_endpoints);
            endpoints = Array.isArray(parsed) ? parsed : [parsed];
          } catch {
            // If not JSON, treat as plain text and split by newlines
            endpoints = sandbox.url_endpoints.split('\n').filter(line => line.trim()).map(line => ({
              method: 'GET',
              path: line.trim(),
              description: '',
              full_url: (sandbox.api_link || '') + line.trim(),
              mcp_tool: line.trim().replace(/[^a-zA-Z0-9]/g, '_')
            }));
          }
          
          setData({
            base_url: sandbox.api_link || res?.base_url || '',
            endpoints: endpoints
          });
        } else {
          setData(res);
        }
      } catch (err) {
        logError('EndpointsModal.fetchEndpoints', err);
        // Fallback to system url_endpoints if API fails
        if (sandbox.url_endpoints) {
          try {
            const endpoints = sandbox.url_endpoints.split('\n').filter(line => line.trim()).map(line => ({
              method: 'GET',
              path: line.trim(),
              description: '',
              full_url: (sandbox.api_link || '') + line.trim(),
              mcp_tool: line.trim().replace(/[^a-zA-Z0-9]/g, '_')
            }));
            setData({
              base_url: sandbox.api_link || '',
              endpoints: endpoints
            });
          } catch {
            setData(null);
          }
        }
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, [sandbox.id, sandbox.url_endpoints, sandbox.api_link]);

  const handleCopy = async (text, index) => {
    const success = await copyToClipboard(text, 'EndpointsModal.handleCopy');
    if (success) {
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 2000);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0,
      background: 'rgba(0,0,0,0.6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000,
    }} onClick={onClose}>
      <div style={{
        background: isDark ? '#1a1f2e' : 'white',
        borderRadius: '16px', padding: '28px',
        width: '100%', maxWidth: '580px',
        maxHeight: '85vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: isDark ? '#fff' : '#0f172a' }}>
              {sandbox.system_name || sandbox.name} — Endpoints
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
              REST API URLs and MCP Tool Names available in your sandbox.
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {/* URL - always show, with placeholder if empty */}
        <div style={{
          background: isDark ? '#0f1117' : '#f8fafc',
          border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
          borderRadius: '8px', padding: '10px 14px',
          marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: '600' }}>URL</span>
          <span style={{ 
            fontSize: '13px', 
            color: data?.base_url ? '#00B4D8' : '#94a3b8', 
            fontFamily: 'monospace', 
            flex: 1 
          }}>
            {data?.base_url || 'Will be provided by admin'}
          </span>
          {data?.base_url && (
            <a 
              href={data.base_url} 
              target="_blank" 
              rel="noreferrer"
              style={{ 
                color: '#00B4D8', 
                padding: '8px', 
                background: '#f0f9ff', 
                borderRadius: '6px', 
                border: '1px solid #bae6fd', 
                display: 'flex',
                cursor: 'pointer'
              }}
              title="Open URL"
            >
              <ExternalLink size={14} />
            </a>
          )}
        </div>

        {/* Endpoints list */}
        <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
              Loading endpoints...
            </div>
          ) : data?.endpoints?.length > 0 ? (
            data.endpoints.map((ep, i) => (
              <div key={i} style={{
                background: isDark ? '#0f1117' : '#f8fafc',
                border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
                borderRadius: '10px', padding: '14px 16px',
              }}>
                {/* Method + Path */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px', minWidth: 0 }}>
                  <MethodBadge method={ep.method} />
                  <code style={{
                    fontSize: '13px', color: isDark ? '#e2e8f0' : '#0f172a',
                    fontFamily: 'monospace', flex: 1, minWidth: 0,
                    wordBreak: 'break-word', whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
                    maxWidth: '100%', display: 'block'
                  }}>
                    {ep.path}
                  </code>
                  <button
                    onClick={() => handleCopy(ep.full_url, i)}
                    title="Copy full URL"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
                  >
                    {copiedIndex === i ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                  </button>
                </div>

                {/* Endpoint Name */}
                <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
                  {ep.name || ep.description}
                </p>
              </div>
            ))
          ) : (
            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
              No endpoints available for this sandbox.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EndpointsModal;