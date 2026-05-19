/**
 * API utility functions for consistent hostname handling across the application
 */

/**
 * Normalize API origin to match current hostname for cookie compatibility
 * This function prioritizes environment variables over auto-detection
 * 
 * @param {string} rawOrigin - The raw API origin from environment variables
 * @returns {string} - Normalized API origin URL
 */
export function normalizeApiOrigin(rawOrigin = null) {
  const baseUrl = rawOrigin || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
  // If baseUrl already ends with /api, just append /v1
  if (baseUrl.endsWith('/api')) {
    return `${baseUrl}/v1`;
  }
  return `${baseUrl}/api/v1`;
}

/**
 * Get API base URL with normalized origin
 * 
 * @param {string} pathPrefix - Optional path prefix (e.g., '/api/v1')
 * @returns {string} - Complete API base URL
 */
export function getApiBaseUrl(pathPrefix = '') {
  const normalizedOrigin = normalizeApiOrigin();
  return normalizedOrigin; // Already includes /api/v1
}

/**
 * Create fetch options with authentication headers
 * 
* @param {string} token - JWT token for authorization
 * @param {Object} options - Additional fetch options
 * @returns {Object} - Fetch options with auth headers
 */
export function withAuth(token, options = {}) {
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  return {
    ...options,
    credentials: 'include',
    headers: {
      ...authHeaders,
      ...(options.headers || {}),
    },
  };
}

/**
 * Handle 401 Unauthorized responses by clearing auth and redirecting to login
 */
export function handle401Error() {
  localStorage.removeItem('connectx_user');
  localStorage.removeItem('connectx_tenant_id');
  localStorage.removeItem('connectx_token');
  localStorage.removeItem('authToken');
  localStorage.removeItem('userData'); // Clear impersonation state
  localStorage.removeItem('aitesting_cache_v1');
  localStorage.removeItem('aimonitoring_cache_v1');
  window.location.href = '/login';
}

/**
 * Get frontend base URL with normalized origin
 * This ensures frontend URLs work correctly across localhost, 127.0.0.1, and production environments
 * 
 * @param {string} path - Optional path to append
 * @returns {string} - Complete frontend URL
 */
export function getFrontendUrl(path = '') {
  return getDynamicBaseUrl({ type: 'frontend', path });
}

/**
 * Get dynamic base URL based on current environment
 * This function prioritizes environment variables over auto-detection
 * 
 * @param {Object} options - Configuration options
 * @param {string} options.type - 'frontend' or 'backend'
 * @param {string} options.path - Optional path to append
 * @param {string} options.envVar - Environment variable to check (e.g., 'VITE_API_BASE_URL')
 * @returns {string} - Complete URL
 */
export function getDynamicBaseUrl({ type = 'frontend', path = '', envVar } = {}) {
  // Set defaults based on type
  const defaults = {
    frontend: {
      envVar: 'VITE_FRONTEND_BASE_URL',
    },
    backend: {
      envVar: 'VITE_API_BASE_URL',
    },
  };
  
  const config = defaults[type];
  const finalEnvVar = envVar || config.envVar;
  
  // Priority 1: Check environment variable first
  const envValue = import.meta.env[finalEnvVar];
  if (envValue && envValue.trim()) {
    try {
      const parsed = new URL(envValue.trim());
      
      // In browser environment, handle local dev alignment
      if (typeof window !== 'undefined') {
        const appHost = window.location.hostname;
        const appProtocol = window.location.protocol;
        
        const localHosts = new Set(['localhost', '127.0.0.1']);
        
        // For local development, align host with current host for SameSite cookies
        if (localHosts.has(appHost) && localHosts.has(parsed.hostname)) {
          if (appHost !== parsed.hostname) {
            parsed.hostname = appHost;
          }
          parsed.protocol = appProtocol;
        }
      }
      
      const result = parsed.toString().replace(/\/$/, '') + (path || '');
      return result;
    } catch (error) {
      throw new Error(`Invalid ${finalEnvVar} environment variable: ${envValue}`);
    }
  }
  
  // Priority 2: Auto-detection in browser environment
  if (typeof window !== 'undefined') {
    const currentOrigin = window.location.origin;
    const currentHost = window.location.hostname;
    const currentProtocol = window.location.protocol;
    const currentPort = window.location.port;
    
    const localHosts = new Set(['localhost', '127.0.0.1']);
    
    // For frontend, always use current origin in browser
    if (type === 'frontend') {
      const normalizedPath = path.startsWith('/') ? path : `/${path}`;
      return currentOrigin + normalizedPath;
    }
    
    // For backend, detect based on environment
    if (localHosts.has(currentHost)) {
      // Local development - detect common backend port or use current port
      const commonBackendPorts = ['8000', '8080', '5000', '3001'];
      const detectedPort = currentPort && commonBackendPorts.includes(currentPort) ? currentPort : '8000';
      return `${currentProtocol}//${currentHost}:${detectedPort}${path || ''}`;
    } else {
      // Production - try same origin first, then common patterns
      const possibleUrls = [
        `${currentOrigin}${path || ''}`, // Same origin
        `${currentProtocol}//api.${currentHost}${path || ''}`, // api subdomain
        `${currentProtocol}//${currentHost}/api${path || ''}`, // /api path
        `${currentProtocol}//${currentHost}:8000${path || ''}`, // port 8000
      ];
      
      // Return the first valid URL pattern
      return possibleUrls[0];
    }
  }
  
  // Priority 3: No environment variable and not in browser - throw error
  throw new Error(
    `Unable to determine ${type} URL. Please set ${finalEnvVar} environment variable or ensure running in browser context.`
  );
}

/**
 * Enhanced fetch with 401 error handling
 * 
 * @param {string} url - The URL to fetch
 * @param {Object} options - Fetch options
 * @returns {Promise<Response>} - Fetch response
 */
export async function authenticatedFetch(url, options = {}) {
  const response = await fetch(url, options);
  
  if (response.status === 401) {
    handle401Error();
    return;
  }
  
  return response;
}
