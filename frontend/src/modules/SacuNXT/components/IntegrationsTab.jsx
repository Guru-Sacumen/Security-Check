import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Pencil, Play, Pause, Square, PowerOff, Zap, Plus, Trash2 } from 'lucide-react';

const statusBadgeStyles = {
  running: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paused: 'bg-amber-50 text-amber-700 border-amber-200',
  stopped: 'bg-slate-100 text-slate-700 border-slate-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  terminated: 'bg-rose-50 text-rose-700 border-rose-200',
  force_started: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  idle: 'bg-slate-100 text-slate-700 border-slate-200',
};

function IntegrationStatusBadge({ status }) {
  const normalized = String(status || 'Idle').toLowerCase();
  const classes = statusBadgeStyles[normalized] || statusBadgeStyles.idle;
  return <span className={`px-2 py-1 text-xs font-medium rounded-full border ${classes}`}>{status || 'Idle'}</span>;
}

const IntegrationsTab = ({
  integrations,
  connectors,
  loading,
  error,
  defaultConnectorFilter,
  onCreateIntegration,
  onUpdateIntegration,
  onDeleteIntegration,
  onRunAction,
  onOpenIntegration,
}) => {
  const [search, setSearch] = useState('');
  const [connectorFilter, setConnectorFilter] = useState(defaultConnectorFilter || 'All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [createPayload, setCreatePayload] = useState('{}');

  const [editTarget, setEditTarget] = useState(null);
  const [editPayload, setEditPayload] = useState('{}');

  useEffect(() => {
    setConnectorFilter(defaultConnectorFilter || 'All');
  }, [defaultConnectorFilter]);

  const filtered = useMemo(() => {
    return integrations.filter((row) => {
      const nameMatch = row.name.toLowerCase().includes(search.trim().toLowerCase());
      const connectorMatch = connectorFilter === 'All' || row.connectorId === connectorFilter;
      const statusMatch = statusFilter === 'All' || String(row.status || '').toLowerCase() === statusFilter.toLowerCase();
      return nameMatch && connectorMatch && statusMatch;
    });
  }, [integrations, search, connectorFilter, statusFilter]);

  const handleCreate = async (event) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    let parsedPayload;
    try {
      parsedPayload = JSON.parse(createPayload || '{}');
    } catch {
      alert('Create payload must be valid JSON');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateIntegration(parsedPayload);
      setShowCreate(false);
      setCreatePayload('{}');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (event) => {
    event.preventDefault();
    if (!editTarget || isSubmitting) {
      return;
    }

    let parsedPayload;
    try {
      parsedPayload = JSON.parse(editPayload || '{}');
    } catch {
      alert('Update payload must be valid JSON');
      return;
    }

    setIsSubmitting(true);
    try {
      await onUpdateIntegration(editTarget.id, parsedPayload);
      setEditTarget(null);
      setEditPayload('{}');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-8 overflow-y-scroll" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 80px)' }}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>SacuNXT Integrations</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Manage integration groups and runtime controls.</p>
        </div>
        <button
          className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-white text-sm font-semibold"
          style={{ backgroundColor: 'var(--brand-purple)' }}
          onClick={() => setShowCreate(true)}
        >
          <Plus className="w-4 h-4" />
          Create Integration
        </button>
      </div>

      <div className="mb-4 bg-white rounded-xl border border-border-light p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <input
          className="px-3 py-2 rounded-lg border border-border-light text-sm"
          placeholder="Search integrations"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          className="px-3 py-2 rounded-lg border border-border-light text-sm bg-white"
          value={connectorFilter}
          onChange={(event) => setConnectorFilter(event.target.value)}
        >
          <option value="All">All Connectors</option>
          {connectors.map((connector) => (
            <option key={connector.id} value={connector.id}>{connector.name}</option>
          ))}
        </select>

        <select
          className="px-3 py-2 rounded-lg border border-border-light text-sm bg-white"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="All">All Status</option>
          <option value="running">running</option>
          <option value="Idle">Idle</option>
          <option value="Failed">Failed</option>
          <option value="Paused">Paused</option>
          <option value="stopped">stopped</option>
          <option value="Terminated">Terminated</option>
          <option value="Force_Started">Force_Started</option>
        </select>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-border-light overflow-hidden">
        {loading ? (
          <div className="py-16 flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand-purple)' }} />
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-scroll max-h-[62vh]">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 border-b border-border-light">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Name</th>
                  <th className="text-left px-4 py-3 font-semibold">Connector</th>
                  <th className="text-left px-4 py-3 font-semibold">Source</th>
                  <th className="text-left px-4 py-3 font-semibold">Destination</th>
                  <th className="text-left px-4 py-3 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 font-semibold">Last Run</th>
                  <th className="text-right px-4 py-3 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((integration) => (
                  <tr
                    key={integration.id}
                    className="border-b border-border-light hover:bg-slate-50 cursor-pointer"
                    onClick={() => onOpenIntegration(integration.id)}
                  >
                    <td className="px-4 py-3 font-medium">{integration.name}</td>
                    <td className="px-4 py-3">{integration.connectorName || integration.connectorId}</td>
                    <td className="px-4 py-3">{integration.source || '-'}</td>
                    <td className="px-4 py-3">{integration.destination || '-'}</td>
                    <td className="px-4 py-3"><IntegrationStatusBadge status={integration.status} /></td>
                    <td className="px-4 py-3">{integration.lastRun ? new Date(integration.lastRun).toLocaleString() : '-'}</td>
                    <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <button className="p-2 rounded hover:bg-emerald-100" title="Start" onClick={() => onRunAction(integration.id, 'running')}><Play className="w-4 h-4 text-emerald-600" /></button>
                        <button className="p-2 rounded hover:bg-amber-100" title="Pause" onClick={() => onRunAction(integration.id, 'Paused')}><Pause className="w-4 h-4 text-amber-600" /></button>
                        <button className="p-2 rounded hover:bg-slate-200" title="Stop" onClick={() => onRunAction(integration.id, 'stopped')}><Square className="w-4 h-4 text-slate-700" /></button>
                        <button className="p-2 rounded hover:bg-rose-100" title="Kill" onClick={() => onRunAction(integration.id, 'Terminated')}><PowerOff className="w-4 h-4 text-rose-600" /></button>
                        <button className="p-2 rounded hover:bg-indigo-100" title="Force Start" onClick={() => onRunAction(integration.id, 'Force_Started')}><Zap className="w-4 h-4 text-indigo-600" /></button>
                        <button className="p-2 rounded hover:bg-blue-100" title="Edit" onClick={() => {
                          setEditTarget(integration);
                          setEditPayload(JSON.stringify(integration.raw || {}, null, 2));
                        }}><Pencil className="w-4 h-4 text-blue-600" /></button>
                        <button className="p-2 rounded hover:bg-rose-100" title="Delete" onClick={() => onDeleteIntegration(integration.id)}><Trash2 className="w-4 h-4 text-rose-600" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filtered.length === 0 && (
              <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                No integrations found.
              </div>
            )}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleCreate} className="bg-white rounded-xl border border-border-light shadow-lg w-full max-w-2xl p-6">
            <h3 className="text-lg font-semibold mb-3">Create Integration</h3>
            <p className="text-sm mb-2" style={{ color: 'var(--text-muted)' }}>Provide payload JSON expected by backend `/tenants/integration`.</p>
            <textarea
              className="w-full h-64 rounded-lg border border-border-light p-3 font-mono text-xs"
              value={createPayload}
              onChange={(event) => setCreatePayload(event.target.value)}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg border border-border-light">Cancel</button>
              <button type="submit" disabled={isSubmitting} className="px-4 py-2 rounded-lg text-white disabled:opacity-50" style={{ backgroundColor: 'var(--brand-purple)' }}>
                {isSubmitting ? 'Creating...' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <form onSubmit={handleUpdate} className="bg-white rounded-xl border border-border-light shadow-lg w-full max-w-2xl p-6">
            <h3 className="text-lg font-semibold mb-3">Update Integration: {editTarget.name}</h3>
            <textarea
              className="w-full h-64 rounded-lg border border-border-light p-3 font-mono text-xs"
              value={editPayload}
              onChange={(event) => setEditPayload(event.target.value)}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-border-light">Cancel</button>
              <button type="submit" disabled={isSubmitting} className="px-4 py-2 rounded-lg text-white disabled:opacity-50" style={{ backgroundColor: 'var(--brand-purple)' }}>
                {isSubmitting ? 'Updating...' : 'Update'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default IntegrationsTab;
