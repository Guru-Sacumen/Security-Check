import { normalizeApiOrigin } from '../utils/apiUtils.js';
import { clearAllAuthData } from '../utils/authUtils.js';

class TokenRefreshService {
  constructor() {
    this.refreshTimer = null;
    this.warningTimer = null;
    this.refreshWarningShown = false;
    this.isRefreshing = false;
    this.refreshPromise = null;
    
    // Token expiration times (in milliseconds)
    this.ACCESS_TOKEN_LIFETIME = 60 * 60 * 1000; // 1 hour (industry standard)
    this.REFRESH_TOKEN_LIFETIME = 7 * 24 * 60 * 60 * 1000; // 7 days (industry standard)
    this.REFRESH_WARNING_TIME = 5 * 60 * 1000; // 5 minutes before refresh token expires
    this.REFRESH_BUFFER_TIME = 5 * 60 * 1000; // Refresh 5 minutes before access token expires
    
    this.listeners = new Set();
  }

  // Add event listener for token events
  addListener(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  // Notify all listeners
  notifyListeners(event, data) {
    this.listeners.forEach(callback => {
      try {
        callback(event, data);
      } catch (error) {
        console.error('Error in token refresh listener:', error);
      }
    });
  }

  // Parse JWT token to get expiration time
  parseTokenExpiry(token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.exp * 1000; // Convert to milliseconds
    } catch (error) {
      console.error('Error parsing token:', error);
      return null;
    }
  }

  // Get token expiration from cookie
  getTokenExpiryFromCookie() {
    // Get access token from httpOnly cookie via a small API call
    // Since we can't access httpOnly cookies directly, we'll track based on login time
    const loginTime = localStorage.getItem('connectx_login_time');
    if (loginTime) {
      return parseInt(loginTime) + this.ACCESS_TOKEN_LIFETIME;
    }
    return null;
  }

  // Get refresh token expiration from localStorage (stored at login)
  getRefreshTokenExpiry() {
    const refreshExpiry = localStorage.getItem('connectx_refresh_expiry');
    return refreshExpiry ? parseInt(refreshExpiry) : null;
  }

  // Store token expiration times
  storeTokenExpiry() {
    const now = Date.now();
    localStorage.setItem('connectx_login_time', now.toString());
    
    // Check if existing refresh expiry is expired, if so, clear it
    const existingExpiry = localStorage.getItem('connectx_refresh_expiry');
    if (existingExpiry) {
      const expiryTime = parseInt(existingExpiry);
      if (expiryTime <= now) {
        localStorage.removeItem('connectx_refresh_expiry');
      }
    }
    
    // Set new refresh token expiry
    const refreshExpiry = now + this.REFRESH_TOKEN_LIFETIME;
    localStorage.setItem('connectx_refresh_expiry', refreshExpiry.toString());
  }

