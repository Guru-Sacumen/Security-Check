import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, Play, Pause, Square, PowerOff, Zap, LifeBuoy } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import sacunxtApi from '../services/sacunxt.api';
import { mapHistoryRows } from '../services/sacunxt.mappers';
import apiClient from '../../../common/services/apiClient';
import { useSnackbar } from '../../../contexts/SnackbarContext';

const PIE_COLORS = ['#10B981', '#EF4444'];
const TICKET_MAX_TITLE_LENGTH = 200;
const TICKET_MAX_DESCRIPTION_LENGTH = 10000;

const truncateText = (value, maxLength) => String(value || '').trim().slice(0, maxLength);

const validateTicketPayload = (payload) => {
  const title = String(payload?.title || '').trim();
  const description = String(payload?.description || '').trim();

  if (!title) return 'Ticket title is required';
  if (title.length > TICKET_MAX_TITLE_LENGTH) return `Ticket title must be <= ${TICKET_MAX_TITLE_LENGTH} characters`;
  if (!description) return 'Ticket description is required';
  if (description.length > TICKET_MAX_DESCRIPTION_LENGTH) return `Ticket description must be <= ${TICKET_MAX_DESCRIPTION_LENGTH} characters`;

  return '';
};

const IntegrationDetailsView = ({
  dataClient = sacunxtApi,
  integration,
  integrationId,
  tenantId,
  onBack,
  onRunAction,
}) => {
  const { showSuccess, showError } = useSnackbar();
  const [historyRows, setHistoryRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [raisingTicket, setRaisingTicket] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!integrationId || !tenantId) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await dataClient.getIntegrationHistory(integrationId, tenantId);
      setHistoryRows(mapHistoryRows(response));
    } catch (loadError) {
      setError(loadError.message || 'Failed to load history');
      setHistoryRows([]);
    } finally {
      setLoading(false);
    }
  }, [dataClient, integrationId, tenantId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const chartData = useMemo(() => {
    return historyRows
      .filter((row) => row.startedAt)
      .map((row) => ({
        time: new Date(row.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        pulled: row.logCollectorCount,
        pushed: row.publisherCount,
        status: row.status,
      }));
  }, [historyRows]);

  const pieData = useMemo(() => {
    const success = historyRows.filter((row) => ['completed', 'success'].includes(String(row.status).toLowerCase())).length;
    const failed = historyRows.filter((row) => ['failed', 'error'].includes(String(row.status).toLowerCase())).length;
    return [
      { name: 'Success', value: success },
      { name: 'Failed', value: failed },
    ];
  }, [historyRows]);

  const handleAction = async (status) => {
    setActionLoading(true);
    try {
      await onRunAction(integrationId, status);
      await loadHistory();
    } finally {
      setActionLoading(false);
    }
  };

  const handleRaiseSupportTicket = async () => {
    if (!integration || raisingTicket) {
      return;
    }

    const title = truncateText(
      `SacuNXT Integration Issue: ${integration.name || integrationId || 'Unknown Integration'}`,
      TICKET_MAX_TITLE_LENGTH
    );

    const description = truncateText(
      [
        'Issue reported from SacuNXT Integration Details page.',
        '',
        `Integration Name: ${integration.name || '-'}`,
        `Integration ID: ${integration.id || integrationId || '-'}`,
        `Connector: ${integration.connectorName || integration.connectorId || '-'}`,
        `Status: ${integration.status || '-'}`,
        `Source: ${integration.source || '-'}`,
        `Destination: ${integration.destination || '-'}`,
        `Tenant ID: ${tenantId || '-'}`,
        `Last Run: ${integration.lastRun ? new Date(integration.lastRun).toLocaleString() : '-'}`,
      ].join('\n'),
      TICKET_MAX_DESCRIPTION_LENGTH
    );

    const ticketPayload = {
      title,
      description,
    };

    const validationError = validateTicketPayload(ticketPayload);
    if (validationError) {
      showError(validationError);
      return;
    }

    setRaisingTicket(true);
    try {
      await apiClient.post('/support/tickets', ticketPayload);
      showSuccess('Support ticket created successfully');
    } catch (ticketError) {
      showError(ticketError?.message || 'Failed to create support ticket');
    } finally {
      setRaisingTicket(false);
    }
  };

  if (!integration) {
    return (
      <div className="p-8 overflow-y-auto" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 80px)' }}>
        <button
          className="inline-flex items-center gap-2 text-sm mb-5 px-3 py-2 rounded-lg border border-border-light bg-white"
          onClick={onBack}
        >
          <ArrowLeft className="w-4 h-4" /> Back to Integrations
        </button>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Integration not found.</p>
      </div>
    );
  }

  return (
    <div className="p-8 overflow-y-auto" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 80px)' }}>
      <button
        className="inline-flex items-center gap-2 text-sm mb-5 px-3 py-2 rounded-lg border border-border-light bg-white"
        onClick={onBack}
      >
        <ArrowLeft className="w-4 h-4" /> Back to Integrations
      </button>

      <div className="bg-white rounded-xl border border-border-light p-6 mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>{integration.name}</h1>
            <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>
              Connector: {integration.connectorName || integration.connectorId} | Source: {integration.source || '-'} | Destination: {integration.destination || '-'}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button
              disabled={raisingTicket}
              className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50 mr-2"
              title="Raise support ticket"
              onClick={handleRaiseSupportTicket}
            >
              <span className="inline-flex items-center gap-1">
                {raisingTicket ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LifeBuoy className="w-3.5 h-3.5" />}
                Raise Ticket
              </span>
            </button>
            <button disabled={actionLoading} className="p-2 rounded hover:bg-emerald-100 disabled:opacity-50" title="Start" onClick={() => handleAction('running')}><Play className="w-4 h-4 text-emerald-600" /></button>
            <button disabled={actionLoading} className="p-2 rounded hover:bg-amber-100 disabled:opacity-50" title="Pause" onClick={() => handleAction('Paused')}><Pause className="w-4 h-4 text-amber-600" /></button>
            <button disabled={actionLoading} className="p-2 rounded hover:bg-slate-200 disabled:opacity-50" title="Stop" onClick={() => handleAction('stopped')}><Square className="w-4 h-4 text-slate-700" /></button>
            <button disabled={actionLoading} className="p-2 rounded hover:bg-rose-100 disabled:opacity-50" title="Kill" onClick={() => handleAction('Terminated')}><PowerOff className="w-4 h-4 text-rose-600" /></button>
            <button disabled={actionLoading} className="p-2 rounded hover:bg-indigo-100 disabled:opacity-50" title="Force Start" onClick={() => handleAction('Force_Started')}><Zap className="w-4 h-4 text-indigo-600" /></button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-14 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand-purple)' }} />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-border-light p-4 xl:col-span-2">
            <h2 className="text-base font-semibold mb-3">Execution Trend</h2>
            {chartData.length === 0 ? (
              <div className="text-sm py-8" style={{ color: 'var(--text-muted)' }}>No chart data.</div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="time" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="pulled" stroke="#8B5CF6" strokeWidth={2} name="Pulled" />
                    <Line type="monotone" dataKey="pushed" stroke="#00B4D8" strokeWidth={2} name="Pushed" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-border-light p-4">
            <h2 className="text-base font-semibold mb-3">Success vs Failed</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={80} label>
                    {pieData.map((entry, index) => (
                      <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Legend />
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-border-light overflow-hidden">
        <div className="px-4 py-3 border-b border-border-light">
          <h2 className="text-base font-semibold">Execution History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 border-b border-border-light">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Group</th>
                <th className="text-left px-4 py-3 font-semibold">Status</th>
                <th className="text-left px-4 py-3 font-semibold">Started At</th>
                <th className="text-left px-4 py-3 font-semibold">Stopped At</th>
                <th className="text-right px-4 py-3 font-semibold">Pulled</th>
                <th className="text-right px-4 py-3 font-semibold">Pushed</th>
              </tr>
            </thead>
            <tbody>
              {historyRows.map((row, index) => (
                <tr key={`${row.id}-${row.startedAt || index}`} className="border-b border-border-light">
                  <td className="px-4 py-3">{row.id}</td>
                  <td className="px-4 py-3">{row.status}</td>
                  <td className="px-4 py-3">{row.startedAt ? new Date(row.startedAt).toLocaleString() : '-'}</td>
                  <td className="px-4 py-3">{row.stoppedAt ? new Date(row.stoppedAt).toLocaleString() : '-'}</td>
                  <td className="px-4 py-3 text-right">{row.logCollectorCount}</td>
                  <td className="px-4 py-3 text-right">{row.publisherCount}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {historyRows.length === 0 && !loading && (
            <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No history available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default IntegrationDetailsView;
