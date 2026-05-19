import React from 'react';
import { Monitor, Server, Trash2, Mail, CheckCircle } from 'lucide-react';
import { useTheme } from '../../../contexts/ThemeContext';

const StatusBadge = ({ status }) => {
  const map = {
    requested:  { color: '#f59e0b', bg: '#fef3c7', label: 'Requested' },
    running:    { color: '#10b981', bg: '#d1fae5', label: 'Active' },
    syncing:    { color: '#3b82f6', bg: '#dbeafe', label: 'Syncing' },
    terminated: { color: '#ef4444', bg: '#fee2e2', label: 'Terminated' },
  };
  const s = map[status] || { color: '#64748b', bg: '#f1f5f9', label: status };
  return (
    <span style={{
      padding: '4px 10px', borderRadius: '20px', fontSize: '11px',
      fontWeight: '700', color: s.color, background: s.bg,
      textTransform: 'uppercase', letterSpacing: '0.5px',
    }}>
      {s.label}
    </span>
  );
};

const EnvironmentCard = ({ environment, onRequestCredentials, onTerminate }) => {
  const { theme } = useTheme();
  const {
    id, system_name, name, sandbox_type, status,
    environment_url, created_at,
  } = environment;

  const displayName = system_name || name || 'Unknown System';
  const isVirtual = sandbox_type === 'virtual';
  const isTerminated = status === 'terminated';

  return (
    <div style={{
      background: theme === 'dark' ? '#1a1f2e' : '#ffffff',
      border: theme === 'dark' ? '1px solid #1e293b' : '1px solid #e2e8f0',
      borderRadius: '12px',
      padding: '20px',
      display: 'flex',
      flexDirection: 'column',
      gap: '16px',
      opacity: isTerminated ? 0.6 : 1,
    }}>

      {/* Header row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Icon */}
          <div style={{
            width: '40px', height: '40px', borderRadius: '10px',
            background: isVirtual ? 'rgba(99,102,241,0.1)' : 'rgba(0,180,216,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            {isVirtual
              ? <Monitor size={18} color="#6366f1" />
              : <Server size={18} color="#00B4D8" />
            }
          </div>
          {/* Name + type */}
          <div>
            <div style={{
              fontWeight: '700', fontSize: '15px',
              color: theme === 'dark' ? '#ffffff' : '#0f172a',
            }}>
              {displayName}
            </div>
            <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
              {isVirtual ? 'Virtual Sandbox' : 'Live Environment'}
            </div>
          </div>
        </div>

        {/* Actions — terminate button */}
        {!isTerminated && onTerminate && (
          <button
            onClick={() => onTerminate(id, displayName)}
            title="Terminate"
            style={{
              background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '8px', padding: '6px 8px', cursor: 'pointer',
              color: '#ef4444', display: 'flex', alignItems: 'center',
            }}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>

      {/* Status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <StatusBadge status={status} />
        {environment_url && (
          <span style={{ fontSize: '12px', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {environment_url}
          </span>
        )}
      </div>

      {/* Created at */}
      {created_at && (
        <div style={{ fontSize: '12px', color: '#94a3b8' }}>
          Requested: {new Date(created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
        </div>
      )}

      {/* Request Credentials button */}
      {!isTerminated && onRequestCredentials && (
        <button
          onClick={() => onRequestCredentials(id, displayName)}
          style={{
            width: '100%', padding: '10px 16px',
            background: 'transparent',
            border: `1px solid ${theme === 'dark' ? '#1e293b' : '#e2e8f0'}`,
            borderRadius: '8px',
            color: theme === 'dark' ? '#94a3b8' : '#374151',
            fontSize: '13px', fontWeight: '600',
            cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.background = '#00B4D8';
            e.currentTarget.style.color = 'white';
            e.currentTarget.style.borderColor = '#00B4D8';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = theme === 'dark' ? '#94a3b8' : '#374151';
            e.currentTarget.style.borderColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
          }}
        >
          <Mail size={14} />
          Request Credentials
        </button>
      )}
    </div>
  );
};

export default EnvironmentCard;