  // Show warning popup before refresh token expires
  showRefreshWarning() {
    if (this.refreshWarningShown) return;
    
    this.refreshWarningShown = true;
    
    // Create warning modal
    const modal = document.createElement('div');
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 10000;
    `;

    const modalContent = document.createElement('div');
    modalContent.style.cssText = `
      background: white;
      padding: 30px;
      border-radius: 8px;
      max-width: 400px;
      text-align: center;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
    `;

    modalContent.innerHTML = `
      <h2 style="color: #d32f2f; margin-bottom: 15px;">Session Expiring Soon</h2>
      <p style="margin-bottom: 20px; color: #666;">
        Your session will expire in 10 seconds. Please save your work and log in again to continue.
      </p>
      <div style="display: flex; gap: 10px; justify-content: center;">
        <button id="logout-now" style="
          background: #d32f2f;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 14px;
        ">Logout Now</button>
        <button id="continue-working" style="
          background: #f5f5f5;
          color: #333;
          border: 1px solid #ddd;
          padding: 10px 20px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 14px;
        ">Continue Working</button>
      </div>
    `;

    modal.appendChild(modalContent);
    document.body.appendChild(modal);

    // Handle button clicks
    const logoutBtn = modalContent.querySelector('#logout-now');
    const continueBtn = modalContent.querySelector('#continue-working');

    logoutBtn.addEventListener('click', () => {
      this.forceLogout();
      document.body.removeChild(modal);
    });

    continueBtn.addEventListener('click', () => {
      document.body.removeChild(modal);
      // User chose to continue, but we'll still logout when refresh token expires
    });

    // Auto logout after 10 seconds
    setTimeout(() => {
      if (document.body.contains(modal)) {
        document.body.removeChild(modal);
        this.forceLogout();
      }
    }, 10000);

    this.notifyListeners('refresh-warning', { timeRemaining: 10000 });
  }

  // Force logout
  async forceLogout() {
    clearAllAuthData();
    this.clearTimers();
    this.notifyListeners('force-logout', {});
    
    // Redirect to login
    window.location.href = '/login';
  }

  // Refresh access token
  async refreshAccessToken() {
    if (this.isRefreshing) {
      return this.refreshPromise;
    }

    this.isRefreshing = true;
    this.refreshPromise = this.performRefresh();

    try {
      const result = await this.refreshPromise;
      this.notifyListeners('token-refreshed', { result });
      return result;
    } catch (error) {
      console.error('Token refresh failed:', error);
      this.notifyListeners('refresh-failed', { error });
      throw error;
    } finally {
      this.isRefreshing = false;
      this.refreshPromise = null;
    }
  }

  // Perform the actual refresh
  async performRefresh() {
    const refreshUrl = normalizeApiOrigin() + '/auth/refresh';
    
    try {
      const response = await fetch(refreshUrl, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Refresh failed');
      }

      const result = await response.json();
      
      // Only update access token expiry, NOT refresh token expiry
      // Refresh token expiry should remain from original login time
      const now = Date.now();
      localStorage.setItem('connectx_login_time', now.toString());
      
      // Restart timers but keep original refresh token expiry
      this.startRefreshTimers();
      
      return result;
    } catch (error) {
      // If refresh fails, clear auth and redirect to login
      this.forceLogout();
      throw error;
    }
  }

  // Start refresh timers
  startRefreshTimers() {
    this.clearTimers();
    
    const refreshExpiry = this.getRefreshTokenExpiry();
    const accessExpiry = this.getTokenExpiryFromCookie();
    
    if (!refreshExpiry) {
      return;
    }

    const now = Date.now();
    const timeUntilExpiry = refreshExpiry - now;
    
    // If refresh token is already expired, logout immediately
    if (timeUntilExpiry <= 0) {
      this.forceLogout();
      return;
    }
    
    // Set timer to show warning before refresh token expires
    const warningTime = refreshExpiry - this.REFRESH_WARNING_TIME;
    if (warningTime > now) {
      this.warningTimer = setTimeout(() => {
        this.showRefreshWarning();
      }, warningTime - now);
    }

    // Set timer to refresh access token before it expires
    if (accessExpiry) {
      const refreshTime = accessExpiry - this.REFRESH_BUFFER_TIME;
      if (refreshTime > now) {
        this.refreshTimer = setTimeout(() => {
          this.refreshAccessToken();
        }, refreshTime - now);
      }
    }

    // Set timer to force logout when refresh token expires
    this.logoutTimer = setTimeout(() => {
      this.forceLogout();
    }, timeUntilExpiry);
  }

  // Clear all timers
  clearTimers() {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.warningTimer) {
      clearTimeout(this.warningTimer);
      this.warningTimer = null;
    }
    if (this.logoutTimer) {
      clearTimeout(this.logoutTimer);
      this.logoutTimer = null;
    }
    this.refreshWarningShown = false;
  }

  // Initialize the service
  initialize() {
    // Check if user is logged in
    const user = localStorage.getItem('connectx_user');
    if (user) {
      // Clean up any expired refresh token data
      const refreshExpiry = localStorage.getItem('connectx_refresh_expiry');
      if (refreshExpiry) {
        const expiryTime = parseInt(refreshExpiry);
        if (expiryTime <= Date.now()) {
          localStorage.removeItem('connectx_refresh_expiry');
          localStorage.removeItem('connectx_login_time');
          return; // Don't start timers if data is expired
        }
      }
      this.startRefreshTimers();
    }
  }

  // Start service (call after successful login)
  start() {
    this.storeTokenExpiry();
    this.startRefreshTimers();
  }

  // Stop service (call on logout)
  stop() {
    this.clearTimers();
    localStorage.removeItem('connectx_refresh_expiry');
    localStorage.removeItem('connectx_login_time');
    clearAllAuthData();
  }
}

// Create singleton instance
const tokenRefreshService = new TokenRefreshService();

export default tokenRefreshService;
