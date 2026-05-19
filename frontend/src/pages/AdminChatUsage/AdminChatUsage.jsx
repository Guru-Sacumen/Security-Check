import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { MessageSquare, Zap, TrendingUp, ChevronDown, ChevronUp } from 'lucide-react';
import apiClient from '../../common/services/apiClient';

const MODULE_COLORS = {
  'general':           '#6366f1',
  'lab-validation':    '#22c55e',
  'pre-built':         '#3b82f6',
  'agentic-monitor':   '#f59e0b',
  'automated-testing': '#ec4899',
  'support':           '#14b8a6',
};

const MODULE_LABELS = {
  'general':           'General',
  'lab-validation':    'Lab',
  'pre-built':         'Integration',
  'agentic-monitor':   'Monitoring',
  'automated-testing': 'Testing',
  'support':           'Support',
};

function fmt(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function ModuleBar({ modules }) {
  const entries = Object.entries(modules).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
  return (
    <div className="flex h-2 rounded-full overflow-hidden w-full gap-px">
      {entries.map(([mod, count]) => (
        <div
          key={mod}
          style={{ width: `${(count / total) * 100}%`, background: MODULE_COLORS[mod] || '#94a3b8' }}
          title={`${MODULE_LABELS[mod] || mod}: ${count} conversations`}
        />
      ))}
    </div>
  );
}

function TenantRow({ row }) {
  const [expanded, setExpanded] = useState(false);
  const moduleEntries = Object.entries(row.modules).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <tr
        className="border-b border-border hover:bg-surface-secondary cursor-pointer transition-colors"
        onClick={() => setExpanded(e => !e)}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-semibold text-sm">
              {row.tenant_name?.[0]?.toUpperCase() || '?'}
            </div>
            <div>
              <div className="font-medium text-sm">{row.tenant_name}</div>
              <div className="text-xs text-text-muted font-mono">{row.tenant_id.slice(0, 8)}…</div>
            </div>
          </div>
        </td>
        <td className="px-4 py-3 text-sm text-center">{row.conversation_count}</td>
        <td className="px-4 py-3 text-sm text-center">{row.message_count}</td>
        <td className="px-4 py-3 text-sm text-center text-blue-600 font-mono">{fmt(row.input_tokens)}</td>
        <td className="px-4 py-3 text-sm text-center text-emerald-600 font-mono">{fmt(row.output_tokens)}</td>
        <td className="px-4 py-3 text-sm text-center font-semibold font-mono">{fmt(row.total_tokens)}</td>
        <td className="px-4 py-3 w-40">
          {Object.keys(row.modules).length > 0
            ? <ModuleBar modules={row.modules} />
            : <span className="text-xs text-text-muted">—</span>}
        </td>
        <td className="px-4 py-3 text-center text-text-muted">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-surface-secondary border-b border-border">
          <td colSpan={8} className="px-6 py-3">
            <div className="flex flex-wrap gap-3">
              {moduleEntries.length === 0
                ? <span className="text-xs text-text-muted">No module data</span>
                : moduleEntries.map(([mod, count]) => (
                  <div key={mod} className="flex items-center gap-2 bg-white rounded-lg px-3 py-1.5 border border-border text-sm">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ background: MODULE_COLORS[mod] || '#94a3b8' }}
                    />
                    <span className="font-medium">{MODULE_LABELS[mod] || mod}</span>
                    <span className="text-text-muted">{count} conv.</span>
                  </div>
                ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function AdminChatUsage() {
  const [usage, setUsage] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    apiClient.get('/superadmin/chat/usage')
      .then(res => setUsage(res.data.usage || []))
      .catch(() => setError('Failed to load usage data.'))
      .finally(() => setLoading(false));
  }, []);

  const totals = usage.reduce(
    (acc, r) => ({
      conversations: acc.conversations + r.conversation_count,
      messages: acc.messages + r.message_count,
      input: acc.input + r.input_tokens,
      output: acc.output + r.output_tokens,
      total: acc.total + r.total_tokens,
    }),
    { conversations: 0, messages: 0, input: 0, output: 0, total: 0 }
  );

  const chartData = usage.slice(0, 10).map(r => ({
    name: r.tenant_name,
    tokens: r.total_tokens,
  }));

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">AI Chat Usage</h1>
        <p className="text-text-muted text-sm mt-1">Token consumption and conversation activity per company.</p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Conversations', value: fmt(totals.conversations), icon: MessageSquare, color: 'text-indigo-600' },
          { label: 'Total Messages', value: fmt(totals.messages), icon: MessageSquare, color: 'text-blue-600' },
          { label: 'Input Tokens', value: fmt(totals.input), icon: Zap, color: 'text-amber-500' },
          { label: 'Output Tokens', value: fmt(totals.output), icon: TrendingUp, color: 'text-emerald-600' },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white border border-border rounded-xl p-4">
            <div className={`mb-2 ${color}`}><Icon size={18} /></div>
            <div className="text-2xl font-bold font-mono">{loading ? '—' : value}</div>
            <div className="text-xs text-text-muted mt-0.5">{label}</div>
          </div>
        ))}
      </div>

      {/* Bar chart — top companies by token usage */}
      {!loading && chartData.length > 0 && (
        <div className="bg-white border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-4">Top Companies by Token Usage</h2>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={fmt} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => [fmt(v), 'Tokens']} />
              <Bar dataKey="tokens" radius={[4, 4, 0, 0]}>
                {chartData.map((_, i) => (
                  <Cell key={i} fill={i === 0 ? '#6366f1' : '#c7d2fe'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Per-tenant table */}
      <div className="bg-white border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold">Usage by Company</h2>
        </div>
        {loading ? (
          <div className="p-8 text-center text-text-muted text-sm">Loading…</div>
        ) : error ? (
          <div className="p-8 text-center text-red-500 text-sm">{error}</div>
        ) : usage.length === 0 ? (
          <div className="p-8 text-center text-text-muted text-sm">No chat activity yet.</div>
        ) : (
          <table className="w-full text-left">
            <thead className="bg-surface-secondary text-xs font-medium text-text-muted uppercase tracking-wide">
              <tr>
                <th className="px-4 py-2">Company</th>
                <th className="px-4 py-2 text-center">Conversations</th>
                <th className="px-4 py-2 text-center">Messages</th>
                <th className="px-4 py-2 text-center">Input Tokens</th>
                <th className="px-4 py-2 text-center">Output Tokens</th>
                <th className="px-4 py-2 text-center">Total Tokens</th>
                <th className="px-4 py-2">Modules</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {usage.map(row => <TenantRow key={row.tenant_id} row={row} />)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
