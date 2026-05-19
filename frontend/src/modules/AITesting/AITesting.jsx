import React, { useState, useEffect, useRef } from 'react';
import {
  AlertCircle,
  CheckCircle,
  XCircle,
  Wrench,
  ChevronDown,
  ChevronUp,
  Download,
  Settings,
  Shield,
  Layers3,
  Database,
  Target,
  Loader2,
  GitPullRequest
} from 'lucide-react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { automatedTestingApi } from './services/connectors.api';
import Toast from '../LabValidation/components/Toast';
import './AITesting.css';

function cn(...inputs) {
  return twMerge(clsx(inputs));
}

function getAuthHeader() {
  const token = localStorage.getItem('connectx_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function getCurrentUserId() {
  try {
    const token = localStorage.getItem('connectx_token');
    if (!token) return 'anonymous';
    const parts = token.split('.');
    if (parts.length !== 3) return 'anonymous';
    const payload = JSON.parse(atob(parts[1]));
    return (
      payload.sub ||
      payload.user_id ||
      payload.userId ||
      payload.email ||
      payload.username ||
      'anonymous'
    );
  } catch {
    return 'anonymous';
  }
}

function getTenantForEnvironment(tenantName, selectedEnvironment) {
  const environmentSuffixMap = {
    QA: 'qa',
    Development: 'development',
    Production: 'production',
  };
  const targetSuffix = environmentSuffixMap[selectedEnvironment] || 'qa';
  const normalizedTenant = (tenantName || '').toString().trim();
  const tenantBase = normalizedTenant.replace(/_(qa|development|production)$/i, '');
  return `${tenantBase}_${targetSuffix}`.toLowerCase();
}

function buildReportMapKey(userId, tenantName) {
  return `${connectorReportMapKey}_${userId}_${tenantName}`;
}

const connectorChecks = [
  { key: 'config', label: 'Connector Configuration', icon: Settings },
  { key: 'dlp', label: 'Data Count Validation', icon: Shield },
  { key: 'mapping', label: 'Data Mapping Validation', icon: Layers3 },
  { key: 'ingestion', label: 'Data Ingestion Validation', icon: Database },
  { key: 'action', label: 'Action Validation', icon: Target },
  { key: 'loadTest', label: 'Load Test Validation', icon: Wrench },
];

const DEFAULT_CHECK_STATUS = 'Not Tested';
const NOT_TESTED_STATUS = 'N/A';
const testingCacheKey = 'aitesting_cache_v2';
const testingReloadMarkerKey = 'aitesting_cache_reload_marker_v2';
const connectorReportMapKey = 'aitesting_connector_report_map_v2';
const TESTING_CACHE_TTL_MS = 60 * 60 * 1000;
let testingMemoryCache = null;

function detectStatusFromText(text) {
  const normalized = (text || '').toString().toLowerCase();
  if (/\b(pass|passed|ok|healthy|success)\b/.test(normalized)) return 'Pass';
  if (/\b(fail|failed|error|unhealthy|alert)\b/.test(normalized)) return 'Fail';
  if (/\b(in\s*progress|running|processing)\b/.test(normalized)) return 'In Progress';
  return null;
}

function mapReportTestcaseToModalCheck(testcaseName) {
  const key = (testcaseName || '').toString().trim().toLowerCase();
  if (!key) return null;

  const compact = key.replace(/[^a-z0-9]/g, '');

  if (compact.startsWith('connector')) return 'Connector Configuration';
  if (compact.startsWith('datacount')) return 'Data Count Validation';
  if (compact.startsWith('datamapping')) return 'Data Mapping Validation';
  if (compact.startsWith('ingestion')) return 'Data Ingestion Validation';
  if (compact.startsWith('action') || compact.startsWith('actions')) return 'Action Validation';
  if (compact.startsWith('loadtest')) return 'Load Test Validation';

  return null;
}

function extractMappedStatusesFromReportSection(doc) {
  const groupedStatuses = Object.fromEntries(
    connectorChecks.map((check) => [check.label, []])
  );
  const nodes = Array.from(doc.querySelectorAll('tr, li, div'));
  const testcasePrefixRegex = /(connector[a-z0-9_\-\s]*|data[\s_\-]*count[a-z0-9_\-\s]*|data[\s_\-]*mapping[a-z0-9_\-\s]*|ingestion[a-z0-9_\-\s]*|actions?[a-z0-9_\-\s]*|load[\s_\-]*test[a-z0-9_\-\s]*)/i;

  nodes.forEach((node) => {
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;

    const testcaseMatch = text.match(testcasePrefixRegex);
    if (!testcaseMatch?.[1]) return;

    const testcaseName = testcaseMatch[1];
    const mappedCheck = mapReportTestcaseToModalCheck(testcaseName);
    if (!mappedCheck) return;

    const detectedStatus = detectStatusFromText(text);
    if (!detectedStatus) return;

    groupedStatuses[mappedCheck].push(detectedStatus);
  });

  const mappedStatuses = Object.fromEntries(
    connectorChecks.map((check) => {
      const statuses = groupedStatuses[check.label] || [];
      if (statuses.length === 0) return [check.label, NOT_TESTED_STATUS];
      const allPassed = statuses.every((status) => status === 'Pass');
      return [check.label, allPassed ? 'Pass' : 'Fail'];
    })
  );

  return mappedStatuses;
}

function getConnectorResultsArray(resultsPayload) {
  if (Array.isArray(resultsPayload?.data)) return resultsPayload.data;
  if (Array.isArray(resultsPayload)) return resultsPayload;
  return [];
}

function extractLatestRunResults(resultsPayload) {
  const results = getConnectorResultsArray(resultsPayload);
  if (results.length === 0) return [];

  const withRunTime = results
    .map((item) => ({
      item,
      ranAtTime: new Date(item?.ran_at || item?.ranAt || item?.executed_at || item?.created_at).getTime(),
    }))
    .sort((a, b) => (b.ranAtTime || 0) - (a.ranAtTime || 0));

  if (withRunTime.length === 0) return results;

  const latestItem = withRunTime[0]?.item;
  if (!latestItem) return results;

  const latestReportUrl = latestItem?.report_url || latestItem?.reportUrl;
  if (latestReportUrl) {
    const reportMatched = results.filter(
      (item) => (item?.report_url || item?.reportUrl) === latestReportUrl
    );
    if (reportMatched.length > 0) return reportMatched;
  }

  const latestRunId =
    latestItem?.run_id ||
    latestItem?.runId ||
    latestItem?.execution_id ||
    latestItem?.executionId ||
    latestItem?.test_run_id ||
    latestItem?.testRunId;
  if (latestRunId) {
    const runMatched = results.filter(
      (item) =>
        (item?.run_id || item?.runId || item?.execution_id || item?.executionId || item?.test_run_id || item?.testRunId) ===
        latestRunId
    );
    if (runMatched.length > 0) return runMatched;
  }

  const latestRunTime = withRunTime[0]?.ranAtTime;
  if (Number.isFinite(latestRunTime)) {
    const timeMatched = withRunTime
      .filter(({ ranAtTime }) => Number.isFinite(ranAtTime) && Math.abs(ranAtTime - latestRunTime) <= 60_000)
      .map(({ item }) => item);
    if (timeMatched.length > 0) return timeMatched;
  }

  return [latestItem];
}

function extractStatusesFromResultsPayload(resultsPayload) {
  const latestRunResults = extractLatestRunResults(resultsPayload);
  if (latestRunResults.length === 0) return null;

  const groupedStatuses = Object.fromEntries(
    connectorChecks.map((check) => [check.label, []])
  );

  latestRunResults.forEach((result) => {
    const testcaseName =
      result?.testcase_name ||
      result?.testcaseName ||
      result?.test_case_name ||
      result?.testCaseName ||
      result?.test_case ||
      result?.testcase ||
      result?.test_name ||
      result?.name ||
      '';
    const mappedCheck = mapReportTestcaseToModalCheck(testcaseName);
    if (!mappedCheck) return;

    const detectedStatus = detectStatusFromText(
      result?.status ||
      result?.testcase_status ||
      result?.testCaseStatus ||
      result?.test_status ||
      result?.result ||
      result?.state
    );
    if (!detectedStatus) return;

    groupedStatuses[mappedCheck].push(detectedStatus);
  });

  const hasMappedStatuses = Object.values(groupedStatuses).some((statuses) => statuses.length > 0);
  if (!hasMappedStatuses) return null;

  return Object.fromEntries(
    connectorChecks.map((check) => {
      const statuses = groupedStatuses[check.label] || [];
      if (statuses.length === 0) return [check.label, NOT_TESTED_STATUS];
      const allPassed = statuses.every((status) => status === 'Pass');
      return [check.label, allPassed ? 'Pass' : 'Fail'];
    })
  );
}

function extractLatestReportUrl(resultsPayload) {
  const results = getConnectorResultsArray(resultsPayload);
  if (results.length === 0) return null;
  const sorted = [...results].sort((a, b) => new Date(b.ran_at) - new Date(a.ran_at));
  const reportUrl = sorted[0]?.report_url || null;
  return normalizeConnectorReportUrl(reportUrl);
}

function normalizeConnectorReportUrl(reportUrl) {
  if (!reportUrl) return null;
  try {
    const parsed = new URL(reportUrl, window.location.origin);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const reportId = segments[segments.length - 1];
    if (!reportId) return reportUrl;
    return `/api/v1/testing/connector-report/${reportId}`;
  } catch {
    return reportUrl;
  }
}

function extractStatusesFromReportHtml(html) {
  const initialStatuses = Object.fromEntries(
    connectorChecks.map((check) => [check.label, NOT_TESTED_STATUS])
  );

  if (!html || typeof html !== 'string') return initialStatuses;

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const mappedStatuses = extractMappedStatusesFromReportSection(doc);

  return {
    ...initialStatuses,
    ...mappedStatuses,
  };
}

const CONNECTORS_PER_PAGE = 16;

function getLogo(logoId) {
  const logoColors = {
    splunk: 'bg-orange-500',
    azure: 'bg-blue-500',
    palo: 'bg-teal-500',
    crowd: 'bg-red-500',
    okta: 'bg-blue-700',
    aws: 'bg-orange-400',
    servo: 'bg-green-600',
    dog: 'bg-purple-500',
    ms: 'bg-blue-400',
    tenable: 'bg-cyan-600',
    proof: 'bg-black',
    sentinel: 'bg-blue-500',
    cisco: 'bg-blue-600',
    checkpoint: 'bg-red-600',
    fortinet: 'bg-green-500',
    mcafee: 'bg-red-500',
    symantec: 'bg-yellow-500',
    trendmicro: 'bg-gray-600',
    fireeye: 'bg-red-700',
    rapid7: 'bg-orange-600',
  };

  let identifier = logoId || 'unknown';
  if (typeof identifier === 'string') {
    identifier = identifier.toLowerCase();
    if (identifier.includes('splunk')) identifier = 'splunk';
    else if (identifier.includes('azure') || identifier.includes('sentinel')) identifier = 'azure';
    else if (identifier.includes('palo') || identifier.includes('cortex')) identifier = 'palo';
    else if (identifier.includes('crowd') || identifier.includes('falcon')) identifier = 'crowd';
    else if (identifier.includes('okta')) identifier = 'okta';
    else if (identifier.includes('aws')) identifier = 'aws';
    else if (identifier.includes('servicenow')) identifier = 'servo';
    else if (identifier.includes('datadog')) identifier = 'dog';
    else if (identifier.includes('microsoft') || identifier.includes('defender')) identifier = 'ms';
    else if (identifier.includes('tenable')) identifier = 'tenable';
    else if (identifier.includes('proofpoint')) identifier = 'proof';
  }

  return (
    <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs uppercase", logoColors[identifier] || 'bg-gray-400')}>
      {identifier.slice(0, 2)}
    </div>
  );
}

export default function AITesting() {
  const [selectedConnector, setSelectedConnector] = useState(null);
  const [platforms, setPlatforms] = useState([]);
  const [connectors, setConnectors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [headerEnvironment, setHeaderEnvironment] = useState('QA');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedConnectorStatuses, setSelectedConnectorStatuses] = useState(
    Object.fromEntries(connectorChecks.map((check) => [check.label, DEFAULT_CHECK_STATUS]))
  );
  const [loadingConnectorStatuses, setLoadingConnectorStatuses] = useState(false);
  const [hasLatestReport, setHasLatestReport] = useState(false);
  const [latestReportUrl, setLatestReportUrl] = useState(null);
  const [connectorReportMap, setConnectorReportMap] = useState({});
  const [toast, setToast] = useState({ message: '', type: 'info', visible: false });
  const [headerReportLoading, setHeaderReportLoading] = useState({
    exception: false,
    executive: false,
  });

  const previousScopeKeyRef = useRef(null);

  const skipWriteRef = useRef(false);

  useEffect(() => {
    const navigation = window?.performance?.getEntriesByType?.('navigation')?.[0];
    const isReload = navigation?.type === 'reload';
    const currentLoadId = String(window?.performance?.timeOrigin || Date.now());
    const lastHandledReloadId = sessionStorage.getItem(testingReloadMarkerKey);
    const shouldBypassCacheForReload = isReload && lastHandledReloadId !== currentLoadId;

    if (isReload) {
      sessionStorage.setItem(testingReloadMarkerKey, currentLoadId);
    }

    if (!shouldBypassCacheForReload) {
      if (testingMemoryCache?.connectors?.length || testingMemoryCache?.platforms?.length) {
        const isMemoryCacheFresh =
          typeof testingMemoryCache.cachedAt === 'number' &&
          Date.now() - testingMemoryCache.cachedAt < TESTING_CACHE_TTL_MS;
        if (isMemoryCacheFresh) {
          setPlatforms(testingMemoryCache.platforms || []);
          setConnectors(testingMemoryCache.connectors || []);
          setLoading(false);
          setError(null);
          return;
        }
        testingMemoryCache = null;
      }

      const cachedRaw = localStorage.getItem(testingCacheKey);
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw);
          const cachedAt = Number(cached.cachedAt);
          const isCacheFresh = Number.isFinite(cachedAt) && Date.now() - cachedAt < TESTING_CACHE_TTL_MS;
          if (isCacheFresh) {
            setPlatforms(cached.platforms || []);
            setConnectors(cached.connectors || []);
            testingMemoryCache = cached;
            setLoading(false);
            setError(null);
            return;
          }
          localStorage.removeItem(testingCacheKey);
        } catch {
          localStorage.removeItem(testingCacheKey);
        }
      }
    }

    fetchConnectorData();
  }, []);

  const fetchConnectorData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [platformsResponse, connectorsResponse] = await Promise.all([
        automatedTestingApi.getPlatforms(),
        automatedTestingApi.getConnectorSummaries()
      ]);

      const resolvedPlatforms = platformsResponse?.platforms || platformsResponse || [];
      const resolvedConnectors = connectorsResponse || [];
      setPlatforms(resolvedPlatforms);
      setConnectors(resolvedConnectors);
      const cachedAt = Date.now();
      testingMemoryCache = {
        platforms: resolvedPlatforms,
        connectors: resolvedConnectors,
        cachedAt,
      };
      localStorage.setItem(
        testingCacheKey,
        JSON.stringify({
          platforms: resolvedPlatforms,
          connectors: resolvedConnectors,
          cachedAt,
        })
      );
    } catch (err) {
      setError(err?.message || 'Failed to load connector data');
      setConnectors([]);
    } finally {
      setLoading(false);
    }
  };

  const downloadHeaderReport = async (reportUrl, fallbackFileName, reportType) => {
    const isExceptionReport = reportUrl.includes('exception-report');
    const isExecutiveReport = reportUrl.includes('executive-report');
    const loadingKey = reportType === 'exception' ? 'exception' : reportType === 'executive' ? 'executive' : null;

    if (loadingKey) {
      setHeaderReportLoading((prev) => ({ ...prev, [loadingKey]: true }));
    }

    try {
      const response = await fetch(reportUrl, {
        credentials: 'include',
        headers: { ...getAuthHeader() },
      });
      const contentType = response.headers.get('content-type') || '';

      if (!response.ok) {
        let detail = '';
        try {
          const payload = await response.json();
          detail = payload?.detail || payload?.message || '';
        } catch {
          detail = '';
        }
        const normalizedDetail = detail.toLowerCase();
        if (normalizedDetail.includes('exception report unavailable')) {
          setToast({ message: 'No Exception reports available yet', type: 'info', visible: true });
          return;
        }
        if (normalizedDetail.includes('executive report unavailable')) {
          setToast({ message: 'No Executive reports available yet', type: 'info', visible: true });
          return;
        }
        throw new Error(`Failed to download report: ${response.status}`);
      }

      if (contentType.includes('application/json')) {
        if (isExceptionReport || isExecutiveReport) {
          setToast({
            message: isExceptionReport
              ? 'No Exception reports available yet'
              : 'No Executive reports available yet',
            type: 'info',
            visible: true,
          });
          return;
        }
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const contentDisposition = response.headers.get('content-disposition') || '';
      const filenameMatch = contentDisposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
      const decodedFileName = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1])
        : filenameMatch?.[2] || fallbackFileName;

      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = decodedFileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (downloadError) {
      setToast({ message: 'Failed to download report', type: 'error', visible: true });
    } finally {
      if (loadingKey) {
        setHeaderReportLoading((prev) => ({ ...prev, [loadingKey]: false }));
      }
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  useEffect(() => {
    const currentPlatform = platforms.length > 0 ? platforms[0] : null;
    const platformBaseName = currentPlatform?.slug || currentPlatform?.name || 'sacunxt';
    const tenantName = getTenantForEnvironment(platformBaseName, headerEnvironment);
    const userId = getCurrentUserId();
    const scopeKey = `${userId}_${tenantName}`;

    if (previousScopeKeyRef.current === scopeKey) return;
    previousScopeKeyRef.current = scopeKey;

    skipWriteRef.current = true;

    setConnectorReportMap({});

    const key = buildReportMapKey(userId, tenantName);
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        setConnectorReportMap(JSON.parse(cached));
      }
    } catch {
    }
  }, [platforms, headerEnvironment]);

  useEffect(() => {
    if (skipWriteRef.current) {
      skipWriteRef.current = false;
      return;
    }

    const currentPlatform = platforms.length > 0 ? platforms[0] : null;
    const platformBaseName = currentPlatform?.slug || currentPlatform?.name || 'sacunxt';
    const tenantName = getTenantForEnvironment(platformBaseName, headerEnvironment);
    const userId = getCurrentUserId();
    const key = buildReportMapKey(userId, tenantName);

    try {
      localStorage.setItem(key, JSON.stringify(connectorReportMap));
    } catch {
    }
  }, [connectorReportMap, platforms, headerEnvironment]);

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredConnectors = connectors.filter((connector) => {
    const searchableValues = [connector.name, connector.connector_name, connector.platform_slug]
      .filter(Boolean)
      .map((value) => value.toString().toLowerCase());
    return !normalizedSearch || searchableValues.some((value) => value.includes(normalizedSearch));
  }).sort((a, b) => {
    const aIsCortex = a.name?.toLowerCase().includes('cortex') || a.platform_slug?.toLowerCase().includes('cortex');
    const bIsCortex = b.name?.toLowerCase().includes('cortex') || b.platform_slug?.toLowerCase().includes('cortex');
    if (aIsCortex && !bIsCortex) return -1;
    if (!aIsCortex && bIsCortex) return 1;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(filteredConnectors.length / CONNECTORS_PER_PAGE));
  const activePage = Math.min(currentPage, totalPages);
  const paginatedConnectors = filteredConnectors.slice(
    (activePage - 1) * CONNECTORS_PER_PAGE,
    activePage * CONNECTORS_PER_PAGE
  );
  const pageStart = filteredConnectors.length === 0 ? 0 : (activePage - 1) * CONNECTORS_PER_PAGE + 1;
  const pageEnd = Math.min(activePage * CONNECTORS_PER_PAGE, filteredConnectors.length);

  const pageItems = (() => {
    if (totalPages <= 1) return [1];
    const items = [1];
    let start = Math.max(2, activePage - 2);
    let end = Math.min(totalPages - 1, activePage + 4);

    if (activePage <= 4) {
      start = 2;
      end = Math.min(totalPages - 1, 7);
    }
    if (activePage >= totalPages - 3) {
      start = Math.max(2, totalPages - 6);
      end = totalPages - 1;
    }
    if (start > 2) items.push('left-ellipsis');
    for (let page = start; page <= end; page += 1) items.push(page);
    if (end < totalPages - 1) items.push('right-ellipsis');
    if (totalPages > 1) items.push(totalPages);
    return items;
  })();

  const currentPlatform = platforms.length > 0 ? platforms[0] : null;
  const platformBaseName = currentPlatform?.slug || currentPlatform?.name || 'sacunxt';
  const selectedTenantName = getTenantForEnvironment(platformBaseName, headerEnvironment);

  const handleConnectorExpand = async (connector) => {
    if (selectedConnector?.id === connector.id) {
      setSelectedConnector(null);
      setHasLatestReport(false);
      setLatestReportUrl(null);
      return;
    }

    const cached = connectorReportMap[connector.id];
    if (cached) {
      setSelectedConnector(connector);
      setHasLatestReport(cached.hasReport || false);
      setLatestReportUrl(cached.reportUrl || null);
      setSelectedConnectorStatuses(
        cached.statuses && Object.keys(cached.statuses).length > 0
          ? cached.statuses
          : Object.fromEntries(connectorChecks.map((check) => [check.label, DEFAULT_CHECK_STATUS]))
      );
      return;
    }

    setSelectedConnector(connector);
    setLoadingConnectorStatuses(true);
    setHasLatestReport(false);
    setLatestReportUrl(null);
    setSelectedConnectorStatuses(
      Object.fromEntries(connectorChecks.map((check) => [check.label, DEFAULT_CHECK_STATUS]))
    );

    try {
      const connectionName = connector.client_name
        ? getTenantForEnvironment(connector.client_name, headerEnvironment)
        : selectedTenantName;
      const resultsPayload = await automatedTestingApi.getConnectorTestcaseResults(
        connector.id,
        connectionName
      );
      const reportUrl = extractLatestReportUrl(resultsPayload);

      if (!reportUrl) {
        const entry = { hasReport: false, reportUrl: null, statuses: {}, failCount: 0 };
        setConnectorReportMap((prev) => ({ ...prev, [connector.id]: entry }));
        setHasLatestReport(false);
        setLatestReportUrl(null);
        return;
      }

      let statuses = extractStatusesFromResultsPayload(resultsPayload);
      if (!statuses) {
        try {
          const reportResponse = await fetch(reportUrl, {
            credentials: 'include',
            headers: { ...getAuthHeader() },
          });
          if (reportResponse.ok) {
            const html = await reportResponse.text();
            statuses = extractStatusesFromReportHtml(html);
          }
        } catch (_) {
          statuses = {};
        }
      }

      const failCount = statuses
        ? Object.values(statuses).filter((s) => s === 'Fail').length
        : 0;
      const entry = { hasReport: true, reportUrl, statuses: statuses || {}, failCount };

      setConnectorReportMap((prev) => ({ ...prev, [connector.id]: entry }));
      setHasLatestReport(true);
      setLatestReportUrl(reportUrl);
      setSelectedConnectorStatuses(
        statuses && Object.keys(statuses).length > 0
          ? statuses
          : Object.fromEntries(connectorChecks.map((check) => [check.label, DEFAULT_CHECK_STATUS]))
      );
    } catch (_) {
      const entry = { hasReport: false, reportUrl: null, statuses: {}, failCount: 0 };
      setConnectorReportMap((prev) => ({ ...prev, [connector.id]: entry }));
      setHasLatestReport(false);
      setLatestReportUrl(null);
    } finally {
      setLoadingConnectorStatuses(false);
    }
  };

  const downloadLatestReport = async () => {
    const resolvedReportUrl = normalizeConnectorReportUrl(latestReportUrl);
    if (!resolvedReportUrl) {
      setToast({ message: 'No latest report available', type: 'info', visible: true });
      return;
    }

    try {
      const response = await fetch(resolvedReportUrl, {
        credentials: 'include',
        headers: { ...getAuthHeader() },
      });
      if (!response.ok) {
        throw new Error(`Failed to download report: ${response.status}`);
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const contentDisposition = response.headers.get('content-disposition') || '';
      const filenameMatch = contentDisposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
      const decodedFileName = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1])
        : filenameMatch?.[2] || 'latest-report.html';

      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = decodedFileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (downloadError) {
      setToast({ message: 'Failed to download latest report', type: 'error', visible: true });
    }
  };

  return (
    <div className="ai-testing-wrapper bg-[#F8FAFC] text-[#0F172A] font-sans relative">
      <main className="overflow-auto p-8 relative">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-8">
          <div>
            <h2 className="text-[1.5rem] font-bold tracking-tight text-[#0F172A] mb-1">AI Testing</h2>
            <p className="text-[#64748B] text-base">Automated Connector Testing & Self-Healing</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => downloadHeaderReport(
                `/api/v1/testing/exception-report?connection_name=${encodeURIComponent(selectedTenantName)}`,
                `exception-report-${selectedTenantName || 'tenant'}.html`,
                'exception'
              )}
              disabled={loading || headerReportLoading.exception}
              className="flex items-center gap-2 px-4 py-2 bg-[#EF4444]/10 text-[#EF4444] rounded-lg font-medium text-sm hover:bg-[#EF4444]/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {headerReportLoading.exception ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {headerReportLoading.exception ? 'Downloading...' : 'Download Exception Report'}
            </button>
            <button
              onClick={() => downloadHeaderReport(
                `/api/v1/testing/executive-report?connection_name=${encodeURIComponent(selectedTenantName)}`,
                `executive-summary-${selectedTenantName || 'tenant'}.html`,
                'executive'
              )}
              disabled={loading || headerReportLoading.executive}
              className="flex items-center gap-2 px-4 py-2 bg-[#6366F1] text-white rounded-lg font-medium text-sm hover:bg-[#4F46E5] transition-colors shadow-sm shadow-[#6366F1]/30 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {headerReportLoading.executive ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {headerReportLoading.executive ? 'Downloading...' : 'Download Executive Summary'}
            </button>
          </div>
        </div>

        {error && !loading && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-8">
            <div className="flex items-center gap-2 text-red-800">
              <XCircle className="w-5 h-5" />
              <span>{error}</span>
            </div>
            <button
              onClick={fetchConnectorData}
              className="mt-2 text-sm text-red-700 underline hover:text-red-800"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-[#6366F1] mb-4" />
            <p className="text-[#64748B]">Loading connector data...</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
              <div className="flex items-center gap-4 flex-1">
                <select
                  value={headerEnvironment}
                  onChange={(e) => setHeaderEnvironment(e.target.value)}
                  className="border border-[#D1D5DB] rounded-[10px] px-3 py-[9px] text-[13px] text-[#111827] bg-white outline-none focus:border-[#818CF8] focus:ring-4 focus:ring-[#6366F1]/15"
                >
                  <option value="QA">QA</option>
                  <option value="Development" disabled>Development</option>
                  <option value="Production" disabled>Production</option>
                </select>
                <input
                  type="text"
                  placeholder="Search connectors by name or platform"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full max-w-[420px] border border-[#D1D5DB] rounded-[10px] px-3 py-[9px] text-[13px] text-[#111827] bg-white outline-none focus:border-[#818CF8] focus:ring-4 focus:ring-[#6366F1]/15"
                  aria-label="Search connectors"
                />
              </div>
              <span className="font-semibold text-sm text-[#64748B] whitespace-nowrap">
                Showing {pageStart}-{pageEnd} of {filteredConnectors.length} connectors
              </span>
            </div>

            {/* Connector Test Results Section */}
            <div className="mb-4">
              <h3 className="text-[1rem] font-[600] text-[#0F172A] mb-1">Connector Test Results</h3>
              <p className="text-sm text-[#64748B]">Click to expand test details. Failures auto-create support tickets.</p>
            </div>

            <div className="ai-testing-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 pb-2">
              {paginatedConnectors.length > 0 ? (
                paginatedConnectors.map((connector, i) => (
                  <div
                    key={connector.id || i}
                    className="ai-testing-card cursor-pointer"
                    onClick={() => handleConnectorExpand(connector)}
                  >
                    <div className="flex items-center justify-between">
                      {getLogo(connector.platform_slug || connector.name)}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleConnectorExpand(connector);
                        }}
                        className="p-1 rounded-md text-[#64748B] hover:bg-[#F1F5F9] transition-colors"
                        aria-label={selectedConnector?.id === connector.id ? 'Close connector details popup' : 'Open connector details popup'}
                        aria-expanded={selectedConnector?.id === connector.id}
                      >
                        {selectedConnector?.id === connector.id ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <div className="ai-testing-card-body">
                      <div className="ai-testing-card-title">{connector.name || connector.connector_name}</div>
                      <div className="ai-testing-card-dots">
                        {Array.isArray(connector.test_history) ? connector.test_history.map((h, idx) => (
                          <div
                            key={idx}
                            className={cn(
                              "w-2 h-2 rounded-full",
                              h === 1 ? "bg-[#10B981]" : h === 0 ? "bg-[#EF4444]" : "bg-[#E2E8F0]"
                            )}
                          />
                        )) : [0, 0, 0, 0, 0].map((_h, idx) => (
                          <div key={idx} className="w-2 h-2 rounded-full bg-[#E2E8F0]" />
                        ))}
                      </div>
                      {(() => {
                        const report = connectorReportMap[connector.id];
                        const reportsFetched = connector.id in connectorReportMap;
                        const failCount = report?.failCount ?? 0;
                        const hasFail = report?.hasReport && failCount > 0;
                        const hasReport = report?.hasReport;
                        const isInProgress = !hasReport && Array.isArray(connector.test_history) && connector.test_history.includes(2);
                        const isNotTested = !reportsFetched || !hasReport;
                        const statusLabel = hasFail
                          ? `${failCount} Failed`
                          : isNotTested
                            ? 'N/A'
                            : 'All Passed';
                        return (
                          <div className={cn(
                            "ai-testing-card-status",
                            hasFail
                              ? "bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]"
                              : isInProgress
                                ? "bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]"
                                : isNotTested
                                  ? "bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]"
                                  : "text-[#16A34A]"
                          )}>
                            {hasFail ? (
                              <XCircle className="w-3.5 h-3.5" />
                            ) : isInProgress ? (
                              <AlertCircle className="w-3.5 h-3.5" />
                            ) : isNotTested ? (
                              <AlertCircle className="w-3.5 h-3.5" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            {statusLabel}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full bg-white border border-dashed border-[#CBD5E1] rounded-xl p-8 text-sm text-[#64748B] text-center">
                  No connectors found for the selected filters.
                </div>
              )}
            </div>

            {filteredConnectors.length > 0 && totalPages > 1 && (
              <div className="ai-testing-pagination flex items-center justify-center gap-1 mb-8 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  disabled={activePage === 1}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
                >
                  Previous
                </button>
                {totalPages <= 1 ? (
                  <button
                    type="button"
                    className="w-8 h-8 rounded-lg text-xs font-medium transition-colors ib-pagination-btn bg-primary text-primary-foreground shadow-sm ib-pagination-btn-active"
                  >
                    1
                  </button>
                ) : (
                  pageItems.map((item) =>
                    typeof item === 'number' ? (
                      <button
                        type="button"
                        key={`page-${item}`}
                        onClick={() => setCurrentPage(item)}
                        className={cn(
                          'w-8 h-8 rounded-lg text-xs font-medium transition-colors ib-pagination-btn',
                          activePage === item
                            ? 'bg-primary text-primary-foreground shadow-sm ib-pagination-btn-active'
                            : 'bg-muted/50 border border-border text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {item}
                      </button>
                    ) : (
                      <span key={item} className="px-1 text-muted-foreground">...</span>
                    )
                  )
                )}
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={activePage === totalPages || totalPages <= 1}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
                >
                  Next
                </button>
              </div>
            )}

            {selectedConnector && (
              <div
                className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4"
                onClick={() => setSelectedConnector(null)}
              >
                <div
                  className="w-full max-w-2xl max-h-[85vh] overflow-auto bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl p-6"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                      <h4 className="text-xl font-semibold text-[#0F172A]">{selectedConnector.name || selectedConnector.connector_name}</h4>
                      <p className="text-sm text-[#64748B]">Connector testcase details</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedConnector(null)}
                      className="px-3 py-1.5 text-sm rounded-lg bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0] transition-colors"
                    >
                      X
                    </button>
                  </div>

                  <div className="border-t border-[#E5E7EB] pt-4 mt-1 space-y-3">
                    {loadingConnectorStatuses ? (
                      <p className="text-xs text-[#64748B]">Loading testcase statuses from latest report...</p>
                    ) : hasLatestReport ? (
                      connectorChecks.map((check) => {
                        const CheckIcon = check.icon;
                        const checkStatus = selectedConnectorStatuses[check.label] || DEFAULT_CHECK_STATUS;
                        const statusClass = checkStatus === 'Fail'
                          ? 'bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]'
                          : checkStatus === 'In Progress'
                            ? 'bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]'
                            : checkStatus === NOT_TESTED_STATUS
                              ? 'bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]'
                              : 'bg-[#DCFCE7] text-[#16A34A] border border-[#BBF7D0]';

                        return (
                          <div key={check.key} className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-[#0F172A] min-w-0">
                              <CheckIcon className="w-4 h-4 text-[#111827] shrink-0" />
                              <span className="text-sm truncate">{check.label}</span>
                            </div>
                            <span className={cn('text-sm font-medium px-3 py-1 rounded-lg whitespace-nowrap', statusClass)}>
                              {checkStatus === 'Pass' ? '✓ Pass' : checkStatus}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#64748B]">
                        No latest report found for this connector. Testcase status details are unavailable.
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={downloadLatestReport}
                      disabled={!hasLatestReport || loadingConnectorStatuses}
                      className="w-full mt-2 flex items-center justify-center gap-2 rounded-full px-4 py-2.5 bg-[#E6E5F6] text-[#4338CA] text-base font-medium hover:bg-[#dddaf3] transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#E6E5F6]"
                    >
                      <Download className="w-4 h-4" />
                      Download Latest Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setToast({ message: 'No self-healing PR links available yet.', type: 'info', visible: true })}
                      className="w-full mt-2 flex items-center justify-center gap-2 rounded-full px-4 py-2.5 bg-[#E6E5F6] text-[#4338CA] text-base font-medium hover:bg-[#dddaf3] transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-[#E6E5F6]"
                    >
                      <GitPullRequest className="w-4 h-4" />
                      View Self-Healing PR
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {toast.visible && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast({ ...toast, visible: false })}
            duration={3000}
          />
        )}
      </main>
    </div>
  );
}
