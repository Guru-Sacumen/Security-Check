import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, Filter, Eye, CheckCircle, XCircle,
  Clock, AlertTriangle, RefreshCw, Plus, Trash2,
  ChevronLeft, ChevronRight, X, Save, Server
} from 'lucide-react';
import axios from 'axios';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';
import { logError } from '../../common/utils/errorHandler';

const API_BASE = normalizeApiOrigin();

const getAuthHeaders = () => {
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// ── Status badge ─────────────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const map = {
    requested:           { color: '#f59e0b', bg: '#fef3c7', label: 'Requested' },
    running:             { color: '#10b981', bg: '#d1fae5', label: 'Active' },
    syncing:             { color: '#3b82f6', bg: '#dbeafe', label: 'Syncing' },
    terminated:          { color: '#ef4444', bg: '#fee2e2', label: 'Terminated' },
    pending_termination: { color: '#f97316', bg: '#ffedd5', label: 'Pending Term.' },
  };
  const s = map[status] || { color: '#64748b', bg: '#f1f5f9', label: status };
  return (
    <span style={{
      padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600',
      color: s.color, background: s.bg, whiteSpace: 'nowrap',
    }}>
      {s.label}
    </span>
  );
};

// ── Sandbox Detail Modal ──────────────────────────────────────────────────────
const SandboxDetailModal = ({ sandbox, onClose, onUpdate }) => {
  const [status, setStatus]               = useState(sandbox.status);
  const [envDetails, setEnvDetails]       = useState(sandbox.environment_details || '');
  const [internalNotes, setInternalNotes] = useState(sandbox.internal_notes || '');
  const [saving, setSaving]               = useState(false);
  const [error, setError]                 = useState('');

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      await axios.patch(
        `${API_BASE}/lab/admin/sandbox/${sandbox.id}`,
        { status, environment_details: envDetails, internal_notes: internalNotes },
        { headers: getAuthHeaders() }
      );
      onUpdate();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update sandbox');
    } finally {
      setSaving(false);
    }
  };

  const field = (label, value) => (
    <div style={{ marginBottom: '12px' }}>
      <div style={{ fontSize: '11px', fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontSize: '14px', color: '#0f172a' }}>{value || '—'}</div>
    </div>
  );

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={onClose}>
      <div style={{ background: 'white', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700', color: '#0f172a' }}>{sandbox.system_name}</h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>Sandbox ID: {sandbox.id}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
            <X size={20} />
          </button>
        </div>

        {error && (
          <div style={{ background: '#fee2e2', color: '#ef4444', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '16px' }}>
            {error}
          </div>
        )}

        {/* Info grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 24px', background: '#f8fafc', padding: '16px', borderRadius: '8px', marginBottom: '20px' }}>
          {field('Tenant ID', sandbox.tenant_id)}
          {field('Type', sandbox.sandbox_type === 'virtual' ? '💻 Virtual' : '⚡ Live')}
          {field('Connector Type', sandbox.connector_type)}
          {field('Priority', sandbox.priority)}
          {field('Requested At', sandbox.created_at ? new Date(sandbox.created_at).toLocaleString() : '—')}
          {field('Activated At', sandbox.activated_at ? new Date(sandbox.activated_at).toLocaleString() : '—')}
          {field('Environment URL', sandbox.environment_url)}
          {field('Integration Goal', sandbox.integration_goal)}
          {field('Description', sandbox.description)}
          {field('Dataset Size', sandbox.dataset_size)}
        </div>

        {/* Editable fields */}
        <div style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: '#374151', display: 'block', marginBottom: '6px' }}>Status</label>
          <select
            value={status}
            onChange={e => setStatus(e.target.value)}
            style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px' }}
          >
            <option value="requested">Requested</option>
            <option value="syncing">Syncing</option>
            <option value="running">Active (Running)</option>
            <option value="pending_termination">Pending Termination</option>
            <option value="terminated">Terminated</option>
          </select>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: '#374151', display: 'block', marginBottom: '6px' }}>Environment Details (sent to client)</label>
          <textarea
            value={envDetails}
            onChange={e => setEnvDetails(e.target.value)}
            placeholder="e.g. https://sandbox.example.com — login: admin / pass: xxxx"
            style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', minHeight: '80px', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit' }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label style={{ fontSize: '13px', fontWeight: '600', color: '#374151', display: 'block', marginBottom: '6px' }}>Internal Notes (admin only)</label>
          <textarea
            value={internalNotes}
            onChange={e => setInternalNotes(e.target.value)}
            placeholder="Internal notes..."
            style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', minHeight: '60px', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit' }}
          />
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '12px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '10px', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'white', fontSize: '14px', cursor: 'pointer', color: '#64748b' }}>
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{ flex: 1, padding: '10px', border: 'none', borderRadius: '8px', background: '#00B4D8', color: 'white', fontSize: '14px', fontWeight: '600', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
          >
            <Save size={14} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Add System Modal ──────────────────────────────────────────────────────────
const AddSystemModal = ({ onClose, onSave }) => {
  const [form, setForm]     = useState({ name: '', category: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  const handleSave = async () => {
    if (!form.name.trim() || !form.category.trim()) {
      setError('Name and category are required');
      return;
    }
    setSaving(true);
    try {
      await axios.post(`${API_BASE}/lab/admin/systems`, form, { headers: getAuthHeaders() });
      onSave();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to create system');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }} onClick={onClose}>
      <div style={{ background: 'white', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '440px' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '700' }}>Add New System</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fee2e2', color: '#ef4444', padding: '10px', borderRadius: '8px', fontSize: '13px', marginBottom: '16px' }}>{error}</div>}

        {['name', 'category', 'description'].map(f => (
          <div key={f} style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '13px', fontWeight: '600', color: '#374151', display: 'block', marginBottom: '6px', textTransform: 'capitalize' }}>
              {f} {f !== 'description' && '*'}
            </label>
            {f === 'description' ? (
              <textarea
                value={form[f]}
                onChange={e => setForm(p => ({ ...p, [f]: e.target.value }))}
                style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', minHeight: '80px', resize: 'vertical', boxSizing: 'border-box', fontFamily: 'inherit' }}
              />
            ) : (
              <input
                type="text"
                value={form[f]}
                onChange={e => setForm(p => ({ ...p, [f]: e.target.value }))}
                style={{ width: '100%', padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' }}
              />
            )}
          </div>
        ))}

        <div style={{ display: 'flex', gap: '12px' }}>
          <button onClick={onClose} style={{ flex: 1, padding: '10px', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'white', fontSize: '14px', cursor: 'pointer', color: '#64748b' }}>Cancel</button>
          <button onClick={handleSave} disabled={saving} style={{ flex: 1, padding: '10px', border: 'none', borderRadius: '8px', background: '#00B4D8', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
            {saving ? 'Saving...' : 'Add System'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Main Component ────────────────────────────────────────────────────────────
const LabAdmin = () => {
  const [activeTab, setActiveTab]           = useState('sandboxes');
  const [sandboxes, setSandboxes]           = useState([]);
  const [systems, setSystems]               = useState([]);
  const [loading, setLoading]               = useState(true);
  const [page, setPage]                     = useState(1);
  const [totalPages, setTotalPages]         = useState(1);
  const [statusFilter, setStatusFilter]     = useState('');
  const [search, setSearch]                 = useState('');
  const [selectedSandbox, setSelectedSandbox] = useState(null);
  const [showAddSystem, setShowAddSystem]   = useState(false);
  const [systemsPage, setSystemsPage]       = useState(1);
  const [systemsTotalPages, setSystemsTotalPages] = useState(1);

  // ── Fetch sandboxes ─────────────────────────────────────────────────────────
  const fetchSandboxes = useCallback(async (p = 1, status = '') => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: p, limit: 10 });
      if (status) params.append('status', status);
      const res = await axios.get(`${API_BASE}/lab/admin/sandbox?${params}`, { headers: getAuthHeaders() });
      const data = res.data?.data || [];
      setSandboxes(data);
      setTotalPages(res.data?.total_pages || 1);
      setPage(p);
    } catch (err) {
      logError('LabAdmin.fetchSandboxes', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Fetch systems ───────────────────────────────────────────────────────────
  const fetchSystems = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/lab/admin/systems?page=${p}&limit=10`, { headers: getAuthHeaders() });
      const data = res.data?.data || [];
      setSystems(data);
      setSystemsTotalPages(res.data?.total_pages || 1);
      setSystemsPage(p);
    } catch (err) {
      logError('LabAdmin.fetchSystems', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteSystem = async (id) => {
    if (!window.confirm('Delete this system from the catalog?')) return;
    try {
      await axios.delete(`${API_BASE}/lab/admin/systems/${id}`, { headers: getAuthHeaders() });
      fetchSystems(systemsPage);
    } catch (err) {
      alert('Failed to delete system');
    }
  };

  useEffect(() => {
    if (activeTab === 'sandboxes') fetchSandboxes(1, statusFilter);
    else fetchSystems(1);
  }, [activeTab]);

  const filteredSandboxes = sandboxes.filter(s =>
    !search || s.system_name?.toLowerCase().includes(search.toLowerCase())
  );

  // ── Styles ──────────────────────────────────────────────────────────────────
  const tabStyle = (active) => ({
    padding: '10px 20px', border: 'none', borderRadius: '8px', cursor: 'pointer',
    fontSize: '14px', fontWeight: '600',
    background: active ? '#00B4D8' : 'transparent',
    color: active ? 'white' : '#64748b',
  });

  return (
    <div style={{ padding: '32px', background: '#f8fafc', minHeight: '100vh' }}>

      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#0f172a', margin: 0 }}>Lab Administration</h1>
        <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: '14px' }}>Manage sandbox requests and system catalog</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '24px', background: '#f1f5f9', padding: '4px', borderRadius: '10px', width: 'fit-content' }}>
        <button style={tabStyle(activeTab === 'sandboxes')} onClick={() => setActiveTab('sandboxes')}>
          🧪 Sandbox Requests
        </button>
        <button style={tabStyle(activeTab === 'systems')} onClick={() => setActiveTab('systems')}>
          📦 System Catalog
        </button>
      </div>

      {/* ── SANDBOXES TAB ── */}
      {activeTab === 'sandboxes' && (
        <>
          {/* Filters */}
          <div style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
              <Search size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search by system name..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ width: '100%', padding: '10px 12px 10px 34px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' }}
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); fetchSandboxes(1, e.target.value); }}
              style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '14px', minWidth: '160px' }}
            >
              <option value="">All Statuses</option>
              <option value="requested">Requested</option>
              <option value="syncing">Syncing</option>
              <option value="running">Active</option>
              <option value="pending_termination">Pending Termination</option>
              <option value="terminated">Terminated</option>
            </select>
            <button
              onClick={() => fetchSandboxes(page, statusFilter)}
              style={{ padding: '10px 16px', border: '1px solid #e2e8f0', borderRadius: '8px', background: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#64748b' }}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          {/* Table */}
          <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  {['System Name', 'Type', 'Tenant', 'Status', 'Requested At', 'Actions'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>Loading...</td></tr>
                ) : filteredSandboxes.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>No sandboxes found</td></tr>
                ) : filteredSandboxes.map((s, i) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                    <td style={{ padding: '14px 16px', fontSize: '14px', fontWeight: '600', color: '#0f172a' }}>{s.system_name}</td>
                    <td style={{ padding: '14px 16px', fontSize: '13px', color: '#64748b' }}>
                      {s.sandbox_type === 'virtual' ? '💻 Virtual' : '⚡ Live'}
                    </td>
                    <td style={{ padding: '14px 16px', fontSize: '12px', color: '#94a3b8', fontFamily: 'monospace' }}>{s.tenant_id?.slice(0, 8)}...</td>
                    <td style={{ padding: '14px 16px' }}><StatusBadge status={s.status} /></td>
                    <td style={{ padding: '14px 16px', fontSize: '13px', color: '#64748b' }}>
                      {s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <button
                        onClick={() => setSelectedSandbox(s)}
                        style={{ padding: '6px 12px', background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '6px', color: '#0284c7', fontSize: '12px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Eye size={12} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', padding: '16px', borderTop: '1px solid #f1f5f9' }}>
                <button onClick={() => fetchSandboxes(Math.max(1, page - 1), statusFilter)} disabled={page <= 1}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: 'white', cursor: 'pointer', fontSize: '13px' }}>
                  <ChevronLeft size={14} />
                </button>
                <span style={{ fontSize: '13px', color: '#64748b' }}>Page {page} of {totalPages}</span>
                <button onClick={() => fetchSandboxes(Math.min(totalPages, page + 1), statusFilter)} disabled={page >= totalPages}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: 'white', cursor: 'pointer', fontSize: '13px' }}>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── SYSTEMS TAB ── */}
      {activeTab === 'systems' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
            <button
              onClick={() => setShowAddSystem(true)}
              style={{ padding: '10px 20px', background: '#00B4D8', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Plus size={16} /> Add System
            </button>
          </div>

          <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  {['Name', 'Category', 'Actions'].map(h => (
                    <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={3} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>Loading...</td></tr>
                ) : systems.length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>No systems found</td></tr>
                ) : systems.map((s, i) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? 'white' : '#fafafa' }}>
                    <td style={{ padding: '14px 16px', fontSize: '14px', fontWeight: '600', color: '#0f172a' }}>{s.name}</td>
                    <td style={{ padding: '14px 16px' }}>
                      <span style={{ padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600', color: '#6366f1', background: '#eef2ff' }}>
                        {s.category}
                      </span>
                    </td>
                    <td style={{ padding: '14px 16px' }}>
                      <button
                        onClick={() => deleteSystem(s.id)}
                        style={{ padding: '6px 12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#ef4444', fontSize: '12px', fontWeight: '600', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {systemsTotalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px', padding: '16px', borderTop: '1px solid #f1f5f9' }}>
                <button onClick={() => fetchSystems(Math.max(1, systemsPage - 1))} disabled={systemsPage <= 1}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: 'white', cursor: 'pointer' }}>
                  <ChevronLeft size={14} />
                </button>
                <span style={{ fontSize: '13px', color: '#64748b' }}>Page {systemsPage} of {systemsTotalPages}</span>
                <button onClick={() => fetchSystems(Math.min(systemsTotalPages, systemsPage + 1))} disabled={systemsPage >= systemsTotalPages}
                  style={{ padding: '6px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', background: 'white', cursor: 'pointer' }}>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {/* Modals */}
      {selectedSandbox && (
        <SandboxDetailModal
          sandbox={selectedSandbox}
          onClose={() => setSelectedSandbox(null)}
          onUpdate={() => fetchSandboxes(page, statusFilter)}
        />
      )}
      {showAddSystem && (
        <AddSystemModal
          onClose={() => setShowAddSystem(false)}
          onSave={() => fetchSystems(systemsPage)}
        />
      )}
    </div>
  );
};

export default LabAdmin;