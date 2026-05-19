import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Check,
  Rocket,
  Star,
  Plus,
  Send,
  ArrowRight,
  X,
  Upload,
  FileText,
  Trash2,
  Download,
} from 'lucide-react';
import { useAuth } from '@hooks/useAuth';
import apiClient from '@services/apiClient';
import { connectorsApi } from './services/connectors.api';
import { connectorsEndpoints } from './services/connectors/endpoints';
import { ticketService } from '../support/services/ticketService';
import { attachmentService } from '../support/services/attachmentService';
import { useTheme } from '../../contexts/ThemeContext';
import './IntegrationLibrary.css';
import { normalizeApiOrigin } from '../../common/utils/apiUtils';

const PAGE_SIZE = 12;

const API_ORIGIN = normalizeApiOrigin();
const API_BASE_URL = `${API_ORIGIN}`;

const resolveAssetUrl = (url) => {
  const value = String(url || '').trim();
  if (!value) return '';
  const googleDriveMatch = value.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (googleDriveMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${googleDriveMatch[1]}&sz=w1000`;
  }
  const googleDriveOpenMatch = value.match(/[?&]id=([^&]+)/i);
  if (value.includes('drive.google.com') && googleDriveOpenMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${googleDriveOpenMatch[1]}&sz=w1000`;
  }
  if (value.startsWith('http://') || value.startsWith('https://') || value.startsWith('data:')) {
    return value;
  }
  if (value.startsWith('/')) return `${API_BASE_URL}${value}`;
  return `${API_BASE_URL}/${value}`;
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
  const idMatch = value.match(/[?&]id=([^&]+)/i);
  if (value.includes('drive.google.com') && idMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${idMatch[1]}`;
  }
  return '';
};

const isPlaceholderLogoUrl = (url) => {
  const value = String(url || '').trim().toLowerCase();
  return value.includes('via.placeholder.com');
};

const hasUsableLogoUrl = (url) => {
  const value = String(url || '').trim();
  if (!value) return false;
  return !isPlaceholderLogoUrl(value);
};

const getConnectorInitials = (name) => {
  const value = String(name || '').trim();
  const characters = value.match(/[a-z0-9]/gi) || [];
  return (characters.slice(0, 2).join('') || 'CX').toUpperCase();
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};

// Logo cache to avoid re-fetching the same logos
const logoCache = new Map();
const LOGO_CACHE_EXPIRY = 5 * 60 * 1000; // 5 minutes

const getCachedLogo = (logoUrl) => {
  const cached = logoCache.get(logoUrl);
  if (cached && Date.now() < cached.expiry) {
    return cached.url;
  }
  return null;
};

const setCachedLogo = (logoUrl, finalUrl) => {
  logoCache.set(logoUrl, {
    url: finalUrl,
    expiry: Date.now() + LOGO_CACHE_EXPIRY,
  });
};

const cleanupExpiredCacheEntries = () => {
  const now = Date.now();
  let cleaned = 0;
  for (const [key, value] of logoCache.entries()) {
    if (now >= value.expiry) {
      logoCache.delete(key);
      cleaned++;
    }
  }
  return cleaned;
};

const clearLogoCache = () => {
  const size = logoCache.size;
  logoCache.clear();
  return size;
};

// Periodically clean up expired cache entries (every 5 minutes)
if (typeof window !== 'undefined') {
  setInterval(() => {
    const cleaned = cleanupExpiredCacheEntries();
    if (cleaned > 0) {
    }
  }, 5 * 60 * 1000);
  
  // Expose cache functions globally for debugging
  window.__connectorLogoCache = {
    clear: clearLogoCache,
    cleanup: cleanupExpiredCacheEntries,
    size: () => logoCache.size,
    getCache: () => Object.fromEntries(logoCache),
  };
}

const ConnectorLogo = ({ logoUrl, name, alt, onImageClick }) => {
  const resolvedLogoUrl = useMemo(() => resolveAssetUrl(logoUrl), [logoUrl]);
  const [currentSrc, setCurrentSrc] = useState(() => {
    // Check cache first
    const cached = getCachedLogo(resolvedLogoUrl);
    if (cached) {
      return cached;
    }
    return hasUsableLogoUrl(resolvedLogoUrl) ? resolvedLogoUrl : '';
  });
  const [usedDriveFallback, setUsedDriveFallback] = useState(false);

  useEffect(() => {
    // Check cache first
    const cached = getCachedLogo(resolvedLogoUrl);
    if (cached) {
      setCurrentSrc(cached);
      setUsedDriveFallback(false);
      return;
    }
    
    setCurrentSrc(hasUsableLogoUrl(resolvedLogoUrl) ? resolvedLogoUrl : '');
    setUsedDriveFallback(false);
  }, [resolvedLogoUrl]);

  const handleError = useCallback(() => {
    if (!usedDriveFallback) {
      const fallbackUrl = resolveDriveFallbackUrl(logoUrl || resolvedLogoUrl);
      if (fallbackUrl && fallbackUrl !== currentSrc) {
        setUsedDriveFallback(true);
        setCurrentSrc(fallbackUrl);
        return;
      }
    }
    setCurrentSrc('');
  }, [currentSrc, logoUrl, resolvedLogoUrl, usedDriveFallback]);

  const handleLoad = useCallback(() => {
    // Cache the successfully loaded URL
    if (currentSrc && hasUsableLogoUrl(currentSrc)) {
      setCachedLogo(resolvedLogoUrl, currentSrc);
    }
  }, [currentSrc, resolvedLogoUrl]);

  if (!currentSrc) {
    return (
      <div className="ib-connector-logo-shell" aria-label={alt || name}>
        <div className="ib-connector-logo-fallback">
          <span className="ib-connector-logo-fallback-text">{getConnectorInitials(name)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="ib-connector-logo-shell">
      <img
        src={currentSrc}
        alt={alt || name}
        onError={handleError}
        onLoad={handleLoad}
        onClick={(e) => {
          e.stopPropagation();
          onImageClick && onImageClick(currentSrc, name);
        }}
        loading="lazy"
        decoding="async"
        className="ib-connector-logo-media"
      />
    </div>
  );
};

const normalizeConnectorKey = (value) => String(value || '').trim().toLowerCase();
const normalizeCategoryKey = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const normalizeRequestStatus = (value) => {
  const raw = String(value || '').trim().toUpperCase();
  const normalized = raw.includes('.') ? raw.split('.').pop() : raw;
  if (normalized === 'APPROVED') return 'GRANTED';
  if (normalized === 'REJECTED' || normalized === 'DENIED') return 'DECLINED';
  return normalized;
};

const parseUsecaseSections = (usecaseText) => {
  const ingestion = [];
  const action = [];
  const raw = String(usecaseText || '').trim();
  if (!raw) return { ingestion, action };

  const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean);
  lines.forEach((line) => {
    const lower = line.toLowerCase();
    if (lower.startsWith('ingestion:')) {
      ingestion.push(line.split(':', 2)[1]?.trim() || '');
    } else if (lower.startsWith('action:')) {
      action.push(line.split(':', 2)[1]?.trim() || '');
    } else {
      ingestion.push(line);
    }
  });

  return {
    ingestion: ingestion.filter(Boolean),
    action: action.filter(Boolean),
  };
};

const RECOMMENDED_REASONS = [
  'Top XDR choice for autonomous threat response',
  'Essential for cloud-native application protection',
  'Intelligence-driven threat detection complement',
  'Zero-trust network access for hybrid environments',
  'Critical for data security posture management',
];

const buildCategoryDiverseRecommendations = (connectors, maxItems = 20) => {
  const categoryBuckets = new Map();
  (connectors || []).forEach((connector) => {
    const category = String(connector?.type || 'Other').trim() || 'Other';
    if (!categoryBuckets.has(category)) categoryBuckets.set(category, []);
    categoryBuckets.get(category).push(connector);
  });

  const categoryOrder = Array.from(categoryBuckets.keys()).sort((a, b) => {
    const countDiff = (categoryBuckets.get(b)?.length || 0) - (categoryBuckets.get(a)?.length || 0);
    if (countDiff !== 0) return countDiff;
    return a.localeCompare(b);
  });

  const selected = [];
  let cursor = 0;
  while (selected.length < maxItems && categoryOrder.length > 0) {
    const category = categoryOrder[cursor % categoryOrder.length];
    const bucket = categoryBuckets.get(category) || [];
    if (bucket.length > 0) {
      selected.push(bucket.shift());
    }
    if (bucket.length === 0) {
      categoryBuckets.delete(category);
      categoryOrder.splice(cursor % categoryOrder.length, 1);
      if (categoryOrder.length === 0) break;
      continue;
    }
    cursor += 1;
  }
  return selected;
};


const decodeToken = (token) => {
  try {
    const payloadPart = token?.split('.')?.[1];
    if (!payloadPart) return {};
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded));
  } catch {
    return {};
  }
};

const IntegrationLibrary = () => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const token = localStorage.getItem('connectx_token') || localStorage.getItem('authToken') || '';
  const decoded = decodeToken(token);
  const storedUser = (() => {
    try {
      const raw = localStorage.getItem('connectx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();
  const [tenantId, setTenantId] = useState(
    localStorage.getItem('connectx_tenant_id') ||
      user?.tenant_id ||
      storedUser?.tenant_id ||
      decoded.tenant_id ||
      decoded.tid ||
      import.meta.env.VITE_TENANT_ID ||
      '',
  );

  const [purchased, setPurchased] = useState([]);
  const [marketplaceItems, setMarketplaceItems] = useState([]);
  const [firstPageMarketplaceItems, setFirstPageMarketplaceItems] = useState([]);
  const [recommendedPoolItems, setRecommendedPoolItems] = useState([]);
  const [recommendedConnectorsData, setRecommendedConnectorsData] = useState([]);
  const [requests, setRequests] = useState([]);
  const [stats, setStats] = useState({
    total_purchased: 0,
    deployed: 0,
    in_progress: 0,
    marketplace_total: 0,
  });
  const [connectorTypes, setConnectorTypes] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestConnectorId, setRequestConnectorId] = useState('');
  const [requestConnectorName, setRequestConnectorName] = useState('');
  const [isCustomConnectorRequest, setIsCustomConnectorRequest] = useState(false);
  const [requestUseCaseFile, setRequestUseCaseFile] = useState(null);
  const [requestCustomUseCases, setRequestCustomUseCases] = useState('');
  const [requestPriority, setRequestPriority] = useState('Medium');
  const [requestDueDate, setRequestDueDate] = useState('');
  const [connectorNameError, setConnectorNameError] = useState('');
  const [dueDateError, setDueDateError] = useState('');
  const [requestUseCaseFileError, setRequestUseCaseFileError] = useState('');
  const [connectorUsecases, setConnectorUsecases] = useState({ ingestion: [], action: [] });
  const [connectorUsecasesLoading, setConnectorUsecasesLoading] = useState(false);
  const [busyConnector, setBusyConnector] = useState('');
  const fileInputRef = useRef(null);
  const [showConnectorDetailsModal, setShowConnectorDetailsModal] = useState(false);
  const [selectedConnectorForDetails, setSelectedConnectorForDetails] = useState(null);
  const [connectorDetailsLoading, setConnectorDetailsLoading] = useState(false);
  const [connectorDetails, setConnectorDetails] = useState(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [selectedImage, setSelectedImage] = useState('');
  const [selectedImageName, setSelectedImageName] = useState('');

  useEffect(() => {
    const nextTenantId =
      localStorage.getItem('connectx_tenant_id') ||
      user?.tenant_id ||
      storedUser?.tenant_id ||
      decoded.tenant_id ||
      decoded.tid ||
      import.meta.env.VITE_TENANT_ID ||
      '';
    if (nextTenantId && nextTenantId !== tenantId) {
      setTenantId(nextTenantId);
      localStorage.setItem('connectx_tenant_id', nextTenantId);
    }
  }, [tenantId, user?.tenant_id, storedUser?.tenant_id, decoded.tenant_id, decoded.tid]);

  useEffect(() => {
    if (tenantId) return;
    let active = true;
    apiClient
      .get('/users/me')
      .then((response) => {
        const resolvedTenantId = String(response?.data?.tenant_id || '').trim();
        if (!active || !resolvedTenantId) return;
        localStorage.setItem('connectx_tenant_id', resolvedTenantId);
        setTenantId(resolvedTenantId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tenantId]);

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2400);
  };

  const loadMarketplace = useCallback(async () => {
    if (!tenantId) return;
    const data = await connectorsApi.getMarketplaceConnectors(tenantId, {
      search,
      category,
      page,
      per_page: PAGE_SIZE,
    });
    setMarketplaceItems(data.items || []);
    setPages(data.pages || 1);
    // Cache first page items for recommendations (only when not filtering/searching)
    if (page === 1 && !search && category === 'ALL') {
      setFirstPageMarketplaceItems(data.items || []);
      if ((data.pages || 1) > 1) {
        const totalPages = Number(data.pages || 1);
        const candidatePages = [2, 3, Math.ceil(totalPages / 2), Math.max(2, totalPages - 1), totalPages]
          .filter((p) => p > 1 && p <= totalPages);
        const uniquePages = [...new Set(candidatePages)];
        const recommendedPageRows = await Promise.all(
          uniquePages.map((p) =>
            connectorsApi.getMarketplaceConnectors(tenantId, {
              search: '',
              category: 'ALL',
              page: p,
              per_page: PAGE_SIZE,
            }),
          ),
        );

        const byId = new Map();
        recommendedPageRows.forEach((row) => {
          (row?.items || []).forEach((connector) => {
            const key = normalizeConnectorKey(connector?.connector_id || connector?.name);
            if (key && !byId.has(key)) byId.set(key, connector);
          });
        });
        setRecommendedPoolItems(Array.from(byId.values()));
      } else {
        setRecommendedPoolItems(data.items || []);
      }
    }
  }, [tenantId, search, category, page]);

  const loadRecommendedConnectors = useCallback(async () => {
    if (!tenantId) return;
    try {
      const data = await connectorsApi.getRecommendedConnectors(tenantId);
      setRecommendedConnectorsData(data || []);
    } catch (error) {
      console.error('Failed to load recommended connectors:', error);
      setRecommendedConnectorsData([]);
    }
  }, [tenantId]);

  const loadData = useCallback(async () => {
    if (!tenantId) {
      setError('Tenant context not found. Please log in again.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [purchasedRows, statsRows, requestRows] = await Promise.all([
        connectorsApi.getPurchasedConnectors(tenantId),
        connectorsApi.getConnectorStats(tenantId),
        connectorsApi.getTenantRequests(tenantId),
      ]);
      setPurchased(purchasedRows || []);
      setStats(statsRows || {});
      setRequests(requestRows || []);
      try {
        const categoriesRows = await connectorsApi.getConnectorCategories();
        const deduped = new Map();
        (categoriesRows || []).forEach((row) => {
          const displayName = (row.name || 'Unknown').trim();
          const key = normalizeCategoryKey(displayName);
          if (!deduped.has(key)) {
            deduped.set(key, {
              type: displayName,
              count: Number(row.count || 0),
            });
          }
        });
        const typeRows = Array.from(deduped.values()).sort((a, b) => a.type.localeCompare(b.type));
        setConnectorTypes(typeRows);
      } catch {
        setConnectorTypes([]);
      }
    } catch (e) {
      setError(e.message || 'Failed to load integration data');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!tenantId) return undefined;

    const refreshOnFocus = () => {
      if (document.visibilityState !== 'visible') return;
      loadData();
      loadMarketplace().catch(() => {});
    };

    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);

    return () => {
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnFocus);
    };
  }, [tenantId, loadData, loadMarketplace]);

  useEffect(() => {
    if (!tenantId) return;
    loadMarketplace().catch(() => {});
  }, [loadMarketplace, tenantId]);

  useEffect(() => {
    if (!tenantId) return;
    loadRecommendedConnectors().catch(() => {});
  }, [loadRecommendedConnectors, tenantId]);

  const requestedConnectorIds = useMemo(
    () =>
      new Set(
        (requests || [])
          .filter((request) => {
            const status = normalizeRequestStatus(request.status);
            return status === 'PENDING' || status === 'CLARIFICATION_REQUIRED';
          })
          .map((request) => normalizeConnectorKey(request.connector_id || request.connector_name)),
      ),
    [requests],
  );

  const latestRequestByConnector = useMemo(() => {
    const sorted = [...(requests || [])].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
    );
    const map = new Map();
    sorted.forEach((request) => {
      const key = normalizeConnectorKey(request.connector_id || request.connector_name);
      if (!map.has(key)) map.set(key, request);
    });
    return map;
  }, [requests]);

  const getConnectorId = useCallback((connector) => connector?.connector_id || connector?.name || '', []);
  const getConnectorType = useCallback((connector) => connector?.type || 'Unknown', []);
  const getConnectorVersion = useCallback((connector) => connector?.version_name || 'v1.0.0', []);
  const getConnectorDisplayName = useCallback((connector) => {
    const preferred = String(connector?.name || connector?.connector_name || '').trim();
    if (preferred) return preferred.replace(/\s+/g, ' ');

    const fallback = String(connector?.connector_id || '').trim();
    if (!fallback) return '';
    return fallback.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  }, []);

  const readyForDeployment = useMemo(
    () => purchased.filter((connector) => normalizeRequestStatus(connector.status) === 'DEPLOYED'),
    [purchased],
  );
  const buildingConnectors = useMemo(
    () => purchased.filter((connector) => normalizeRequestStatus(connector.status) === 'IN_PROGRESS'),
    [purchased],
  );
  const pendingRequests = useMemo(
    () =>
      requests.filter((request) => normalizeRequestStatus(request.status) === 'PENDING'),
    [requests],
  );

  const categoryChips = useMemo(() => {
    const base = connectorTypes || [];
    const total = Number(stats.marketplace_total || 0);
    return [{ type: 'ALL', count: total }, ...base];
  }, [connectorTypes, stats.marketplace_total]);

  /* Show all connectors in marketplace grid */
  const displayedMarketplaceItems = useMemo(
    () => marketplaceItems || [],
    [marketplaceItems],
  );

  /* Get the status of a connector (Active or null if not purchased) */
  const getConnectorStatus = useCallback((connector) => {
    const connectorId = normalizeConnectorKey(getConnectorId(connector));
    const purchasedConnector = purchased.find((p) => normalizeConnectorKey(getConnectorId(p)) === connectorId);
    if (purchasedConnector) {
      const status = normalizeRequestStatus(purchasedConnector.status);
      if (status === 'DEPLOYED' || status === 'IN_PROGRESS') return 'Active';
    }
    const pendingRequest = requests.find((r) => normalizeConnectorKey(r.connector_id || r.connector_name) === connectorId);
    if (pendingRequest) {
      const status = normalizeRequestStatus(pendingRequest.status);
      if (status === 'PENDING') return 'Active';
    }
    return null;
  }, [purchased, requests]);

  const openRequestModal = (connector = null) => {
    const connectorId = getConnectorId(connector);
    setRequestConnectorId(connectorId);
    setRequestConnectorName(connector?.name || '');
    setIsCustomConnectorRequest(!connectorId);
    setConnectorUsecases({ ingestion: [], action: [] });
    setRequestCustomUseCases('');
    setRequestUseCaseFile(null);
    setRequestPriority('Medium');
    setRequestDueDate('');
    setConnectorNameError('');
    setDueDateError('');
    setRequestUseCaseFileError('');
    setShowRequestModal(true);
  };

  const closeRequestModal = () => {
    setShowRequestModal(false);
    // Reset form state when closing
    setRequestConnectorId('');
    setRequestConnectorName('');
    setIsCustomConnectorRequest(false);
    setRequestUseCaseFile(null);
    setRequestCustomUseCases('');
    setRequestDueDate('');
    setConnectorNameError('');
    setDueDateError('');
    setRequestUseCaseFileError('');
  };

  const openConnectorDetailsModal = async (connector) => {
    const connectorId = getConnectorId(connector);
    setSelectedConnectorForDetails(connector);
    setConnectorDetailsLoading(true);
    setShowConnectorDetailsModal(true);

    try {
      // Load available use cases from connector API
      const usecasesResponse = await connectorsApi.getConnectorUsecases(connectorId);
      const rawUsecases =
        usecasesResponse?.usecases ??
        usecasesResponse?.usecase ??
        usecasesResponse?.data?.usecases ??
        usecasesResponse?.data?.usecase ??
        usecasesResponse;

      let parsedUsecases = { ingestion: [], action: [] };

      if (Array.isArray(rawUsecases)) {
        parsedUsecases = parseUsecaseSections(rawUsecases.join('\n'));
      } else if (rawUsecases && typeof rawUsecases === 'object') {
        const ingestion = Array.isArray(rawUsecases.ingestion)
          ? rawUsecases.ingestion.filter(Boolean)
          : [];
        const action = Array.isArray(rawUsecases.action)
          ? rawUsecases.action.filter(Boolean)
          : [];
        const fallbackText = rawUsecases.text || rawUsecases.description || '';
        parsedUsecases =
          ingestion.length || action.length
            ? { ingestion, action }
            : parseUsecaseSections(fallbackText);
      } else {
        parsedUsecases = parseUsecaseSections(rawUsecases);
      }

      // Get additional use cases and document info from connector/request object
      let additionalUseCases = connector.additional_use_cases || connector.custom_ingestion_text || connector.custom_use_cases || '';
      let documentInfo = null;

      // If not found in new columns, check metadata (attachment_url JSON)
      if (!additionalUseCases && connector.attachment_url) {
        try {
          const metadata = JSON.parse(connector.attachment_url);
          additionalUseCases = metadata.custom_use_cases || metadata.use_cases || '';
        } catch (e) {
          console.error('Failed to parse attachment_url:', e);
        }
      }

      if (connector.uploaded_document_name) {
        documentInfo = {
          name: connector.uploaded_document_name,
          type: connector.uploaded_document_type,
          size: connector.uploaded_document_size,
        };
      } else if (connector.attachment_url) {
        try {
          const metadata = JSON.parse(connector.attachment_url);
          if (metadata.uploaded_document_name) {
            documentInfo = {
              name: metadata.uploaded_document_name,
              type: metadata.uploaded_document_type,
              size: metadata.uploaded_document_size,
            };
          }
        } catch (e) {
          console.error('Failed to parse attachment_url for document:', e);
        }
      }

      setConnectorDetails({
        availableUsecases: parsedUsecases,
        additionalUseCases,
        documentInfo,
      });
    } catch (error) {
      console.error('Failed to load connector details:', error);
      setConnectorDetails({
        availableUsecases: { ingestion: [], action: [] },
        additionalUseCases: '',
        documentInfo: null,
      });
    } finally {
      setConnectorDetailsLoading(false);
    }
  };

  const closeConnectorDetailsModal = () => {
    setShowConnectorDetailsModal(false);
    setSelectedConnectorForDetails(null);
    setConnectorDetails(null);
  };

  const openImageModal = (imageUrl, imageName) => {
    setSelectedImage(resolveAssetUrl(imageUrl));
    setSelectedImageName(imageName);
    setShowImageModal(true);
  };

  const closeImageModal = () => {
    setShowImageModal(false);
    setSelectedImage('');
    setSelectedImageName('');
  };

  useEffect(() => {
    if (!showRequestModal || !requestConnectorId) {
      setConnectorUsecases({ ingestion: [], action: [] });
      setConnectorUsecasesLoading(false);
      return;
    }

    let active = true;

    const loadConnectorUsecases = async () => {
      setConnectorUsecasesLoading(true);
      try {
        const response = await connectorsApi.getConnectorUsecases(requestConnectorId);
        const rawUsecases =
          response?.usecases ??
          response?.usecase ??
          response?.data?.usecases ??
          response?.data?.usecase ??
          response;

        if (!active) return;

        if (Array.isArray(rawUsecases)) {
          setConnectorUsecases(parseUsecaseSections(rawUsecases.join('\n')));
          return;
        }

        if (rawUsecases && typeof rawUsecases === 'object') {
          const ingestion = Array.isArray(rawUsecases.ingestion)
            ? rawUsecases.ingestion.filter(Boolean)
            : [];
          const action = Array.isArray(rawUsecases.action)
            ? rawUsecases.action.filter(Boolean)
            : [];
          const fallbackText = rawUsecases.text || rawUsecases.description || '';
          setConnectorUsecases(
            ingestion.length || action.length
              ? { ingestion, action }
              : parseUsecaseSections(fallbackText),
          );
          return;
        }

        setConnectorUsecases(parseUsecaseSections(rawUsecases));
      } catch {
        if (!active) return;
        setConnectorUsecases({ ingestion: [], action: [] });
      } finally {
        if (active) {
          setConnectorUsecasesLoading(false);
        }
      }
    };

    loadConnectorUsecases();

    return () => {
      active = false;
    };
  }, [showRequestModal, requestConnectorId]);

  const downloadSetupGuide = async (connector) => {
    const connectorId = getConnectorId(connector);
    if (!connectorId) return;
    setBusyConnector(connectorId);
    try {
      // Use native fetch to access headers and blob data
      const token = localStorage.getItem('connectx_token');
      const url = `${API_BASE_URL}${connectorsEndpoints.guide(connectorId)}`;
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Authorization': token ? `Bearer ${token}` : '',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to download setup guide');
      }

      const blob = await response.blob();
      const contentType = response.headers.get('content-type') || 'text/markdown';
      const contentDisposition = response.headers.get('content-disposition') || '';
      
      // Try to extract filename from Content-Disposition header
      const filenameMatch = contentDisposition.match(/filename=\"?([^\";]+)\"?/i);
      let filename = filenameMatch?.[1];
      
      // If no filename in header, generate one with appropriate extension based on content type
      if (!filename) {
        let extension = 'md';
        const contentTypeLower = contentType.toLowerCase();
        
        if (contentTypeLower.includes('application/msword') || contentTypeLower.includes('.doc')) {
          extension = 'doc';
        } else if (contentTypeLower.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document') || contentTypeLower.includes('.docx')) {
          extension = 'docx';
        } else if (contentTypeLower.includes('application/pdf') || contentTypeLower.includes('.pdf')) {
          extension = 'pdf';
        } else if (contentTypeLower.includes('text/plain') || contentTypeLower.includes('.txt')) {
          extension = 'txt';
        } else if (contentTypeLower.includes('text/html') || contentTypeLower.includes('.html')) {
          extension = 'html';
        }
        
        filename = `${connectorId}_setup_guide.${extension}`;
      }
      
      downloadBlob(blob, filename);
    } catch (e) {
      setError(e.message || 'Failed to download setup guide');
    } finally {
      setBusyConnector('');
    }
  };

  const downloadConnectorJSON = async (connector) => {
    const connectorId = getConnectorId(connector);
    if (!connectorId) return;
    setBusyConnector(connectorId);
    try {
      // Use native fetch to access headers and blob data
      const token = localStorage.getItem('connectx_token');
      const url = `${API_BASE_URL}${connectorsEndpoints.json(connectorId)}`;
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: {
          'Authorization': token ? `Bearer ${token}` : '',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to download JSON');
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get('content-disposition') || '';
      
      // Try to extract filename from Content-Disposition header
      const filenameMatch = contentDisposition.match(/filename=\"?([^\";]+)\"?/i);
      const filename = filenameMatch?.[1] || `${connectorId}_deployment.json`;
      
      downloadBlob(blob, filename);
    } catch (e) {
      setError(e.message || 'Failed to download JSON');
    } finally {
      setBusyConnector('');
    }
  };

  const downloadConnectorDocument = async (connector) => {
    if (!connector || !connector.id) return;
    setBusyConnector(connector.id);
    try {
      const token = localStorage.getItem('connectx_token');
      const url = `${API_BASE_URL}/integration/tenant/${tenantId}/requests/${connector.id}/document/download`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      if (!response.ok) throw new Error('Failed to download document');
      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = connector.uploaded_document_name || 'document';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);
      notify('Document downloaded successfully');
    } catch (e) {
      setError(e.message || 'Failed to download document');
    } finally {
      setBusyConnector('');
    }
  };

  const refreshConnectorFromMarketplace = async (connector) => {
    const connectorId = getConnectorId(connector);
    if (!connectorId || !tenantId) return;
    setBusyConnector(connectorId);
    setError('');
    try {
      await connectorsApi.refreshConnector(tenantId, connectorId);
      const [purchasedRows, statsRows, requestRows] = await Promise.all([
        connectorsApi.getPurchasedConnectors(tenantId),
        connectorsApi.getConnectorStats(tenantId),
        connectorsApi.getTenantRequests(tenantId),
      ]);
      setPurchased(purchasedRows || []);
      setStats(statsRows || {});
      setRequests(requestRows || []);
      notify(`${connector.name || connectorId} updated successfully.`);
    } catch (e) {
      setError(e.message || 'Failed to refresh connector');
    } finally {
      setBusyConnector('');
    }
  };

  const submitConnectorRequest = async () => {
    const selectedConnector = [...marketplaceItems, ...purchased].find(
      (row) => getConnectorId(row) === requestConnectorId,
    );
    const connectorName = (isCustomConnectorRequest
      ? requestConnectorName
      : selectedConnector?.name || requestConnectorId || requestConnectorName || 'Custom Connector').trim();

    setConnectorNameError('');
    setDueDateError('');
    setRequestUseCaseFileError('');

    if (!connectorName.trim()) {
      setConnectorNameError(
        isCustomConnectorRequest
          ? 'System name is required.'
          : 'Please select a connector.',
      );
      return;
    }

    if (!requestDueDate.trim()) {
      setDueDateError('Due date is required.');
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const selectedDate = new Date(requestDueDate);
    selectedDate.setHours(0, 0, 0, 0);
    if (Number.isNaN(selectedDate.getTime()) || selectedDate < today) {
      setDueDateError('Due date cannot be in the past. Please select today or a future date.');
      return;
    }

    if (requestUseCaseFile) {
      const validation = attachmentService.validateFile(requestUseCaseFile);
      if (!validation.isValid) {
        setRequestUseCaseFileError(validation.error || 'Invalid attachment.');
        return;
      }
    }

    const useCases = requestCustomUseCases.trim();
    const attached = requestUseCaseFile
      ? `File attached separately to ticket: ${requestUseCaseFile.name} (${requestUseCaseFile.type || 'unknown type'}, ${requestUseCaseFile.size} bytes)`
      : '';
    const useCaseText = useCases || attached || 'No additional use cases specified by user.';
    const ticketDescriptionSections = [
      'Connector request submitted from Integration Library.',
      '',
      `Connector: ${connectorName}`,
      `Connector ID: ${isCustomConnectorRequest ? 'custom' : requestConnectorId || 'custom'}`,
      `Priority: ${requestPriority}`,
      'Additional Use Cases:',
      useCases || 'None provided.',
    ];

    if (attached) {
      ticketDescriptionSections.push('', 'Uploaded Use Case Document:', attached);
    }

    setBusyConnector(requestConnectorId || 'custom');
    setError('');

    try {
      const response = await ticketService.createTicketFromModule({
        title: `Connector Request: ${connectorName}`,
        description: ticketDescriptionSections.join('\n'),
        priority: requestPriority,
        due_date: requestDueDate || null,
        module_reference: {
          module: 'Pre-Built Connectors',
          resource_type: 'connector_request',
          resource_id: isCustomConnectorRequest ? `request_${Date.now()}` : requestConnectorId || `request_${Date.now()}`,
          resource_name: connectorName,
        },
        metadata: {
          connector_id: isCustomConnectorRequest ? 'custom' : requestConnectorId || 'custom',
          connector_name: connectorName,
          request_type: isCustomConnectorRequest ? 'new_connector' : 'connector_access',
          use_cases: useCaseText,
          custom_use_cases: useCases || null,
          due_date: requestDueDate || null,
          uploaded_document_name: requestUseCaseFile?.name || null,
          uploaded_document_type: requestUseCaseFile?.type || null,
          uploaded_document_size: requestUseCaseFile?.size || null,
          tenant_id: tenantId,
        },
      });

      const createdTicketId = response?.ticket?.id || response?.ticket_id || response?.id || response?.existing_ticket_id;

      if (requestUseCaseFile && createdTicketId) {
        const validation = attachmentService.validateFile(requestUseCaseFile);
        if (!validation.isValid) {
          throw new Error(validation.error || 'Invalid attachment');
        }
        await attachmentService.uploadAttachment(createdTicketId, requestUseCaseFile);
      }

      if (requestConnectorId) {
        const connectorRequestPayload = {
          connector_id: requestConnectorId,
          selected_ingestion: [],
          selected_action: [],
          custom_ingestion_text: requestCustomUseCases.trim() || null,
          custom_action_text: null,
          needs_guidance: false,
          additional_use_cases: requestCustomUseCases.trim() || null,
          uploaded_document_name: requestUseCaseFile?.name || null,
          uploaded_document_type: requestUseCaseFile?.type || null,
          uploaded_document_size: requestUseCaseFile?.size || null,
        };
        await connectorsApi.requestConnector(tenantId, connectorRequestPayload, requestUseCaseFile || null);
      }

      const requestRows = await connectorsApi.getTenantRequests(tenantId);
      setRequests(requestRows || []);
      await loadMarketplace();

      if (response.is_duplicate && response.existing_ticket_id) {
        notify(`Existing ticket reused (Ticket ID: ${response.existing_ticket_id}).`);
      } else {
        notify('Connector request submitted successfully.');
      }

      // Close the modal immediately after successful submission
      closeRequestModal();
    } catch (e) {
      setError(e.message || 'Failed to submit connector request');
      // Don't close modal on error to allow user to retry
    } finally {
      setBusyConnector('');
    }
  };

  const deleteConnectorRequest = async (requestId, connectorName) => {
    if (!tenantId) return;

    try {
      await apiClient.delete(`/integration/tenant/${tenantId}/requests/${requestId}`);
      const requestRows = await connectorsApi.getTenantRequests(tenantId);
      setRequests(requestRows || []);
      await loadMarketplace();
      notify(`${connectorName} request removed successfully.`);
    } catch (e) {
      setError(e.message || 'Failed to remove connector request');
    }
  };

  const pageItems = useMemo(() => {
    if (pages <= 1) return [1];
    const items = [1];
    let start = Math.max(2, page - 2);
    let end = Math.min(pages - 1, page + 4);

    // Keep first page window wide enough: 1,2,3,4,5,6,7...
    if (page <= 4) {
      start = 2;
      end = Math.min(pages - 1, 7);
    }
    // Keep last page window wide enough: ...,N-6,N-5,...,N
    if (page >= pages - 3) {
      start = Math.max(2, pages - 6);
      end = pages - 1;
    }

    if (start > 2) items.push('left-ellipsis');
    for (let p = start; p <= end; p += 1) items.push(p);
    if (end < pages - 1) items.push('right-ellipsis');
    if (pages > 1) items.push(pages);
    return items;
  }, [page, pages]);

  if (loading) {
    return <div className="integration-page px-8">Loading Integration Library...</div>;
  }

  // Use the recommended connectors from the API (Okta, Jira, Crowdstrike)
  const recommendedConnectors = recommendedConnectorsData.map((connector, index) => ({
      connector,
      reason: RECOMMENDED_REASONS[index % RECOMMENDED_REASONS.length],
    }));

  const showingStart = displayedMarketplaceItems.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const showingEnd = Math.min(page * PAGE_SIZE, Number(stats.marketplace_total || 0));

  return (
    <div className={`integration-page px-8 ${isDark ? 'theme-dark' : 'theme-light'} p-4 lg:p-6 space-y-6`}>
      <div className="flex items-center justify-between gap-3 ib-page-header">
        <div>
          <h1 className="font-display text-2xl font-bold mb-1">Pre-Built Connectors</h1>
          <p className="text-muted-foreground text-sm">
            {stats.marketplace_total || 0}+ connectors across {(connectorTypes || []).length} categories. Full source code ownership.
          </p>
        </div>
        <button
          onClick={() => openRequestModal()}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:brightness-110 transition-all ib-primary-btn"
        >
          <Plus className="w-3.5 h-3.5" /> Request Connector
        </button>
      </div>

      {error ? <div className="integration-error">{error}</div> : null}

      <AnimatePresence>
        {showRequestModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[200] flex items-center justify-center p-4 overflow-y-auto"
            onClick={closeRequestModal}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="bg-card border border-border rounded-xl p-6 w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <>
                <div className="flex items-center justify-between mb-5">
                    <h3 className="font-display font-semibold text-lg">Request a Connector</h3>
                    <button onClick={() => setShowRequestModal(false)} className="p-1 rounded hover:bg-muted">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {isCustomConnectorRequest ? (
                    <div className="mb-4">
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">
                        Connector Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        value={requestConnectorName}
                        onChange={(e) => {
                          setRequestConnectorName(e.target.value);
                          if (connectorNameError) setConnectorNameError('');
                        }}
                        placeholder="Enter the connector you want to request"
                        className="w-full px-3 py-2 rounded-lg bg-muted border border-border focus:border-primary outline-none text-sm"
                      />
                      {connectorNameError ? (
                        <p className="text-xs text-danger mt-1">{connectorNameError}</p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="mb-4">
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">
                        Select a Connector <span className="text-danger">*</span>
                      </label>
                      <select
                        value={requestConnectorId}
                        onChange={(e) => {
                          setRequestConnectorId(e.target.value);
                          if (connectorNameError) setConnectorNameError('');
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-muted border border-border focus:border-primary outline-none text-sm"
                      >
                        {displayedMarketplaceItems.map((connector) => (
                          <option key={getConnectorId(connector)} value={getConnectorId(connector)}>
                            {connector.name} ({getConnectorType(connector)})
                          </option>
                        ))}
                      </select>
                      {connectorNameError ? (
                        <p className="text-xs text-danger mt-1">{connectorNameError}</p>
                      ) : null}
                    </div>
                  )}

                  {!isCustomConnectorRequest && requestConnectorId ? (
                    <div className="mb-4">
                      <p className="text-sm font-medium text-foreground mb-2">Available Use Cases</p>
                      <div className="rounded-lg border border-border bg-muted/30 px-3 py-3 max-h-56 overflow-y-auto">
                        {connectorUsecasesLoading ? (
                          <p className="text-xs text-muted-foreground">Loading use cases...</p>
                        ) : connectorUsecases.ingestion.length || connectorUsecases.action.length ? (
                          <div className="space-y-2 text-xs text-foreground">
                            {connectorUsecases.ingestion.length ? (
                              <div>
                                <p className="font-semibold uppercase tracking-wide text-muted-foreground mb-1">Ingestion</p>
                                <div className="space-y-1">
                                  {connectorUsecases.ingestion.map((item) => (
                                    <p key={`ingestion-${item}`} className="text-xs text-foreground">
                                      - {item}
                                    </p>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                            {connectorUsecases.action.length ? (
                              <div>
                                <p className="font-semibold uppercase tracking-wide text-muted-foreground mb-1">Actions</p>
                                <div className="space-y-1">
                                  {connectorUsecases.action.map((item) => (
                                    <p key={`action-${item}`} className="text-xs text-foreground">
                                      - {item}
                                    </p>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">No use cases available for this connector.</p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div className="mb-4">
                    <label className="text-sm font-medium text-muted-foreground mb-2 block">Additional Use Cases</label>
                    <textarea
                      value={requestCustomUseCases}
                      onChange={(e) => setRequestCustomUseCases(e.target.value)}
                      rows={3}
                      placeholder="Describe the use cases you need..."
                      className="w-full px-3 py-2 rounded-lg bg-muted border border-border focus:border-primary outline-none text-sm resize-none"
                    />
                  </div>

                  <div className="mb-4">
                    <label className="text-sm font-medium text-muted-foreground mb-2 block">Priority</label>
                    <select
                      value={requestPriority}
                      onChange={(e) => setRequestPriority(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-muted border border-border focus:border-primary outline-none text-sm"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Critical">Critical</option>
                    </select>
                  </div>

                  <div className="mb-4">
                    <label className="text-sm font-medium text-muted-foreground mb-2 block">Due Date <span className="text-danger">*</span></label>
                    <input
                      type="date"
                      value={requestDueDate}
                      onChange={(e) => {
                        setRequestDueDate(e.target.value);
                        if (dueDateError) setDueDateError('');
                      }}
                      min={new Date().toISOString().slice(0, 10)}
                      className="w-full px-3 py-2 rounded-lg bg-muted border border-border focus:border-primary outline-none text-sm"
                    />
                    {dueDateError ? (
                      <p className="text-xs text-danger mt-1">{dueDateError}</p>
                    ) : null}
                  </div>

                  <div className="mb-5">
                    <label className="text-sm font-medium text-muted-foreground mb-2 block">
                      Upload Use Case Document (PDF, DOCX, TXT)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const fileExtension = file.name.toLowerCase().split('.').pop();
                          const allowedExtensions = ['pdf', 'docx', 'txt'];
                          
                          if (!allowedExtensions.includes(fileExtension)) {
                            setRequestUseCaseFileError('Only PDF, DOCX, and TXT files are allowed.');
                            setRequestUseCaseFile(null);
                            e.target.value = '';
                            return;
                          }
                          
                          setRequestUseCaseFile(file);
                          setRequestUseCaseFileError('');
                        } else {
                          setRequestUseCaseFile(null);
                          setRequestUseCaseFileError('');
                        }
                      }}
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full px-3 py-3 rounded-lg border-2 border-dashed border-border hover:border-primary/40 text-sm text-muted-foreground flex items-center justify-center gap-2 transition-colors"
                    >
                      {requestUseCaseFile ? (
                        <>
                          <FileText className="w-4 h-4 text-primary" /> {requestUseCaseFile.name}
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" /> Click to upload a file
                        </>
                      )}
                    </button>
                    {requestUseCaseFileError ? (
                      <p className="text-xs text-danger mt-1">{requestUseCaseFileError}</p>
                    ) : null}
                  </div>

                  <button
                    onClick={submitConnectorRequest}
                    disabled={!!busyConnector}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:brightness-110 transition-all disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" /> Submit Request
                  </button>
                </>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showConnectorDetailsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[200] flex items-center justify-center p-4 overflow-y-auto"
            onClick={closeConnectorDetailsModal}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="bg-card border border-border rounded-xl p-6 w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-display font-semibold text-lg">{getConnectorDisplayName(selectedConnectorForDetails)}</h3>
                <button onClick={closeConnectorDetailsModal} className="p-1 rounded hover:bg-muted">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {connectorDetailsLoading ? (
                <div className="text-center py-8">
                  <p className="text-sm text-muted-foreground">Loading connector details...</p>
                </div>
              ) : selectedConnectorForDetails && connectorDetails ? (
                <div className="space-y-5">
                  {/* Available Use Cases */}
                  <div>
                    <p className="text-sm font-medium text-foreground mb-2">Available Use Cases</p>
                    <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 max-h-56 overflow-y-auto">
                      {connectorDetails.availableUsecases.ingestion.length || connectorDetails.availableUsecases.action.length ? (
                        <div className="space-y-3 text-xs text-foreground">
                          {connectorDetails.availableUsecases.ingestion.length ? (
                            <div>
                              <p className="font-semibold uppercase tracking-wide text-muted-foreground mb-1">Ingestion</p>
                              <div className="space-y-1">
                                {connectorDetails.availableUsecases.ingestion.map((item) => (
                                  <p key={`ingestion-${item}`} className="text-xs text-foreground">
                                    - {item}
                                  </p>
                                ))}
                              </div>
                            </div>
                          ) : null}
                          {connectorDetails.availableUsecases.action.length ? (
                            <div>
                              <p className="font-semibold uppercase tracking-wide text-muted-foreground mb-1">Actions</p>
                              <div className="space-y-1">
                                {connectorDetails.availableUsecases.action.map((item) => (
                                  <p key={`action-${item}`} className="text-xs text-foreground">
                                    - {item}
                                  </p>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">No use cases available for this connector.</p>
                      )}
                    </div>
                  </div>

                  {/* Additional Use Cases */}
                  <div>
                    <p className="text-sm font-medium text-foreground mb-2">Additional Use Cases</p>
                    <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 max-h-40 overflow-y-auto">
                      <p className="text-xs text-foreground whitespace-pre-wrap break-words">{connectorDetails.additionalUseCases || 'No additional use cases provided.'}</p>
                    </div>
                  </div>

                  {/* Uploaded Document */}
                  <div>
                    <p className="text-sm font-medium text-foreground mb-2">Uploaded Use Case Document</p>
                    {connectorDetails.documentInfo ? (
                      <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex items-center gap-3">
                        <FileText className="w-5 h-5 text-primary" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">{connectorDetails.documentInfo.name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {connectorDetails.documentInfo.type || 'Unknown type'} · {connectorDetails.documentInfo.size ? `${(connectorDetails.documentInfo.size / 1024).toFixed(1)} KB` : 'Unknown size'}
                          </p>
                        </div>
                        <button
                          onClick={() => downloadConnectorDocument(selectedConnectorForDetails)}
                          className="px-3 py-1.5 text-xs bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border bg-muted/30 px-4 py-3">
                        <p className="text-xs text-muted-foreground">No document uploaded.</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showImageModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="ib-image-modal-overlay"
            onClick={closeImageModal}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="ib-image-modal-content"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="ib-image-modal-close"
                onClick={closeImageModal}
              >
                ×
              </button>
              <h3 className="ib-image-modal-title">{selectedImageName}</h3>
              <img
                src={selectedImage}
                alt={selectedImageName}
                className="ib-image-modal-image"
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="glass-card p-1 ib-my-connectors-shell">
        <h2 className="font-display text-base font-semibold mb-4 flex items-center gap-2 ib-my-connectors-title">
          <Rocket className="w-4 h-4 text-primary" /> My Connectors ({purchased.length})
        </h2>

        <div className="mb-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider mb-2 flex items-center gap-2 text-primary ib-ready-title ib-section-title">
            <ArrowRight className="w-3.5 h-3.5" /> Ready for Deployment ({readyForDeployment.length})
          </h3>
          {readyForDeployment.length > 0 ? (
            <div className="grid grid-cols-4 gap-[6px]">
              {readyForDeployment.map((connector) => (
                <div
                  key={`ready-${getConnectorId(connector)}`}
                  className="flex flex-col items-center gap-1 px-2 py-2 rounded-lg bg-card border border-primary/30 bg-primary/5 text-sm ib-ready-connector-card cursor-pointer hover:bg-primary/10 transition-colors"
                  onClick={() => openConnectorDetailsModal(connector)}
                >
                  <ConnectorLogo
                    logoUrl={connector.logo_url}
                    name={getConnectorDisplayName(connector)}
                    alt={connector.name}
                    onImageClick={openImageModal}
                  />
                  <div className="flex-1 min-w-0 ib-ready-connector-copy">
                    <span className="font-medium text-xs block ib-ready-connector-name">{getConnectorDisplayName(connector)}</span>
                    <span className="text-[10px] text-muted-foreground ib-ready-connector-meta">
                      {getConnectorType(connector)} · {getConnectorVersion(connector)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0 ib-ready-connector-actions">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        downloadSetupGuide(connector);
                      }}
                      disabled={busyConnector === getConnectorId(connector)}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 font-medium ib-ready-action-btn disabled:opacity-60"
                    >
                      Guide
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        downloadConnectorJSON(connector);
                      }}
                      disabled={busyConnector === getConnectorId(connector)}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 font-medium ib-ready-action-btn disabled:opacity-60"
                    >
                      Connector
                    </button>
                    {connector.update_available ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          refreshConnectorFromMarketplace(connector);
                        }}
                        disabled={busyConnector === getConnectorId(connector)}
                        className="text-[9px] px-1.5 py-0.5 rounded font-medium disabled:opacity-60 ib-ready-action-btn ib-update-action-btn"
                      >
                        {busyConnector === getConnectorId(connector) ? 'Updating...' : 'Update'}
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground bg-card/40">
              No connectors are ready for deployment yet.
            </div>
          )}
        </div>

        <div className="mb-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider mb-2 flex items-center gap-2 text-warning ib-section-title ib-section-title-warning">
            <span>🔄</span> Building ({buildingConnectors.length})
          </h3>
          {buildingConnectors.length > 0 ? (
            <div className="grid grid-cols-4 gap-[6px] ib-building-grid">
              {buildingConnectors.map((connector) => (
                <div
                  key={`building-${getConnectorId(connector)}`}
                  className="flex flex-col items-center gap-1 px-2 py-2 rounded-lg bg-card border border-border text-sm ib-status-card cursor-pointer hover:bg-muted/50 transition-colors"
                  onClick={() => openConnectorDetailsModal(connector)}
                >
                  <ConnectorLogo
                    logoUrl={connector.logo_url}
                    name={getConnectorDisplayName(connector)}
                    alt={connector.name}
                    onImageClick={openImageModal}
                  />
                  <div className="flex-1 min-w-0 ib-status-copy">
                    <span className="font-medium text-xs block ib-status-card-name">{getConnectorDisplayName(connector)}</span>
                    <span className="text-[10px] text-muted-foreground ib-section-card-meta">
                      {getConnectorType(connector)} · {getConnectorVersion(connector)}
                    </span>
                  </div>
                  {connector.update_available ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        refreshConnectorFromMarketplace(connector);
                      }}
                      disabled={busyConnector === getConnectorId(connector)}
                      className="text-[9px] px-1.5 py-0.5 rounded font-medium disabled:opacity-60 ib-ready-action-btn ib-update-action-btn"
                    >
                      {busyConnector === getConnectorId(connector) ? 'Updating...' : 'Update'}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground bg-card/40">
              No connectors are currently being built.
            </div>
          )}
        </div>

        <div className="mb-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider mb-2 flex items-center gap-2 text-muted-foreground ib-section-title ib-section-title-pending">
            <span>⏳</span> Pending ({pendingRequests.length})
          </h3>
          {pendingRequests.length > 0 ? (
            <div className="grid grid-cols-4 gap-[6px] ib-pending-grid">
              {pendingRequests.map((request) => {
                const isRequester = request.requested_by_user_id === user?.id;
                return (
                  <div
                    key={`pending-${request.id}`}
                    className="flex flex-col items-center gap-1 px-2 py-2 rounded-lg bg-card border border-border text-sm ib-status-card relative group cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => openConnectorDetailsModal(request)}
                  >
                    {isRequester && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConnectorRequest(request.id, getConnectorDisplayName(request));
                        }}
                        className="absolute top-1 right-1 p-1 rounded-md bg-destructive/10 text-destructive hover:bg-destructive/20 transition-opacity"
                        title="Remove request"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                    <ConnectorLogo
                      logoUrl={request.logo_url}
                      name={getConnectorDisplayName(request)}
                      alt={request.connector_name || request.connector_id}
                      onImageClick={openImageModal}
                    />
                    <div className="flex-1 min-w-0 ib-status-copy">
                      <span className="font-medium text-xs block ib-status-card-name">
                        {getConnectorDisplayName(request)}
                      </span>
                      <span className="text-[10px] text-muted-foreground ib-section-card-meta">
                        {request.connector_type || 'Unknown'} · {request.version_name || 'v1.0.0'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground bg-card/40">
              No pending connector requests.
            </div>
          )}
        </div>
      </div>

       {recommendedConnectors.length > 0 && (
        <div>
          <h2 className="font-display text-base font-semibold mb-3 flex items-center gap-2 ib-section-title">
            <Star className="w-4 h-4 text-warning" /> Recommended for {user?.company || 'your team'} 
          </h2>
          <div className="flex flex-wrap  gap-3 flex-wrap">
            {recommendedConnectors
              .filter(({ connector }) => getConnectorStatus(connector) === null)
              .slice(0, 3)
              .map(({ connector, reason }) => (
              <motion.div
                key={getConnectorId(connector)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-card card-hover-lift p-4 border-l-4 border-l-warning ib-recommended-card"
              >
                <div className="flex items-center gap-3 mb-2">
                  <ConnectorLogo
                    logoUrl={connector.logo_url}
                    name={connector.name}
                    alt={connector.name}
                    onImageClick={openImageModal}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{connector.name}</p>
                    <p className="text-xs text-muted-foreground">{getConnectorType(connector)}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mb-3">{reason}</p>
                <button
                  onClick={() => openRequestModal(connector)}
                  className="flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:brightness-110 transition-all w-full"
                >
                  <Plus className="w-3 h-3" /> Request Connector
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder={`Search ${stats.marketplace_total || 0}+ connectors...`}
            className="w-full pl-16 pr-4 py-2.5 rounded-lg bg-card border border-border focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-sm ib-search-input"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {categoryChips.map((chip) => (
            <button
              type="button"
              key={chip.type}
              onClick={() => {
                setPage(1);
                setCategory(chip.type);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ib-category-chip ${
                category === chip.type
                  ? 'bg-primary text-primary-foreground shadow-sm ib-category-chip-active'
                  : 'bg-card border border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {chip.type} ({chip.count || 0})
            </button>
          ))}
          {category !== 'ALL' && (
            <button
              onClick={() => {
                setPage(1);
                setCategory('ALL');
              }}
              className="text-[10px] text-primary hover:underline font-medium ml-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="glass-card p-4 ib-marketplace-shell">
        <div className="flex items-center justify-between mb-4 ib-marketplace-header">
          <p className="text-sm text-muted-foreground font-medium">
            Showing {showingStart}-{showingEnd} of{' '}
            <span className="font-bold text-foreground">{stats.marketplace_total || 0}</span> connectors
          </p>
        </div>

        <div className="grid grid-cols-4 gap-2 ib-marketplace-grid">
          {displayedMarketplaceItems.map((connector) => {
            const normalizedKey = normalizeConnectorKey(getConnectorId(connector));
            const latest = latestRequestByConnector.get(normalizedKey);
            const isDeclined = normalizeRequestStatus(latest?.status) === 'DECLINED';
            const isRequested = requestedConnectorIds.has(normalizedKey);
            const connectorStatus = getConnectorStatus(connector);
            const hasStatus = connectorStatus !== null;
            return (
              <div
                key={getConnectorId(connector)}
                className={`relative p-3 rounded-lg bg-muted/30 border transition-all hover:border-muted-foreground/30 ib-marketplace-card ${
                  hasStatus ? 'border-l-4 border-l-primary border-border/50' : 'border-border/50'
                }`}
                style={{borderRadius:"1.25rem"}}
              >
                
                <div className="flex items-center justify-between mb-1">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col items-center gap-2">
                      <ConnectorLogo
                        logoUrl={connector.logo_url}
                        name={connector.name}
                        alt={connector.name}
                        onImageClick={openImageModal}
                      />
                      <p className="font-medium text-xs truncate text-center">{connector.name}</p>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5 ib-marketplace-meta text-center">
                      {getConnectorType(connector)} · {getConnectorVersion(connector)}
                    </p>
                    {isDeclined ? (
                      <p className="text-[10px] text-danger mt-1 ib-marketplace-meta text-center">
                        Rejected: {latest?.decision_note || 'No reason provided'}
                      </p>
                    ) : null}
                    {hasStatus && (
                      <p className="ib-request-soft-btn mt-1.5 w-full px-2 py-1 rounded-md text-[10px] font-medium transition-all text-center">
                        {connectorStatus}
                      </p>
                    )}
                  </div>
                </div>
                {!hasStatus && (
                  <button
                    onClick={() => openRequestModal(connector)}
                    disabled={busyConnector === getConnectorId(connector) || isRequested}
                    className="ib-request-soft-btn mt-1.5 w-full px-2 py-1 rounded-md text-[10px] font-medium transition-all bg-primary/10 text-primary hover:bg-primary/20 disabled:opacity-60"
                  >
                    {isRequested ? 'Requested' : 'Request Connector'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-center gap-1 mt-5 pt-4 border-t border-border">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
            >
              Previous
            </button>
            {pageItems.map((item) =>
              typeof item === 'number' ? (
                <button
                  key={`bottom-page-${item}`}
                  onClick={() => setPage(item)}
                  className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors ib-pagination-btn ${
                    page === item
                      ? 'bg-primary text-primary-foreground shadow-sm ib-pagination-btn-active'
                      : 'bg-muted/50 border border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {item}
                </button>
              ) : (
                <span key={`bottom-${item}`} className="px-1 text-muted-foreground">
                  ...
                </span>
              ),
            )}
            <button
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page === pages}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-muted/50 border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors ib-pagination-btn"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {displayedMarketplaceItems.length === 0 && (
        <div className="text-center py-12 text-muted-foreground ib-empty-state">
          <p className="text-lg mb-2">No connectors found</p>
          <p className="text-sm">Try adjusting your search or filters</p>
        </div>
      )}

      {toast ? <div className="integration-toast">{toast}</div> : null}
    </div>
  );
};

export default IntegrationLibrary;