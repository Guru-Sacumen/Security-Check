import React, { useMemo, useState } from 'react';
import { Database, Upload, Search, Loader2, Link as LinkIcon } from 'lucide-react';

const ConnectorsTab = ({
  connectors,
  integrationsCountByConnector,
  loading,
  error,
  onImport,
  onOpenConnector,
  onOpenIntegrations,
}) => {
  const [search, setSearch] = useState('');
  const [file, setFile] = useState(null);
  const [importing, setImporting] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return connectors;
    }
    return connectors.filter((row) => row.name.toLowerCase().includes(term));
  }, [connectors, search]);

  const handleImport = async () => {
    if (!file || importing) {
      return;
    }

    setImporting(true);
    try {
      await onImport(file);
      setFile(null);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-8 overflow-y-scroll" style={{ backgroundColor: 'var(--bg-page)', height: 'calc(100vh - 80px)' }}>
      <div className="mb-6 flex flex-wrap items-end gap-4 justify-between">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>SacuNXT Connectors</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Import and manage connector configurations.</p>
        </div>

        <div className="flex items-center gap-2">
          <label className="px-3 py-2 rounded-lg border border-border-light bg-white text-sm cursor-pointer">
            <span className="inline-flex items-center gap-2">
              <Upload className="w-4 h-4" />
              {file ? file.name : 'Choose JSON'}
            </span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(event) => setFile(event.target.files?.[0] || null)}
            />
          </label>
          <button
            type="button"
            disabled={!file || importing}
            onClick={handleImport}
            className="px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50"
            style={{ backgroundColor: 'var(--brand-purple)' }}
          >
            {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Import'}
          </button>
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2 rounded-lg bg-white border border-border-light px-3 py-2 max-w-md">
        <Search className="w-4 h-4 text-text-muted" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search connectors..."
          className="w-full outline-none text-sm"
        />
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--brand-purple)' }} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((connector) => {
            const integrationsCount = integrationsCountByConnector[String(connector.id).toLowerCase()] || 0;
            return (
              <div
                key={connector.id}
                className="bg-white rounded-xl border border-border-light p-5 shadow-sm cursor-pointer transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
                onClick={() => onOpenConnector(connector.id)}
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600">
                    <Database className="w-5 h-5" />
                  </div>
                  <button
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-border-light hover:bg-slate-50"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenConnector(connector.id);
                    }}
                  >
                    Details
                  </button>
                </div>

                <h3 className="text-base font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>
                  {connector.name}
                </h3>

                <div className="space-y-2 text-sm">
                  <button
                    className="w-full rounded-lg border border-border-light px-3 py-2 text-left hover:bg-slate-50"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenIntegrations(connector.id);
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-text-muted">
                        <LinkIcon className="w-4 h-4" /> Integrations
                      </span>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{integrationsCount}</span>
                    </div>
                  </button>

                  <div className="flex items-center justify-between px-1">
                    <span style={{ color: 'var(--text-muted)' }}>Ingestions</span>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{connector.numberOfIngestions}</span>
                  </div>

                  <div className="flex items-center justify-between px-1">
                    <span style={{ color: 'var(--text-muted)' }}>Actions</span>
                    <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{connector.numberOfActions}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && filtered.length === 0 && (
        <div className="text-center py-14 text-sm" style={{ color: 'var(--text-muted)' }}>
          No connectors found.
        </div>
      )}
    </div>
  );
};

export default ConnectorsTab;
