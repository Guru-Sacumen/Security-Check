/**
 * Centralized error handling utility for ConnectX frontend.
 * 
 * Provides standardized error handling, logging, and user feedback
 * following production-level standards.
 */

/**
 * Log levels for error handling
 */
const LOG_LEVELS = {
  ERROR: 'error',
  WARN: 'warn',
  INFO: 'info',
};

/**
 * Environment check for production mode
 */
const isProduction = import.meta.env.PROD || import.meta.env.NODE_ENV === 'production';

/**
 * Log an error with context information.
 * In production, errors are logged without sensitive details.
 * 
 * @param {string} context - Context where the error occurred
 * @param {Error|string} error - The error object or message
 * @param {Object} additionalInfo - Additional context information
 */
export const logError = (context, error, additionalInfo = {}) => {
  const timestamp = new Date().toISOString();
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  const logData = {
    timestamp,
    context,
    message: errorMessage,
    ...additionalInfo,
  };

  if (!isProduction) {
    console.error(`[${timestamp}] [ERROR] [${context}]`, errorMessage, additionalInfo);
    if (error instanceof Error && error.stack) {
      console.error('Stack trace:', error.stack);
    }
  } else {
    // In production, log minimal info without stack traces
    console.error(`[ERROR] [${context}] ${errorMessage}`);
  }

  return logData;
};

/**
 * Log a warning with context information.
 * 
 * @param {string} context - Context where the warning occurred
 * @param {string} message - The warning message
 * @param {Object} additionalInfo - Additional context information
 */
export const logWarning = (context, message, additionalInfo = {}) => {
  const timestamp = new Date().toISOString();
  
  if (!isProduction) {
    console.warn(`[${timestamp}] [WARN] [${context}]`, message, additionalInfo);
  }
};

/**
 * Extract a user-friendly error message from various error types.
 * 
 * @param {Error|Object|string} error - The error to extract message from
 * @param {string} fallbackMessage - Fallback message if extraction fails
 * @returns {string} User-friendly error message
 */
export const getErrorMessage = (error, fallbackMessage = 'An unexpected error occurred') => {
  if (!error) {
    return fallbackMessage;
  }

  // Handle Axios/API errors
  if (error.response) {
    const { data, status } = error.response;
    
    // Handle specific status codes
    if (status === 401) {
      return 'Your session has expired. Please log in again.';
    }
    if (status === 403) {
      return 'You do not have permission to perform this action.';
    }
    if (status === 404) {
      return 'The requested resource was not found.';
    }
    if (status === 422) {
      // Validation error
      if (data?.detail) {
        if (Array.isArray(data.detail)) {
          return data.detail.map(d => d.msg || d.message).join(', ');
        }
        return String(data.detail);
      }
    }
    if (status >= 500) {
      return 'A server error occurred. Please try again later.';
    }

    // Extract message from response data
    if (data?.detail) {
      return typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    }
    if (data?.message) {
      return data.message;
    }
    if (data?.error) {
      return data.error;
    }
  }

  // Handle network errors
  if (error.code === 'NETWORK_ERROR' || error.code === 'ECONNREFUSED') {
    return 'Network error. Please check your internet connection.';
  }
  if (error.request && !error.response) {
    return 'Unable to connect to the server. Please try again later.';
  }

  // Handle standard Error objects
  if (error instanceof Error) {
    return error.message || fallbackMessage;
  }

  // Handle string errors
  if (typeof error === 'string') {
    return error;
  }

  return fallbackMessage;
};

/**
 * Handle an error with logging and optional user notification.
 * 
 * @param {string} context - Context where the error occurred
 * @param {Error|Object|string} error - The error to handle
 * @param {Object} options - Options for error handling
 * @param {Function} options.showToast - Toast notification function
 * @param {string} options.userMessage - Custom user-facing message
 * @param {boolean} options.silent - If true, don't show user notification
 * @returns {string} The error message
 */
export const handleError = (context, error, options = {}) => {
  const { showToast, userMessage, silent = false } = options;
  
  // Log the error
  logError(context, error);
  
  // Get user-friendly message
  const message = userMessage || getErrorMessage(error);
  
  // Show toast notification if provided and not silent
  if (showToast && !silent) {
    showToast(message, 'error');
  }
  
  return message;
};

/**
 * Create an error handler function with pre-configured options.
 * Useful for creating module-specific error handlers.
 * 
 * @param {string} moduleName - Name of the module
 * @param {Object} defaultOptions - Default options for error handling
 * @returns {Function} Configured error handler function
 */
export const createErrorHandler = (moduleName, defaultOptions = {}) => {
  return (context, error, options = {}) => {
    const fullContext = `${moduleName}.${context}`;
    return handleError(fullContext, error, { ...defaultOptions, ...options });
  };
};

/**
 * Wrap an async function with error handling.
 * 
 * @param {Function} asyncFn - The async function to wrap
 * @param {string} context - Context for error logging
 * @param {Object} options - Options for error handling
 * @returns {Function} Wrapped function with error handling
 */
