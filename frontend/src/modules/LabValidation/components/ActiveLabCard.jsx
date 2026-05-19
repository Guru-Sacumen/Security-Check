import React from 'react';
import { Monitor, Server, CheckCircle, Trash2, Eye, Database, XCircle, List, Settings, Clock } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';

const DEFAULT_LOGO =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="8" fill="%23e5e7eb"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="10" fill="%236b7280">CX</text></svg>';

const resolveLogoUrl = (logoUrl) => {
  if (!logoUrl) return null;
  if (logoUrl.includes('drive.google.com')) {
    const fileIdMatch = logoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (fileIdMatch) {
      return `https://drive.google.com/thumbnail?id=${fileIdMatch[1]}&sz=w1000`;
    }
    const idMatch = logoUrl.match(/[?&]id=([^&]+)/i);
    if (idMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w1000`;
    }
  }
  if (logoUrl.startsWith('http://') || logoUrl.startsWith('https://') || logoUrl.startsWith('data:')) {
    return logoUrl;
  }
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;
  return `${API_BASE_URL}/${logoUrl.replace(/^\//, '')}`;
};

const resolveDriveFallbackUrl = (url) => {
  const value = String(url || '').trim();
  if (!value) return '';
  const thumbnailMatch = value.match(/https?:\/\/drive\.google\.com\/thumbnail\?id=([^&]+)/i);
  if (thumbnailMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${thumbnailMatch[1]}`;
  }
  const fileMatch = value.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${fileMatch[1]}`;
  }
  return '';
};

const handleLogoLoadError = (event) => {
  const original = event.currentTarget.getAttribute('data-original-src') || '';
  const attemptedFallback = event.currentTarget.getAttribute('data-drive-fallback-applied') === 'true';
  if (!attemptedFallback) {
    const fallbackUrl = resolveDriveFallbackUrl(original || event.currentTarget.src);
    if (fallbackUrl && fallbackUrl !== event.currentTarget.src) {
      event.currentTarget.setAttribute('data-drive-fallback-applied', 'true');
      event.currentTarget.src = fallbackUrl;
      return;
    }
  }
  event.currentTarget.onerror = null;
  event.currentTarget.src = DEFAULT_LOGO;
};

const ActiveLabCard = ({ environment, onRequestCredentials, onTerminate, onViewAccess, onRequestDataGeneration, onViewEndpoints, onModifyEndpoints, showActions = true, onImageClick }) => {  
  const { theme } = useTheme();
  const {
    id,
    name,
    system_name,
    category,
    sandbox_type,
    status,
    data_gen_requested,
    endpoints_change_requested,
    logo_url,
    version,
  } = environment;

  const displayName = system_name || name;
  const logoUrl = resolveLogoUrl(logo_url);
  const isTerminated = status === 'terminated';
  const isTerminatePending = status === 'pending_termination';

  const handleImageClick = (e) => {
    e.stopPropagation();
    // Call the parent's image click handler
    if (onImageClick && logoUrl) {
      onImageClick(logoUrl, displayName);
    }
  };

  // ── Tooltip helper ────────────────────────────────────────────────
  const PendingTooltip = ({ children, message }) => (
    <div
      style={{ position: 'relative', display: 'inline-block', width: '100%' }}
      onMouseEnter={e => {
        const tip = e.currentTarget.querySelector('.lab-tooltip');
        if (tip) tip.style.display = 'block';
      }}
      onMouseLeave={e => {
        const tip = e.currentTarget.querySelector('.lab-tooltip');
        if (tip) tip.style.display = 'none';
      }}
    >
      {children}
      <div className="lab-tooltip" style={{
        display: 'none',
        position: 'absolute',
        bottom: 'calc(100% + 70px)',
        left: '50%',
        transform: 'translateX(-50%)',
        background: '#1a1a1a',
        color: '#ffffff',
        borderRadius: '8px',
        padding: '10px 16px',
        fontSize: '13px',
        fontWeight: '500',
        whiteSpace: 'nowrap',
        zIndex: 9999,
        pointerEvents: 'none',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.1)',
        letterSpacing: '0.3px',
      }}>
        {message}
        <div style={{
          position: 'absolute',
          top: '-6px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 0,
          height: 0,
          borderLeft: '6px solid transparent',
          borderRight: '6px solid transparent',
          borderTop: '6px solid #1a1a1a',
        }} />
      </div>
    </div>
  );

  return (
    <div className="environment-card">
      <div className="lab-catalog-card__header">
        <div className="lab-catalog-card__logo-wrap">
          <img
            src={logoUrl || DEFAULT_LOGO}
            data-original-src={logo_url || ''}
            alt={`${displayName} logo`}
            onError={handleLogoLoadError}
            className="lab-catalog-card__logo"
            onClick={handleImageClick}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <h3 className="lab-catalog-card__name" title={displayName}>{displayName}</h3>
          <div style={{ 
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            color: '#64748b', 
            fontSize: '11px'
          }}>
            {sandbox_type === 'virtual' ? (
              <Monitor size={12} style={{ color: '#3b82f6' }} />
            ) : (
              <Server size={12} style={{ color: '#8b5cf6' }} />
            )}
            <span>{sandbox_type === 'virtual' ? 'Virtual' : 'Live'}{version ? ` · ${version}` : ''}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {/* Endpoints button — virtual sandboxes only */}
          {!isTerminated && !isTerminatePending && status === 'running' && sandbox_type === 'virtual' && onViewEndpoints && (
            <button
              onClick={() => onViewEndpoints(environment)}
              title="View Endpoints"
              style={{
                background: 'rgba(139, 92, 246, 0.1)',
                border: '1px solid #c4b5fd',
                cursor: 'pointer',
                padding: '4px',
                color: '#8b5cf6',
                display: 'flex',
                alignItems: 'center',
                borderRadius: '6px',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(139, 92, 246, 0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(139, 92, 246, 0.1)';
              }}
            >
              <List size={12} />
            </button>
          )}
          {/* Terminate button — hidden when already pending or terminated */}
          {!isTerminated && !isTerminatePending && onTerminate && (
            <button
              onClick={() => onTerminate(id, displayName)}
              title="Request Termination"
              style={{
                background: 'rgba(220, 38, 38, 0.1)',
                border: '1px solid #fca5a5',
                cursor: 'pointer',
                padding: '4px',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                borderRadius: '6px',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(220, 38, 38, 0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(220, 38, 38, 0.1)';
              }}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: '8px' }}>
        <span
          className="status-badge"
          style={{
            background:
              status === 'running'             ? 'rgba(16, 185, 129, 0.1)' :
              status === 'requested'           ? 'rgba(251, 191, 36, 0.1)' :
              status === 'terminated'          ? 'rgba(239, 68, 68, 0.1)' :
              status === 'pending_termination' ? 'rgba(249, 115, 22, 0.1)' :
                                                'rgba(99, 102, 241, 0.1)',
            color:
              status === 'running'             ? '#166534' :
              status === 'requested'           ? '#92400e' :
              status === 'terminated'          ? '#991b1b' :
              status === 'pending_termination' ? '#9a3412' :
                                                '#3730a3',
            padding: '4px 8px',
            borderRadius: '12px',
            fontSize: '10px',
            fontWeight: '600',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            border:
              status === 'running'             ? '1px solid #86efac' :
              status === 'requested'           ? '1px solid #fbbf24' :
              status === 'terminated'          ? '1px solid #fca5a5' :
              status === 'pending_termination' ? '1px solid #fb923c' :
                                                '1px solid #a5b4fc',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {status === 'running' && (
            <div style={{
              width: '4px', height: '4px', borderRadius: '50%',
              background: '#10b981'
            }} />
          )}
          {status === 'terminated' && (
            <XCircle size={8} color="#ef4444" strokeWidth={2} />
          )}
          {status === 'pending_termination' && (
            <Clock size={8} color="#f97316" strokeWidth={2} />
          )}
          {status === 'running'             ? 'Active' :
           status === 'requested'           ? 'Pending' :
           status === 'terminated'          ? 'Terminated' :
           status === 'pending_termination' ? 'Pending Termination' :
           status}
        </span>
      </div>

      {/* View Access button — only for running sandboxes */}
      {!isTerminated && !isTerminatePending && status === 'running' && onViewAccess && (
        <button
          onClick={() => onViewAccess(environment)}
          className="lab-catalog-card__btn"
          style={{
            background: 'rgba(76, 68, 228, 0.1)',
            color: '#4c44e4',
            border: 'none',
            padding: '6px 12px',
            borderRadius: '6px',
            fontSize: '12px',
            fontWeight: '500',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            width: '100%',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(76, 68, 228, 0.2)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(76, 68, 228, 0.1)'; }}
        >
          <Eye size={12} />
          View Access
        </button>
      )}

      {/* Request Data Generation — live sandboxes only, with disabled + tooltip when pending */}
      {!isTerminated && !isTerminatePending && status === 'running' && sandbox_type === 'live' && onRequestDataGeneration && (
        data_gen_requested ? (
          <PendingTooltip message="Data generation already requested — awaiting admin review">
            <button
              onClick={() => {}}
              disabled={true}
              className="lab-catalog-card__btn"
              style={{
                background: 'transparent',
                border: '1px solid #94a3b8',
                color: '#94a3b8',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                width: '100%',
                opacity: 0.6,
                transition: 'all 0.3s ease',
              }}
            >
              <Database size={12} />
              Data Gen Requested
            </button>
          </PendingTooltip>
        ) : (
          <button
            onClick={() => onRequestDataGeneration(environment)}
            className="lab-catalog-card__btn"
            style={{
              background: 'transparent',
              border: '1px solid #f59e0b',
              color: '#f59e0b',
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '500',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              width: '100%',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(245,158,11,0.1)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
          >
            <Database size={12} />
            Request Data Gen
          </button>
        )
      )}

      {/* Modify Endpoints — virtual sandboxes only, with disabled + tooltip when pending */}
      {!isTerminated && !isTerminatePending && status === 'running' && sandbox_type === 'virtual' && onModifyEndpoints && (
        endpoints_change_requested ? (
          <PendingTooltip message="Endpoint change already requested — awaiting admin review">
            <button
              onClick={() => {}}
              disabled={true}
              className="lab-catalog-card__btn"
              style={{
                background: 'transparent',
                border: '1px solid #94a3b8',
                color: '#94a3b8',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'not-allowed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                width: '100%',
                opacity: 0.6,
                transition: 'all 0.3s ease',
              }}
            >
              <Settings size={12} />
              Endpoint Change Req
            </button>
          </PendingTooltip>
        ) : (
          <button
            onClick={() => onModifyEndpoints(environment)}
            className="lab-catalog-card__btn"
            style={{
              background: 'transparent',
              border: '1px solid #6366f1',
              color: '#6366f1',
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '500',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              width: '100%',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.1)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
          >
            <Settings size={12} />
            Modify Endpoints
          </button>
        )
      )}

    </div>
  );
};

export default ActiveLabCard;

// Add gradient shift animation
const style = document.createElement('style');
style.textContent = `
  @keyframes gradientShift {
    0% { background-position: 0% 50%; }
    50% { background-position: 100% 50%; }
    100% { background-position: 0% 50%; }
  }
`;
if (typeof document !== 'undefined' && !document.getElementById('active-lab-animations')) {
  style.id = 'active-lab-animations';
  document.head.appendChild(style);
}