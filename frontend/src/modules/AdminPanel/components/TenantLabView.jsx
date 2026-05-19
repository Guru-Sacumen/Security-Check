import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Eye, EyeOff, Copy, Check } from 'lucide-react';
import { normalizeApiOrigin } from '../../../common/utils/apiUtils';
import { useSuperAdminPermissions } from '../../../common/hooks/useSuperAdminPermissions';
import { copyToClipboard } from '../../../common/utils/errorHandler';

const API_BASE = normalizeApiOrigin();
const getAuthHeaders = (token) => token ? { Authorization: `Bearer ${token}` } : {};

// ── localStorage key for review decisions ─────────────────────────────────────
const STORAGE_KEY = 'lab_admin_reviewed_tickets';

const loadReviewed = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
};

const saveReviewed = (map) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* quota */ }
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const extractEmailFromDescription = (description) => {
  if (!description) return null;
  const match = description.match(/Requested By:\s*([^\n]+)/i);
  return match ? match[1].trim() : null;
};

const extractEndpointsFromDescription = (description) => {
  if (!description) return [];
  const lines = description.split('\n');
  const endpoints = [];
  let inSection = false;
  for (const line of lines) {
    if (line.match(/Proposed Endpoints/i)) { inSection = true; continue; }
    if (inSection && line.trim().match(/^(GET|POST|PUT|PATCH|DELETE)\s+\//i)) {
      const parts = line.trim().split(/\s+—\s+/);
      const mp = parts[0].trim().split(/\s+/);
      endpoints.push({ method: mp[0], path: mp[1] || '', description: parts[1] || '' });
    }
    if (inSection && line.trim() === '' && endpoints.length > 0) break;
  }
  return endpoints;
};

// ── UI Components ─────────────────────────────────────────────────────────────

const StatusBadge = ({ status }) => {
  const map = {
    requested:           { color: '#92400e', bg: '#fef3c7', border: '#fbbf24', label: 'Requested' },
    running:             { color: '#065f46', bg: '#d1fae5', border: '#6ee7b7', label: 'Active' },
    syncing:             { color: '#1e40af', bg: '#dbeafe', border: '#93c5fd', label: 'Syncing' },
    terminated:          { color: '#991b1b', bg: '#fee2e2', border: '#fca5a5', label: 'Terminated' },
    pending_termination: { color: '#9a3412', bg: '#ffedd5', border: '#fb923c', label: 'Pending Termination' },
  };
  const s = map[status] || { color: '#374151', bg: '#f3f4f6', border: '#d1d5db', label: status };
  return (
    <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600', color: s.color, background: s.bg, border: `1px solid ${s.border}`, whiteSpace: 'nowrap', display: 'inline-block' }}>
      {s.label}
    </span>
  );
};

const TypeBadge = ({ type }) => (
  <span style={{ padding: '3px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: '500', color: type === 'virtual' ? '#1d4ed8' : '#6d28d9', background: type === 'virtual' ? '#eff6ff' : '#f5f3ff', border: `1px solid ${type === 'virtual' ? '#bfdbfe' : '#ddd6fe'}` }}>
    {type === 'virtual' ? 'Virtual' : 'Live'}
  </span>
);

const TicketStatusPill = ({ status }) => {
  const map = {
    'To Do':       { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' },
    'In Progress': { bg: '#fefce8', color: '#854d0e', border: '#fde047' },
    'Resolved':    { bg: '#f0fdf4', color: '#15803d', border: '#86efac' },
    'Closed':      { bg: '#f3f4f6', color: '#6b7280', border: '#d1d5db' },
    'Backlog':     { bg: '#faf5ff', color: '#7e22ce', border: '#ddd6fe' },
  };
  const s = map[status] || { bg: '#f3f4f6', color: '#6b7280', border: '#d1d5db' };
  return (
    <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '500', background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>
      {status}
    </span>
  );
};

const PriorityPill = ({ priority }) => {
  const map = {
    HIGH:     { bg: '#fef2f2', color: '#b91c1c', border: '#fca5a5' },
    MEDIUM:   { bg: '#fefce8', color: '#854d0e', border: '#fde047' },
    LOW:      { bg: '#f9fafb', color: '#6b7280', border: '#e5e7eb' },
    CRITICAL: { bg: '#fdf2f8', color: '#9d174d', border: '#f9a8d4' },
  };
  const s = map[priority] || { bg: '#f9fafb', color: '#6b7280', border: '#e5e7eb' };
  return (
    <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: '600', background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>
      {priority}
    </span>
  );
};

const MethodBadge = ({ method }) => {
  const map = {
    GET:    { bg: '#dbeafe', color: '#1d4ed8' },
    POST:   { bg: '#dcfce7', color: '#15803d' },
    PUT:    { bg: '#f3e8ff', color: '#7e22ce' },
    PATCH:  { bg: '#fef3c7', color: '#b45309' },
    DELETE: { bg: '#fee2e2', color: '#b91c1c' },
  };
  const s = map[method] || { bg: '#f1f5f9', color: '#374151' };
  return (
    <span style={{ padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: '700', background: s.bg, color: s.color }}>
      {method}
    </span>
  );
};

const ReviewedPill = ({ decision }) => {
  const isApproved = decision === 'approved';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: '600', background: isApproved ? '#f0fdf4' : '#fef2f2', color: isApproved ? '#15803d' : '#b91c1c', border: `1px solid ${isApproved ? '#86efac' : '#fca5a5'}` }}>
      {isApproved ? (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
      )}
      {isApproved ? 'Approved' : 'Declined'}
    </span>
  );
};

const ActionBtn = ({ label, onClick, variant = 'default', disabled = false }) => {
  const variants = {
    approve: { bg: '#f0fdf4', border: '#86efac', color: '#15803d', hoverBg: '#dcfce7' },
    danger:  { bg: '#fff1f2', border: '#fda4af', color: '#be123c', hoverBg: '#ffe4e6' },
    edit:    { bg: '#eff6ff', border: '#93c5fd', color: '#1e40af', hoverBg: '#dbeafe' },
    default: { bg: '#f8fafc', border: '#e2e8f0', color: '#374151', hoverBg: '#f1f5f9' },
  };
  const v = variants[variant];
  const [hovered, setHovered] = useState(false);
  return (
    <button onClick={onClick} disabled={disabled}
      onMouseEnter={() => !disabled && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ padding: '5px 12px', fontSize: '12px', fontWeight: '500', cursor: disabled ? 'not-allowed' : 'pointer', borderRadius: '6px', border: `1px solid ${v.border}`, background: hovered ? v.hoverBg : v.bg, color: v.color, opacity: disabled ? 0.5 : 1, transition: 'background 0.15s' }}>
      {label}
    </button>
  );
};