export const withErrorHandling = (asyncFn, context, options = {}) => {
  return async (...args) => {
    try {
      return await asyncFn(...args);
    } catch (error) {
      handleError(context, error, options);
      throw error;
    }
  };
};

/**
 * Safe execution of an async operation with error handling.
 * Returns a tuple of [result, error] similar to Go-style error handling.
 * 
 * @param {Function} asyncFn - The async function to execute
 * @param {string} context - Context for error logging
 * @returns {Promise<[any, Error|null]>} Tuple of [result, error]
 */
export const safeExecute = async (asyncFn, context) => {
  try {
    const result = await asyncFn();
    return [result, null];
  } catch (error) {
    logError(context, error);
    return [null, error];
  }
};

/**
 * Robust clipboard copy function with multiple fallbacks.
 * Works across different browser environments and security contexts.
 * Enhanced for VM environments with non-secure contexts.
 * 
 * @param {string|HTMLElement} textOrElement - Text to copy or DOM element containing text
 * @param {string} context - Context for error logging
 * @returns {Promise<boolean>} True if copy succeeded, false otherwise
 */
export const copyToClipboard = async (textOrElement, context = 'clipboard') => {
  if (!textOrElement) {
    logError(context, 'No text or element provided for copying');
    return false;
  }

  // Extract text from element if needed
  let text = textOrElement;
  let isElement = false;
  
  if (typeof textOrElement !== 'string') {
    isElement = true;
    // It's an element, extract its text content
    text = textOrElement.textContent || textOrElement.innerText || '';
    if (!text) {
      logError(context, 'Element has no text content to copy');
      return false;
    }
  }

  // Enhanced secure context detection - more permissive for development environments
  const isSecureContext = window.isSecureContext || 
    window.location.protocol === 'https:' || 
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.') ||
    window.location.hostname.startsWith('172.');
  
  try {
    // Method 1: Modern Clipboard API (requires secure context)
    if (isSecureContext && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    logWarning(context, 'Modern clipboard API failed, trying fallback', { error: err.message });
  }

  try {
    // Method 2: Element-based copying if element provided
    if (typeof textOrElement !== 'string' && textOrElement.select) {
      // For input elements
      textOrElement.select();
      textOrElement.setSelectionRange(0, textOrElement.value.length);
      const successful = document.execCommand('copy');
      if (successful) {
        return true;
      }
    }
  } catch (err) {
    logWarning(context, 'Element-based copy failed, trying text fallback', { error: err.message });
  }

  try {
    // Method 3: Enhanced Legacy execCommand method with better error handling
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    textArea.style.opacity = '0';
    textArea.style.pointerEvents = 'none';
    // textArea.setAttribute('readonly', '');
    
    // Ensure the element is in the DOM and focused
    document.body.appendChild(textArea);

    window.focus();
    document.body.focus(); 
    
    // Select the text in multiple ways for better compatibility
    textArea.focus();
    textArea.select();
    textArea.setSelectionRange(0, text.length); // For mobile devices
    
    // Try the copy command
    const successful = document.execCommand('copy');
    
    // Clean up
    document.body.removeChild(textArea);
    
    if (successful) {
      return true;
    }
  } catch (err) {
    logWarning(context, 'execCommand fallback failed', { error: err.message });
  }

  try {
    // Method 4: Enhanced manual selection and copy
    const selection = window.getSelection();
    const range = document.createRange();
    const textNode = document.createTextNode(text);
    
    // Create a temporary element
    const tempElement = document.createElement('div');
    tempElement.style.position = 'fixed';
    tempElement.style.left = '-999999px';
    tempElement.style.top = '-999999px';
    tempElement.style.opacity = '0';
    tempElement.style.pointerEvents = 'none';
    tempElement.appendChild(textNode);
    
    document.body.appendChild(tempElement);
    
    // Select and copy
    range.selectNodeContents(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
    
    const successful = document.execCommand('copy');
    
    // Clean up
    selection.removeAllRanges();
    document.body.removeChild(tempElement);
    
    if (successful) {
      return true;
    }
  } catch (err) {
    logWarning(context, 'Manual selection fallback failed', { error: err.message });
  }

  try {
    // Method 5: Manual copy prompt as last resort with better UX
    if (window.prompt) {
      const promptText = `Copy this email address (Ctrl+C then Enter):`;
      const promptValue = window.prompt(promptText, text);
      // User clicked OK or Cancel, we can't detect if they actually copied
      // but at least they saw the text
      return promptValue !== null;
    }
  } catch (err) {
    logWarning(context, 'Prompt fallback failed', { error: err.message });
  }

  logError(context, 'All clipboard methods failed - may need HTTPS for clipboard access', { 
    text, 
    isSecureContext,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    userAgent: navigator.userAgent
  });
  return false;
};

export default {
  logError,
  logWarning,
  getErrorMessage,
  handleError,
  createErrorHandler,
  withErrorHandling,
  safeExecute,
  copyToClipboard,
};
