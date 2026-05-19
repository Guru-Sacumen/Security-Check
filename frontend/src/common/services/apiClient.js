import { normalizeApiOrigin } from '../utils/apiUtils.js';
import { clearAllAuthData } from '../utils/authUtils.js';

const API_BASE_URL = normalizeApiOrigin();

const stringifyErrorDetail = (detail) => {
  if (detail === undefined || detail === null) return '';
  if (typeof detail === 'string') return detail;
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
};

class ApiClient {
  buildUrl(path, params = {}) {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const fullUrl = `${API_BASE_URL}${normalizedPath}`;
    
    const searchParams = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '') return;
        searchParams.append(key, String(value));
    });
    
    const queryString = searchParams.toString();
    return queryString ? `${fullUrl}?${queryString}` : fullUrl;
  }

  normalizeGetParams(paramsOrOptions = {}) {
    if (!paramsOrOptions || typeof paramsOrOptions !== 'object') return {};
    if (Object.prototype.hasOwnProperty.call(paramsOrOptions, 'params')) {
      return paramsOrOptions.params || {};
    }
    return paramsOrOptions;
  }

  async request(method, path, { params = {}, data = undefined } = {}) {
    const isFormData = data instanceof FormData;
    const response = await fetch(this.buildUrl(path, params), {
      method,
      credentials: 'include',
      headers: isFormData
        ? {}
        : { 'Content-Type': 'application/json' },
      body: data === undefined ? undefined : isFormData ? data : JSON.stringify(data),
    });

    const raw = await response.text();
    let parsed = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
    }

    if (!response.ok) {
      let errorMessage = 'Request failed';
      
      // Handle 401 Unauthorized - redirect to login (but not if already on login page)
      if (response.status === 401) {
        // Check if we're not already on the login page to prevent redirect loops
        if (!window.location.pathname.includes('/login')) {
          // Use comprehensive utility function for clearing all auth data
          clearAllAuthData();
          
          localStorage.removeItem('userData'); // Clear impersonation state
          window.location.href = '/login';
          return;
        }
        // If we're on login page, just continue to error handling
        errorMessage = 'Invalid email or password. Please check your credentials.';
      }
      
      // Handle 404 with company_not_found error - don't logout, just return error
      if (response.status === 404 && parsed && parsed.detail && parsed.detail.error === 'company_not_found') {
        // Create a specific error for company not found that frontend can handle
        const error = new Error(parsed.detail.message || 'Company not found');
        error.response = {
          status: response.status,
          statusText: response.statusText,
          data: parsed
        };
        error.isCompanyNotFound = true; // Flag for frontend to handle gracefully
        throw error;
      }
      
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.detail)) {
          // Handle Pydantic validation errors
          const error = parsed.detail[0];
          errorMessage = error?.msg || response.statusText || 'Validation error';
        } else if (parsed.detail) {
          // Handle single error detail
          errorMessage = typeof parsed.detail === 'string' ? parsed.detail : response.statusText;
        } else if (parsed.message) {
          errorMessage = parsed.message;
        } else {
          errorMessage = response.statusText || 'Request failed';
        }
      } else if (parsed) {
        errorMessage = parsed;
      } else {
        errorMessage = response.statusText || 'Request failed';
      }
      
      // Create a proper error object with response data
      const error = new Error(errorMessage);
      error.response = {
        status: response.status,
        statusText: response.statusText,
        data: parsed
      };
      throw error;
    }

    return { data: parsed ?? {} };
  }

  async get(path, paramsOrOptions = {}) {
    return this.request('GET', path, { params: this.normalizeGetParams(paramsOrOptions) });
  }

  async post(path, data = {}, options = {}) {
    return this.request('POST', path, { params: options.params || {}, data });
  }

  async put(path, data = {}, options = {}) {
    return this.request('PUT', path, { params: options.params || {}, data });
  }

  async patch(path, data = {}, options = {}) {
    return this.request('PATCH', path, { params: options.params || {}, data });
  }

  async delete(path, options = {}) {
    return this.request('DELETE', path, { params: options.params || {}, data: options.data });
  }
}

export default new ApiClient();