const ReviewActions = ({ onApprove, onReject, disabled }) => {
  const [aHov, setAHov] = useState(false);
  const [rHov, setRHov] = useState(false);
  return (
    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
      <button onClick={onApprove} disabled={disabled}
        onMouseEnter={() => !disabled && setAHov(true)} onMouseLeave={() => setAHov(false)}
        style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '500', border: '1px solid #86efac', background: aHov ? '#dcfce7' : '#f0fdf4', color: '#15803d', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, transition: 'background 0.15s' }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
        Approve
      </button>
      <button onClick={onReject} disabled={disabled}
        onMouseEnter={() => !disabled && setRHov(true)} onMouseLeave={() => setRHov(false)}
        style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '5px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: '500', border: '1px solid #e2e8f0', background: rHov ? '#f1f5f9' : '#f8fafc', color: '#6b7280', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, transition: 'background 0.15s' }}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        Decline
      </button>
    </div>
  );
};

const th = { padding: '11px 16px', textAlign: 'left', fontSize: '11px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', background: '#f9fafb', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' };
const td = { padding: '14px 16px', fontSize: '13px', color: '#111827', borderBottom: '1px solid #f3f4f6', verticalAlign: 'middle' };
const EmptyState = ({ message, colSpan = 10 }) => (
  <tr><td colSpan={colSpan} style={{ padding: '48px', textAlign: 'center', color: '#9ca3af', fontSize: '14px' }}>{message}</td></tr>
);

const TABS = [
  { key: 'all',       label: 'All Sandboxes',     d: 'M4 6h16M4 12h16M4 18h16' },
  { key: 'requested', label: 'Lab Requests',       d: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
  { key: 'terminate', label: 'Terminate Requests', d: 'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636' },
  { key: 'endpoints', label: 'Endpoint Changes',   d: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' },
  { key: 'datagen',   label: 'Data Generation',    d: 'M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4' },
];

const ACTIVE_STATUSES = ['To Do', 'In Progress', 'Backlog'];

// ── Main Component ────────────────────────────────────────────────────────────
const TenantLabView = ({ tenantId, token }) => {
  const { hasPermission } = useSuperAdminPermissions();
  const [activeTab, setActiveTab] = useState('all');
  const [sandboxes, setSandboxes] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = useState('active');
  // Persisted review decisions: { [ticketId]: 'approved' | 'declined' }
  const [reviewed, setReviewed] = useState(() => loadReviewed());
  
  // Approval modal state
  const [approvalModal, setApprovalModal] = useState({ open: false, sandbox: null });
  const [approvalForm, setApprovalForm] = useState({ access_url: '', access_username: '', access_password: '' });
  const [approvalError, setApprovalError] = useState('');
  const [showApprovalPassword, setShowApprovalPassword] = useState(false);
  const [approving, setApproving] = useState(false);
  
  // Edit access modal state
  const [editAccessModal, setEditAccessModal] = useState({ open: false, sandbox: null });
  const [editAccessForm, setEditAccessForm] = useState({ access_url: '', access_username: '' });
  const [updating, setUpdating] = useState(false);

  // Reveal-credentials modal state
  const [revealModal, setRevealModal] = useState({ open: false, sandbox: null });
  const [revealData, setRevealData] = useState(null);        // { access_url, access_username, access_password }
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealError, setRevealError] = useState('');
  const [revealShowPwd, setRevealShowPwd] = useState(false);
  const [revealCopied, setRevealCopied] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sandboxRes, ticketRes] = await Promise.all([
        axios.get(`${API_BASE}/lab/admin/sandbox?tenant_id=${tenantId}&limit=100`, { headers: getAuthHeaders(token), withCredentials: true }),
        axios.get(`${API_BASE}/support/tickets?tenant_id=${tenantId}&page=1&page_size=100`, { headers: getAuthHeaders(token), withCredentials: true }),
      ]);
      setSandboxes(sandboxRes.data?.data || []);
      const allTickets = ticketRes.data?.tickets || [];
      setTickets(allTickets.filter(t =>
        t.module_reference?.module === 'Lab' || t.module_reference?.module === 'lab'
      ));
    } catch { setError('Failed to load lab data.'); }
    finally { setLoading(false); }
  }, [tenantId, token]);

  useEffect(() => { if (tenantId) fetchData(); }, [tenantId, fetchData]);
  useEffect(() => { setTicketStatusFilter('active'); }, [activeTab]);

  // ── Handlers ─────────────────────────────────────────────────────────────────
  const handleStatus = async (sandboxId, status) => {
    setSaving(sandboxId);
    try {
      await axios.patch(`${API_BASE}/lab/admin/sandbox/${sandboxId}`, { status }, { headers: getAuthHeaders(token), withCredentials: true });
      await fetchData();
    } catch { setError('Failed to update status.'); }
    finally { setSaving(null); }
  };

  // Open approval modal
  const openApprovalModal = (sandbox) => {
    setApprovalForm({ access_url: '', access_username: '', access_password: '' });
    setApprovalError('');
    setShowApprovalPassword(false);
    setApprovalModal({ open: true, sandbox });
  };
  
  // Open edit access modal
  const openEditAccessModal = (sandbox) => {
    setEditAccessForm({ 
      access_url: sandbox.access_url || '', 
      access_username: sandbox.access_username || '' 
    });
    setEditAccessModal({ open: true, sandbox });
  };

  // Validation for the approval form
  const validateApprovalForm = () => {
    const url = approvalForm.access_url.trim();
    const username = approvalForm.access_username.trim();
    const password = approvalForm.access_password;

    if (!url) return 'URL is required.';
    try {
      // Must be a valid absolute http/https URL
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return 'URL must start with http:// or https://';
    } catch {
      return 'Please enter a valid URL (e.g. https://api.example.com).';
    }
    if (!username) return 'Username is required.';
    if (username.length < 2) return 'Username must be at least 2 characters.';
    if (!password) return 'Password is required.';
    return '';
  };

  // Handle approval with credentials
  const handleApprove = async () => {
    const msg = validateApprovalForm();
    if (msg) {
      setApprovalError(msg);
      return;
    }
    setApprovalError('');
    setApproving(true);
    try {
      await axios.post(
        `${API_BASE}/lab/admin/sandbox/${approvalModal.sandbox.id}/approve`,
        {
          access_url: approvalForm.access_url.trim(),
          access_username: approvalForm.access_username.trim(),
          access_password: approvalForm.access_password,
        },
        { headers: getAuthHeaders(token), withCredentials: true }
      );
      setApprovalModal({ open: false, sandbox: null });
      await fetchData();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = (detail && (detail.message || detail)) || 'Failed to approve sandbox.';
      setApprovalError(typeof msg === 'string' ? msg : 'Failed to approve sandbox.');
    } finally {
      setApproving(false);
    }
  };
  
  // Open reveal-credentials modal and fetch decrypted password
  const openRevealModal = async (sandbox) => {
    setRevealModal({ open: true, sandbox });
    setRevealData(null);
    setRevealError('');
    setRevealShowPwd(false);
    setRevealCopied('');
    setRevealLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/lab/admin/sandbox/${sandbox.id}/credentials`,
        { headers: getAuthHeaders(token), withCredentials: true }
      );
      setRevealData(res.data);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = (detail && (detail.message || detail)) || 'Failed to load credentials.';
      setRevealError(typeof msg === 'string' ? msg : 'Failed to load credentials.');
    } finally {
      setRevealLoading(false);
    }
  };

  const closeRevealModal = () => {
    setRevealModal({ open: false, sandbox: null });
    setRevealData(null);
    setRevealError('');
    setRevealShowPwd(false);
    setRevealCopied('');
  };

  const copyToClipboardLocal = async (value, field) => {
    if (!value) return;
    const success = await copyToClipboard(value, 'TenantLabView.copyToClipboard');
    if (success) {
      setRevealCopied(field);
      setTimeout(() => setRevealCopied(''), 1500);
    }
  };

  // Handle update access details
  const handleUpdateAccess = async () => {
    if (!editAccessForm.access_url.trim() || !editAccessForm.access_username.trim()) {
      setError('URL and Username are required.');
      return;
    }
    setUpdating(true);
    try {
      await axios.patch(
        `${API_BASE}/lab/admin/sandbox/${editAccessModal.sandbox.id}/access`,
        { access_url: editAccessForm.access_url.trim(), access_username: editAccessForm.access_username.trim() },
        { headers: getAuthHeaders(token), withCredentials: true }
      );
      setEditAccessModal({ open: false, sandbox: null });
      await fetchData();
    } catch {
      setError('Failed to update access details.');
    } finally {
      setUpdating(false);
    }
  };

  const doReview = async (ticketId, sandboxId, action) => {
    setSaving(ticketId);
    try {
      await axios.post(
        `${API_BASE}/lab/admin/sandbox/${sandboxId}/${action}`,
        {},
        { headers: getAuthHeaders(token), withCredentials: true }
      );
      const decision = action.startsWith('approve') ? 'approved' : 'declined';
      const next = { ...reviewed, [ticketId]: decision };
      setReviewed(next);
      saveReviewed(next);
      await fetchData();      
    } catch {
      setError('Failed to process request.');
    } finally {
      setSaving(null);
    }
  };

  // ── Filtering ─────────────────────────────────────────────────────────────────
  const applyTicketFilter = (list) => {
    if (ticketStatusFilter === 'active') return list.filter(t => ACTIVE_STATUSES.includes(t.status));
    if (ticketStatusFilter === 'all') return list;
    return list.filter(t => t.status === ticketStatusFilter);
  };

  const endpointTickets = tickets.filter(t => t.title?.toLowerCase().includes('endpoint'));
  const datagenTickets  = tickets.filter(t => t.title?.toLowerCase().includes('data generation'));

  const counts = {
    requested: sandboxes.filter(s => s.status === 'requested').length,
    terminate: sandboxes.filter(s => s.status === 'pending_termination').length,
    endpoints: endpointTickets.filter(t => ACTIVE_STATUSES.includes(t.status) && !reviewed[t.id]).length,
    datagen:   datagenTickets.filter(t => ACTIVE_STATUSES.includes(t.status) && !reviewed[t.id]).length,
  };

  const filteredSandboxes = () => {
    if (activeTab === 'requested') return sandboxes.filter(s => s.status === 'requested');
    if (activeTab === 'terminate') return sandboxes.filter(s => s.status === 'pending_termination');
    return sandboxes;
  };

  const showSandboxes = ['all', 'requested', 'terminate'].includes(activeTab);
  const showTickets   = ['endpoints', 'datagen'].includes(activeTab);
  const currentAllTickets      = activeTab === 'datagen' ? datagenTickets : endpointTickets;
  const currentFilteredTickets = applyTicketFilter(currentAllTickets);

  const ticketStatusOptions = [
    { value: 'active',      label: 'Active (To Do, In Progress)' },
    { value: 'To Do',       label: 'To Do' },
    { value: 'In Progress', label: 'In Progress' },
    { value: 'Backlog',     label: 'Backlog' },
    { value: 'Resolved',    label: 'Resolved' },
    { value: 'Closed',      label: 'Closed' },
    { value: 'all',         label: 'All statuses' },
  ];

  const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  return (
    <div style={{ background: '#fff', borderRadius: '12px', border: '1px solid #e5e7eb', overflow: 'hidden' }}>

      {/* Tab bar */}
      <div style={{ display: 'flex', alignItems: 'stretch', background: 'linear-gradient(to bottom, #ffffff, #f8fafc)', borderBottom: '2px solid #e5e7eb', padding: '0 8px', gap: '2px' }}>
        {TABS.map(tab => {
          const count = counts[tab.key];
          const isActive = activeTab === tab.key;
          return (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
              style={{ padding: '16px 20px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: isActive ? '600' : '400', background: isActive ? '#fff' : 'transparent', color: isActive ? '#0369a1' : '#6b7280', borderBottom: isActive ? '2px solid #0369a1' : '2px solid transparent', marginBottom: '-2px', display: 'flex', alignItems: 'center', gap: '8px', whiteSpace: 'nowrap', transition: 'all 0.15s', borderRadius: isActive ? '6px 6px 0 0' : '0', boxShadow: isActive ? '0 -1px 0 #e5e7eb inset, 1px 0 0 #e5e7eb inset, -1px 0 0 #e5e7eb inset' : 'none' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: isActive ? 1 : 0.6 }}>
                <path d={tab.d} />
              </svg>
              {tab.label}
              {count > 0 && (
                <span style={{ minWidth: '18px', height: '18px', borderRadius: '9px', background: tab.key === 'terminate' ? '#ef4444' : '#f59e0b', color: '#fff', fontSize: '10px', fontWeight: '700', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' }}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div style={{ padding: '10px 16px', background: '#fef2f2', color: '#b91c1c', fontSize: '13px', borderBottom: '1px solid #fecaca', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {error}
          <button onClick={() => setError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#b91c1c', fontSize: '16px', lineHeight: 1 }}>×</button>
        </div>
      )}

      {loading ? (
        <div style={{ padding: '48px', textAlign: 'center', color: '#9ca3af', fontSize: '14px' }}>Loading...</div>
      ) : (
        <>
          {/* Status filter — ticket tabs only */}
          {showTickets && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '10px 16px', background: '#f9fafb', borderBottom: '1px solid #e5e7eb', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#6b7280' }}>Filter by status:</span>
              <select value={ticketStatusFilter} onChange={e => setTicketStatusFilter(e.target.value)}
                style={{ padding: '6px 10px', fontSize: '12px', fontWeight: '500', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#fff', color: '#374151', cursor: 'pointer', outline: 'none' }}>
                {ticketStatusOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
          )}

          {/* ── Sandbox table ── */}
          {showSandboxes && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>System</th>
                    <th style={th}>Type</th>
                    <th style={th}>Status</th>
                    <th style={th}>Connector</th>
                    <th style={th}>Requested By</th>
                    <th style={th}>Requested At</th>
                    <th style={{ ...th, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSandboxes().length === 0 ? (
                    <EmptyState colSpan={7} message={
                      activeTab === 'terminate' ? 'No termination requests pending.' :
                      activeTab === 'requested' ? 'No pending lab requests.' : 'No sandboxes found.'
                    } />
                  ) : filteredSandboxes().map(s => (
                    <tr key={s.id}
                      onMouseEnter={e => e.currentTarget.style.background = '#fafafa'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      style={{ transition: 'background 0.1s' }}
                    >
                      <td style={{ ...td, fontWeight: '600', color: '#0f172a' }}>{s.system_name}</td>
                      <td style={td}><TypeBadge type={s.sandbox_type} /></td>
                      <td style={td}><StatusBadge status={s.status} /></td>
                      <td style={{ ...td, color: '#6b7280' }}>{s.connector_type || '—'}</td>
                      <td style={{ ...td, color: '#6b7280', fontFamily: 'monospace', fontSize: '12px' }}>{s.requested_by_email || '—'}</td>
                      <td style={{ ...td, color: '#6b7280', fontSize: '12px' }}>{fmtDate(s.created_at)}</td>
                      <td style={{ ...td, textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {s.has_password && (
                            <button
                              type="button"
                              onClick={() => openRevealModal(s)}
                              disabled={!hasPermission?.("manage_lab")}
                              aria-label="View stored password"
                              title="View stored password"
                              style={{
                                width: '30px', height: '30px',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                border: '1px solid #e2e8f0', borderRadius: '6px',
                                background: '#f8fafc', color: '#475569',
                                cursor: hasPermission?.("manage_lab") ? 'pointer' : 'not-allowed',
                                padding: 0,
                                opacity: hasPermission?.("manage_lab") ? 1 : 0.5,
                              }}
                            >
                              <Eye size={14} />
                            </button>
                          )}
                          {s.status === 'requested' && <ActionBtn label="Approve" variant="approve" disabled={saving === s.id || !hasPermission?.("manage_lab")} onClick={() => openApprovalModal(s)} />}
                          {s.status === 'pending_termination' && <ActionBtn label={saving === s.id ? 'Terminating...' : 'Confirm Terminate'} variant="danger" disabled={saving === s.id || !hasPermission?.("manage_lab")} onClick={() => handleStatus(s.id, 'terminated')} />}
                          {s.status === 'running' && (
                            <>
                              <ActionBtn label="Edit Access" variant="edit" disabled={saving === s.id || !hasPermission?.("manage_lab")} onClick={() => openEditAccessModal(s)} />
                              <ActionBtn label="Terminate" variant="danger" disabled={saving === s.id || !hasPermission?.("manage_lab")} onClick={() => handleStatus(s.id, 'terminated')} />
                            </>
                          )}
                          <select value="" onChange={e => { 
                            if (e.target.value) {
                              // If changing to 'running' (Active), show approval modal for URL/Username
                              if (e.target.value === 'running' && s.status === 'requested') {
                                openApprovalModal(s);
                              } else {
                                handleStatus(s.id, e.target.value);
                              }
                            }
                          }}
                          disabled={!hasPermission?.("manage_lab")}
                            style={{ padding: '5px 8px', fontSize: '12px', cursor: hasPermission?.("manage_lab") ? 'pointer' : 'not-allowed', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc', color: '#374151', opacity: hasPermission?.("manage_lab") ? 1 : 0.5 }}>
                            <option value="">Change status</option>
                            <option value="requested">Requested</option>
                            <option value="syncing">Syncing</option>
                            <option value="running">Active</option>
                            <option value="pending_termination">Pending Termination</option>
                            <option value="terminated">Terminated</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ── Tickets table (Endpoint Changes + Data Generation) ── */}
          {showTickets && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>Ticket #</th>
                    <th style={th}>Title</th>
                    <th style={th}>Priority</th>
                    <th style={th}>Status</th>
                    <th style={th}>Requested By</th>
                    <th style={th}>Requested At</th>
                    {activeTab === 'endpoints' && <th style={th}>Proposed Endpoints</th>}
                    <th style={{ ...th, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentFilteredTickets.length === 0 ? (
                    <EmptyState colSpan={activeTab === 'endpoints' ? 8 : 7} message={
                      ticketStatusFilter === 'active'
                        ? `No active ${activeTab === 'datagen' ? 'data generation' : 'endpoint change'} requests.`
                        : `No requests with status "${ticketStatusFilter}".`
                    } />
                  ) : currentFilteredTickets.map(t => {
                    const sandboxId      = t.module_reference?.resource_id;
                    const isTicketActive = ACTIVE_STATUSES.includes(t.status);
                    const alreadyReviewed = reviewed[t.id];
                    const requestedBy    = extractEmailFromDescription(t.description) || t.created_by_name || '—';

                    const linkedSandbox = sandboxes.find(s => s.id === sandboxId);
                    const pendingEndpoints = (() => {
                      if (linkedSandbox?.pending_endpoints) {
                        try { return JSON.parse(linkedSandbox.pending_endpoints); } catch { /* fall */ }
                      }
                      return extractEndpointsFromDescription(t.description);
                    })();

                    const canAct = isTicketActive && !alreadyReviewed;

                    return (
                      <tr key={t.id}
                        onMouseEnter={e => e.currentTarget.style.background = '#fafafa'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        style={{ transition: 'background 0.1s' }}
                      >
                        <td style={{ ...td, fontFamily: 'monospace', fontSize: '12px', color: '#6b7280' }}>{t.ticket_number}</td>
                        <td style={{ ...td, fontWeight: '500', maxWidth: '200px' }}>{t.title}</td>
                        <td style={td}><PriorityPill priority={t.priority} /></td>
                        <td style={td}><TicketStatusPill status={t.status} /></td>
                        <td style={{ ...td, color: '#6b7280', fontFamily: 'monospace', fontSize: '12px' }}>{requestedBy}</td>
                        <td style={{ ...td, color: '#6b7280', fontSize: '12px' }}>{fmtDate(t.created_at)}</td>

                        {activeTab === 'endpoints' && (
                          <td style={{ ...td, maxWidth: '260px' }}>
                            {pendingEndpoints && pendingEndpoints.length > 0 ? (
                              <details style={{ cursor: 'pointer' }}>
                                <summary style={{ fontSize: '12px', color: '#6b7280', fontWeight: '500', userSelect: 'none' }}>
                                  {pendingEndpoints.length} endpoint{pendingEndpoints.length !== 1 ? 's' : ''} proposed
                                </summary>
                                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {pendingEndpoints.map((ep, i) => (
                                    <div key={i} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                      <MethodBadge method={ep.method} />
                                      <code style={{ fontSize: '11px', color: '#374151', fontFamily: 'monospace' }}>{ep.path}</code>
                                      {ep.description && <span style={{ fontSize: '11px', color: '#9ca3af' }}>— {ep.description}</span>}
                                    </div>
                                  ))}
                                </div>
                              </details>
                            ) : (
                              <span style={{ fontSize: '12px', color: '#d1d5db', fontStyle: 'italic' }}>No endpoint data</span>
                            )}
                          </td>
                        )}

                        <td style={{ ...td, textAlign: 'right' }}>
                          {alreadyReviewed ? (
                            <ReviewedPill decision={alreadyReviewed} />
                          ) : canAct ? (
                            <ReviewActions
                              disabled={saving === t.id}
                              onApprove={() => doReview(t.id, sandboxId, activeTab === 'endpoints' ? 'approve-endpoints' : 'approve-datagen')}
                              onReject={()  => doReview(t.id, sandboxId, activeTab === 'endpoints' ? 'reject-endpoints'  : 'reject-datagen')}
                            />
                          ) : (
                            <span style={{ fontSize: '12px', color: '#d1d5db', fontStyle: 'italic' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Approval Modal */}
      {approvalModal.open && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }} onClick={() => setApprovalModal({ open: false, sandbox: null })}>
          <div style={{
            background: 'white', borderRadius: '12px', padding: '24px',
            width: '100%', maxWidth: '450px', boxShadow: '0 20px 60px rgba(0,0,0,0.3)'
          }} onClick={e => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>
              Approve Lab Request
            </h3>
            <p style={{ margin: '0 0 20px', fontSize: '13px', color: '#64748b' }}>
              Approving: <strong>{approvalModal.sandbox?.system_name}</strong>
            </p>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#374151', marginBottom: '6px' }}>
                URL <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="text"
                value={approvalForm.access_url}
                onChange={e => setApprovalForm(prev => ({ ...prev, access_url: e.target.value }))}
                placeholder="https://api.example.com/sandbox"
                style={{
                  width: '100%', padding: '10px 12px', fontSize: '14px',
                  border: '1px solid #e2e8f0', borderRadius: '8px', outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#374151', marginBottom: '6px' }}>
                Username <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="text"
                value={approvalForm.access_username}
                onChange={e => setApprovalForm(prev => ({ ...prev, access_username: e.target.value }))}
                placeholder="lab-user-demo"
                style={{
                  width: '100%', padding: '10px 12px', fontSize: '14px',
                  border: '1px solid #e2e8f0', borderRadius: '8px', outline: 'none',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#374151', marginBottom: '6px' }}>
                Password <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showApprovalPassword ? 'text' : 'password'}
                  value={approvalForm.access_password}
                  onChange={e => setApprovalForm(prev => ({ ...prev, access_password: e.target.value }))}
                  placeholder="Enter password"
                  autoComplete="new-password"
                  style={{
                    width: '100%', padding: '10px 70px 10px 12px', fontSize: '14px',
                    border: '1px solid #e2e8f0', borderRadius: '8px', outline: 'none',
                    boxSizing: 'border-box', fontFamily: 'monospace'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowApprovalPassword(v => !v)}
                  aria-label={showApprovalPassword ? 'Hide password' : 'Show password'}
                  title={showApprovalPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)',
                    width: '32px', height: '32px',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: '1px solid #e2e8f0', borderRadius: '6px',
                    background: '#f8fafc', color: '#475569', cursor: 'pointer', padding: 0,
                  }}
                >
                  {showApprovalPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>


            {approvalError && (
              <div style={{
                marginBottom: '16px', padding: '10px 12px',
                background: '#fef2f2', border: '1px solid #fecaca',
                borderRadius: '8px', color: '#b91c1c', fontSize: '12px'
              }}>
                {approvalError}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setApprovalModal({ open: false, sandbox: null })}
                style={{
                  padding: '10px 20px', fontSize: '14px', fontWeight: '500',
                  border: '1px solid #e2e8f0', borderRadius: '8px',
                  background: '#f8fafc', color: '#64748b', cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleApprove}
                disabled={approving || !hasPermission?.("manage_lab")}
                style={{
                  padding: '10px 20px', fontSize: '14px', fontWeight: '500',
                  border: '1px solid #86efac', borderRadius: '8px',
                  background: '#f0fdf4', color: '#15803d', cursor: 'pointer',
                  opacity: (approving || !hasPermission?.("manage_lab")) ? 0.5 : 1
                }}
              >
                {approving ? 'Approving...' : 'Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Access Modal */}
      {editAccessModal.open && editAccessModal.sandbox && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ background: '#fff', borderRadius: '12px', width: '90%', maxWidth: '500px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)' }}>
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #e5e7eb' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '600', color: '#111827' }}>Edit Access Details</h3>
              <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#6b7280' }}>Update URL and Username for <strong>{editAccessModal.sandbox.system_name}</strong></p>
            </div>

            <div style={{ padding: '24px' }}>
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#374151', marginBottom: '6px' }}>
                  URL <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={editAccessForm.access_url}
                  onChange={e => setEditAccessForm(prev => ({ ...prev, access_url: e.target.value }))}
                  placeholder="https://api.example.com/sandbox"
                  style={{
                    width: '100%', padding: '10px 12px', fontSize: '14px',
                    border: '1px solid #e2e8f0', borderRadius: '8px', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ marginBottom: '24px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: '#374151', marginBottom: '6px' }}>
                  Username <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  value={editAccessForm.access_username}
                  onChange={e => setEditAccessForm(prev => ({ ...prev, access_username: e.target.value }))}
                  placeholder="lab-user-demo"
                  style={{
                    width: '100%', padding: '10px 12px', fontSize: '14px',
                    border: '1px solid #e2e8f0', borderRadius: '8px', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => setEditAccessModal({ open: false, sandbox: null })}
                  style={{
                    padding: '10px 20px', fontSize: '14px', fontWeight: '500',
                    border: '1px solid #e2e8f0', borderRadius: '8px',
                    background: '#f8fafc', color: '#64748b', cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleUpdateAccess}
                  disabled={updating || !editAccessForm.access_url.trim() || !editAccessForm.access_username.trim()}
                  style={{
                    padding: '10px 20px', fontSize: '14px', fontWeight: '500',
                    border: '1px solid #93c5fd', borderRadius: '8px',
                    background: '#eff6ff', color: '#1e40af', cursor: 'pointer',
                    opacity: (updating || !editAccessForm.access_url.trim() || !editAccessForm.access_username.trim()) ? 0.5 : 1
                  }}
                >
                  {updating ? 'Updating...' : 'Update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reveal Credentials Modal */}
      {revealModal.open && revealModal.sandbox && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}
          onClick={closeRevealModal}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: '12px', width: '90%', maxWidth: '480px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)' }}
          >
            <div style={{ padding: '20px 24px', borderBottom: '1px solid #e5e7eb' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '600', color: '#111827' }}>Stored Credentials</h3>
              <p style={{ margin: '6px 0 0', fontSize: '13px', color: '#6b7280' }}>
                <strong>{revealModal.sandbox.system_name}</strong>
                {revealModal.sandbox.requested_by_email ? ` — ${revealModal.sandbox.requested_by_email}` : ''}
              </p>
            </div>

            <div style={{ padding: '24px' }}>
              {revealLoading ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '14px' }}>
                  Decrypting credentials...
                </div>
              ) : revealError ? (
                <div style={{
                  padding: '12px', background: '#fef2f2', border: '1px solid #fecaca',
                  borderRadius: '8px', color: '#b91c1c', fontSize: '13px'
                }}>
                  {revealError}
                </div>
              ) : revealData && (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '6px' }}>URL</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <div style={{ flex: 1, padding: '10px 12px', fontSize: '13px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a', wordBreak: 'break-all' }}>
                        {revealData.access_url || '—'}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboardLocal(revealData.access_url, 'url')}
                        title="Copy URL"
                        style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc', color: '#475569', cursor: 'pointer' }}
                      >
                        {revealCopied === 'url' ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '6px' }}>Username</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <div style={{ flex: 1, padding: '10px 12px', fontSize: '13px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a', fontFamily: 'monospace' }}>
                        {revealData.access_username || '—'}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyToClipboardLocal(revealData.access_username, 'username')}
                        title="Copy username"
                        style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc', color: '#475569', cursor: 'pointer' }}
                      >
                        {revealCopied === 'username' ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '6px' }}>Password</label>
                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                      <div style={{ flex: 1, padding: '10px 12px', fontSize: '13px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a', fontFamily: 'monospace', letterSpacing: revealShowPwd ? 'normal' : '3px' }}>
                        {revealData.access_password
                          ? (revealShowPwd ? revealData.access_password : '•'.repeat(Math.min(12, revealData.access_password.length)))
                          : '—'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRevealShowPwd(v => !v)}
                        title={revealShowPwd ? 'Hide password' : 'Show password'}
                        style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc', color: '#475569', cursor: 'pointer' }}
                      >
                        {revealShowPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyToClipboardLocal(revealData.access_password, 'password')}
                        title="Copy password"
                        style={{ width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc', color: '#475569', cursor: 'pointer' }}
                      >
                        {revealCopied === 'password' ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
                <button
                  onClick={closeRevealModal}
                  style={{
                    padding: '10px 20px', fontSize: '14px', fontWeight: '500',
                    border: '1px solid #e2e8f0', borderRadius: '8px',
                    background: '#f8fafc', color: '#64748b', cursor: 'pointer'
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TenantLabView;