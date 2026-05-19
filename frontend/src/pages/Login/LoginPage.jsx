import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '../../common/hooks/useAuth';
import { useTheme } from '../../contexts/ThemeContext';
// import ThemeToggle from '../../components/ThemeToggle';
import TOTPVerification from '../../components/TOTPVerification';
import TOTPSetupModal from '../../components/TOTPSetupModal';
import CommonSnackbar from '../../common/components/CommonSnackbar';
import apiClient from '../../common/services/apiClient';
import ModernLoginLayout from '../../components/ModernLoginLayout/ModernLoginLayout';
import './login.css';

function decodeTokenPayload(token) {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const decoded = JSON.parse(atob(padded));

    return {
      ...decoded,
      tenant_id: decoded.tid || decoded.tenant_id,
      user_id: decoded.sub,
    };
  } catch {
    return null;
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // Get the redirect destination from AuthGuard (if user was redirected from a protected route)
  const from = location.state?.from?.pathname || null;

  // Check for exit impersonation redirect from URL parameters
  const urlParams = new URLSearchParams(location.search);
  const exitImpersonation = urlParams.get("reason") === "exit_impersonation";
  const redirectPath = urlParams.get("redirect") || from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showTOTPVerification, setShowTOTPVerification] = useState(false);
  const [showTOTPSetup, setShowTOTPSetup] = useState(false);
  const [showPendingRequestModal, setShowPendingRequestModal] = useState(false);
  const [showDomainRestrictedModal, setShowDomainRestrictedModal] =
    useState(false);
  const [domainRestrictedMessage, setDomainRestrictedMessage] = useState("");
  const [currentUser, setCurrentUser] = useState(null);
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "error",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processedCode, setProcessedCode] = useState(null);
  const [isProcessingGoogle, setIsProcessingGoogle] = useState(false);
  const [pendingCredentials, setPendingCredentials] = useState(null);

  const showSnackbar = (message, severity = "error") => {
    setSnackbar({ open: true, message, severity });

    // Auto-hide after 5 seconds
    setTimeout(() => {
      setSnackbar((prev) => ({ ...prev, open: false }));
    }, 1000);
  };

  const closeSnackbar = () => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const validateEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      setEmailError("Email is required");
      return false;
    }
    if (!emailRegex.test(email)) {
      setEmailError("Please enter a valid email address");
      return false;
    }
    setEmailError("");
    return true;
  };

  const handleEmailChange = (e) => {
    const value = e.target.value;
    setEmail(value);
    // Clear error when user starts typing
    if (emailError) {
      setEmailError("");
    }
  };

  const handleEmailBlur = () => {
    if (email) {
      validateEmail(email);
    }
  };

  async function handleSubmit() {
    setIsSubmitting(true); // Disable button immediately
    setError("");
    setLoading(true);

    if (!validateEmail(email) || !password) {
      if (!password) {
        showSnackbar("Please enter both email and password", "warning");
      }
      setLoading(false);
      setIsSubmitting(false); // Re-enable button for retry
      return false;
    }

    try {
      // Use apiClient for cookie-based authentication
      const loginResponse = await apiClient.post("/auth/login", {
        email: email,
        password: password,
      });

      const loginData = loginResponse.data;

      // Derive MFA requirement: MFA is required when both enabled AND verified
      const mfaRequired = loginData.mfa_enabled && loginData.mfa_verified;

      // Check if MFA is required based on response
      if (mfaRequired) {
        // User has MFA enabled and verified, show TOTP verification modal
        setPendingCredentials({ email, password });
        setShowTOTPVerification(true);
        setLoading(false);
        return false;
      }

      // Check if user needs TOTP setup (MFA enabled but not verified)
      if (loginData.mfa_enabled && !loginData.mfa_verified) {
        // User needs to setup TOTP first
        setCurrentUser(loginData);
        setShowTOTPSetup(true);
        setLoading(false);
        return false;
      }

      // No MFA required, proceed with normal login
      showSnackbar("Authenticated successfully!", "success");

      // Add delay to show success message before navigation (matches snackbar duration)
      setTimeout(() => {
        handleSuccessfulLogin(loginData);
      }, 1000);
      return true;
    } catch (err) {
      // Handle validation errors specifically
      let errorMessage = "Unable to sign in. Please check your credentials.";

      // Check if it's a network error or server error
      if (!err.response) {
        if (err.code === "NETWORK_ERROR" || err.code === "ECONNREFUSED") {
          errorMessage =
            "Network error. Please check your internet connection.";
        } else if (err.request) {
          errorMessage = "Server is not responding. Please try again later.";
        } else {
          errorMessage = "An unexpected error occurred. Please try again.";
        }
      } else if (err.response?.data?.detail) {
        const detail = err.response.data.detail;

        // Handle array of validation errors (Pydantic style)
        if (Array.isArray(detail)) {
          const passwordError = detail.find(
            (error) => error.loc && error.loc.includes("password"),
          );
          const emailError = detail.find(
            (error) => error.loc && error.loc.includes("email"),
          );

          if (passwordError && passwordError.msg) {
            errorMessage = passwordError.msg;
          } else if (emailError && emailError.msg) {
            errorMessage = emailError.msg;
          } else if (detail[0] && detail[0].msg) {
            errorMessage = detail[0].msg;
          } else {
            errorMessage = "Validation error occurred";
          }

          // Log the specific error for debugging
        } else if (typeof detail === "string") {
          errorMessage = detail;
        } else if (typeof detail === "object" && detail.msg) {
          // Single object error
          errorMessage = detail.msg;
        } else if (typeof detail === "object") {
          // Convert object to string if it's not an array
          errorMessage = JSON.stringify(detail);
        }
      } else if (err.response?.data?.message) {
        errorMessage = err.response.data.message;
      } else if (err.response?.statusText) {
        errorMessage = err.response.statusText;
      } else if (err.message) {
        // Use the error message from apiClient (which should now be properly formatted)
        errorMessage = err.message;
      }

      // Ensure errorMessage is a string and not [object Object]
      if (
        typeof errorMessage !== "string" ||
        errorMessage === "[object Object]"
      ) {
        errorMessage = "Validation error occurred. Please check your input.";
      }

      // Only show snackbar (no inline error as requested)
      showSnackbar(errorMessage, "error");
      setError(""); // Clear any inline error

      setLoading(false);
      setIsSubmitting(false); // Re-enable button for retry
      // return false;
    }
  }

  const handleSuccessfulLogin = async (loginData, meData = null) => {
    // Use login response data directly (cookie-based response)
    const userData = {
      id: loginData.user_id,
      email: loginData.email,
      role: loginData.role,
      full_name: loginData.email?.split("@")[0] || "User",
      superadmin: loginData.role === "super_admin",
      mfa_enabled: loginData.mfa_enabled || false,
      mfa_verified: loginData.mfa_verified || false,
    };

    // Store user data in localStorage FIRST
    localStorage.setItem("connectx_user", JSON.stringify(userData));
    if (userData.tenant_id) {
      localStorage.setItem("connectx_tenant_id", userData.tenant_id);
    }

    // Set auth state
    await login(null, userData);

    // Dispatch custom event to trigger module visibility fetch
    window.dispatchEvent(new CustomEvent('userLoggedIn', { detail: userData }));

    // Navigate immediately based on role and redirect
    if (userData.superadmin) {
      // Use redirect path if exiting impersonation, otherwise go to overview
      const destination =
        exitImpersonation && redirectPath ? redirectPath : "/admin/overview";
      navigate(destination, { replace: true });
    } else {
      navigate("/overview", { replace: true });
    }
  };

  const handleTOTPVerify = async (totpCode) => {
    setLoading(true);
    setError("");

    try {
      const response = await apiClient.post("/auth/login-with-totp", {
        email: pendingCredentials.email,
        password: pendingCredentials.password,
        totp_token: totpCode,
      });

      const data = response.data;

      if (data) {
        setShowTOTPVerification(false);
        setPendingCredentials(null);
        showSnackbar("Authenticated successfully!", "success");

        // Add delay to show success message before navigation (matches snackbar duration)
        setTimeout(() => {
          handleSuccessfulLogin(data);
        }, 1000);
      } else {
        throw new Error(data.detail || "Invalid TOTP token");
      }
    } catch (err) {
      const errorMessage =
        err.response?.data?.detail ||
        err.message ||
        "Invalid verification code. Please try again.";
      setError(errorMessage); // Keep error for TOTP component display
      showSnackbar(errorMessage, "error"); // Also show snackbar
    } finally {
      setLoading(false);
    }
  };

  const handleTOTPCancel = () => {
    setShowTOTPVerification(false);
    setPendingCredentials(null);
    setError("");
    setIsSubmitting(false); // Re-enable sign-in button when TOTP is cancelled
  };

  const handleTOTPSetupComplete = () => {
    setShowTOTPSetup(false);
    // Navigate to dashboard after successful TOTP setup
    if (currentUser?.superadmin) {
      const destination =
        exitImpersonation && redirectPath ? redirectPath : "/admin/overview";
      navigate(destination);
    } else {
      navigate("/overview");
    }
  };

  const handleGoogleLogin = async (context = "login") => {
    setLoading(true);
    setError("");

    try {
      // Get Google OAuth URL
      const response = await apiClient.get("/auth/google/url");
      const { auth_url } = response.data;

      // Store context and other state for redirect handling
      sessionStorage.setItem(
        "google_oauth_state",
        JSON.stringify({
          from,
          exitImpersonation,
          redirectPath,
          context, // 'login' or 'request'
        }),
      );

      window.location.href = auth_url;
    } catch (err) {
      const errorMessage =
        err.response?.data?.detail ||
        err.message ||
        "Failed to initiate Google sign in";
      showSnackbar(errorMessage, "error");
      setLoading(false);
    }
  };

  // Handle Google OAuth callback
  React.useEffect(() => {
    const urlParams = new URLSearchParams(location.search);
    const code = urlParams.get("code");
    const error = urlParams.get("error");

    if (code && code !== processedCode && !isProcessingGoogle) {
      setProcessedCode(code);
      setIsProcessingGoogle(true);
      handleGoogleCallback(code);
    } else if (error) {
      showSnackbar("Google sign in was cancelled or failed", "error");
    }
  }, [location.search, processedCode, isProcessingGoogle]);

  const handleGoogleCallback = async (code) => {
    setLoading(true);
    setError("");

    // Clear URL parameters immediately to prevent re-triggering
    window.history.replaceState({}, document.title, window.location.pathname);

    try {
      // Single Google callback handler for both login and request access
      const loginResponse = await apiClient.post("/auth/google/callback", {
        code: code,
        redirect_uri: `${window.location.origin}/auth/google/callback`,
      });

      const responseData = loginResponse.data;
      const status = responseData.status;
      const message = responseData.message;

      switch (status) {
        case "domain_restricted":
          // Domain is restricted - show popup modal
          setDomainRestrictedMessage(message);
          setShowDomainRestrictedModal(true);
          break;

        case "redirect_to_request_access":
          // User doesn't exist - redirect to request access with Google info
          showSnackbar(message, "info");
          setTimeout(() => {
            // Store Google info for pre-filling the request form
            localStorage.setItem(
              "google_request_info",
              JSON.stringify(responseData.google_info),
            );
            navigate("/request-access");
          }, 2000);
          break;

        case "login_success":
          // Successful login - no 2FA required for Google users
          showSnackbar(message, "success");
          setTimeout(() => {
            handleSuccessfulLogin(responseData);
          }, 1000);
          break;

        default:
          throw new Error("Unexpected authentication status");
      }
    } catch (err) {
      const errorMessage =
        err.response?.data?.detail ||
        err.message ||
        "Google authentication failed";
      showSnackbar(errorMessage, "error");
      setLoading(false);
    } finally {
      // Clear processing flag after completion
      setIsProcessingGoogle(false);
      // Clear stored state
      sessionStorage.removeItem("google_oauth_state");
    }
  };

  return (
    <>
      <ModernLoginLayout
        title="Welcome back"
        subtitle="Choose your preferred sign-in method"
        showLeftContent={true}
      >
        {/* Google OAuth - Universal Button */}
        <div className="mb-8">
          {/* Request Access Button - Enhanced */}
          <motion.button
            type="button"
            onClick={() => navigate("/request-access")}
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-lg border-2 border-dashed border-blue-300 bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 transition-all duration-300 mb-6 group"
            disabled={loading}
          >
            <div className="flex items-center gap-2">
              <svg
                className="w-5 h-5 text-blue-600 group-hover:scale-110 transition-transform"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              <span className="text-sm font-semibold text-blue-700">
                Request Access to ConnectX
              </span>
            </div>
          </motion.button>

          {/* <div className="text-center mb-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium mb-4">
                <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                Fast login with Google - No 2FA required
              </div>
            </div> */}

          {/* Single Google button with requested design */}
          <motion.button
            type="button"
            onClick={async () => {
              await handleGoogleLogin("login");
            }}
            className="w-full flex items-center gap-3 py-3 px-4 rounded-lg border border-border bg-card hover:bg-gray-200 transition-colors duration-200"
            disabled={loading}
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                fill="#4285F4"
              ></path>
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              ></path>
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              ></path>
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              ></path>
            </svg>
            <span className="text-sm font-medium">Continue with Google</span>
          </motion.button>
        </div>

        {/* Divider with enhanced styling */}
        <div className="relative my-8">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-200" />
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-4 bg-white text-gray-500 font-medium">
              Or sign in with email
            </span>
          </div>
        </div>

        {/* Alternative Login Options - Compact */}
        {/* <div className="text-center mb-4">
            <span className="text-xs text-gray-400 font-medium">OTHER OPTIONS</span>
          </div> */}

        {/* <div className="space-y-2 mb-6">
          <motion.button 
            type="button"
            onClick={() => {
              showSnackbar('Microsoft sign in coming soon', 'info');
            }}
            whileHover={{ y: -1 }} 
            whileTap={{ scale: 0.98 }}
            className="w-full flex items-center justify-between gap-3 py-3 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-all duration-200 opacity-60 hover:opacity-80"
            disabled={loading}
          >
            <div className="flex items-center gap-3">
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <rect x="1" y="1" width="10" height="10" fill="#F25022"/>
                <rect x="13" y="1" width="10" height="10" fill="#7FBA00"/>
                <rect x="1" y="13" width="10" height="10" fill="#00A4EF"/>
                <rect x="13" y="13" width="10" height="10" fill="#FFB900"/>
              </svg>
              <span className="text-sm font-medium text-gray-600">Continue with Microsoft</span>
            </div>
            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-1 rounded-full font-medium">Coming Soon</span>
          </motion.button>
        </div> */}

        {/* Email Login Form - Enhanced */}
        {/* <div className="bg-gray-50 rounded-2xl p-6 border border-gray-200"> */}
          {/* <div className="text-center mb-6">
            <h3 className="text-lg font-semibold text-gray-800 mb-1">
              Email Sign In
            </h3>
            <p className="text-xs text-gray-500">
              Use your corporate credentials
            </p>
          </div> */}

          <div className="space-y-4">
            <div>
              <label className="text-sm font-semibold text-gray-700 mb-2 block">
                Corporate Email
              </label>
              <div className="relative group">
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-colors group-focus-within:text-blue-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
                <input
                  type="email"
                  value={email}
                  onChange={handleEmailChange}
                  onBlur={handleEmailBlur}
                  placeholder="you@company.com"
                  className={`w-full pl-10 pr-4 py-3 rounded-lg bg-white border ${emailError ? 'border-red-300' : 'border-gray-300'} focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none text-gray-900 placeholder:text-gray-500 transition-all duration-300`}
                />
              </div>
              {emailError && (
                <p className="mt-1 text-xs text-red-600">{emailError}</p>
              )}
            </div>
            <div>
              <label className="text-sm font-semibold text-gray-700 mb-2 block">
                Password
              </label>
              <div className="relative group">
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-colors group-focus-within:text-blue-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-12 py-3 rounded-lg bg-white border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none text-gray-900 placeholder:text-gray-500 transition-all duration-300"
                  minLength={8}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <motion.button
              type="button"
              onClick={async () => {
                await handleSubmit();
              }}
              whileHover={{ scale: 1.01, y: -1 }}
              whileTap={{ scale: 0.98 }}
              className={`w-full py-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all duration-300 ${
                loading || isSubmitting
                  ? "bg-gray-400 text-gray-200 cursor-not-allowed opacity-60"
                  : "bg-blue-600 text-white hover:bg-blue-700 shadow-lg hover:shadow-xl"
              }`}
              disabled={loading || isSubmitting}
            >
              {loading || isSubmitting ? "Signing in…" : "Sign In"}
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 7l5 5m0 0l-5 5m5-5H6"
                />
              </svg>
            </motion.button>
          </div>

          <div className="text-center mt-4">
            <button
              type="button"
              className={`text-sm font-medium transition-colors ${
                loading || isSubmitting
                  ? "text-gray-400 cursor-not-allowed"
                  : "text-blue-600 hover:text-blue-700"
              }`}
              onClick={() => navigate("/forgot-password")}
              disabled={loading || isSubmitting}
            >
              Forgot password?
            </button>
          </div>
        {/* </div> */}

        {/* Security Notice */}
        <div className="text-[11px] text-center mt-3">
          Only corporate email addresses are allowed. Personal domains (Gmail,
          Yahoo, etc.) are blocked.
        </div>
        {/* <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mt-2">
          <div className="flex items-start gap-2">
            <svg className="w-4 h-4 text-amber-600 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            <div>
              <p className="text-xs font-medium text-amber-800">Corporate Email Only</p>
              <p className="text-xs text-amber-700 mt-1">
                Personal domains (Gmail, Yahoo, etc.) are not permitted for security reasons.
              </p>
            </div>
          </div>
        </div> */}

        {/* Theme Toggle - Top Right */}
        <div className="absolute top-4 right-4 z-10">
          {/* <ThemeToggle /> */}
        </div>
      </ModernLoginLayout> 

      {/* TOTP Verification Modal */}
      {showTOTPVerification && (
        <TOTPVerification
          onVerify={handleTOTPVerify}
          onCancel={handleTOTPCancel}
          error={error}
          loading={loading}
        />
      )}

      {/* TOTP Setup Modal */}
      {showTOTPSetup && currentUser && (
        <TOTPSetupModal
          isOpen={showTOTPSetup}
          onClose={() => setShowTOTPSetup(false)}
          onSetupComplete={handleTOTPSetupComplete}
          user={currentUser}
        />
      )}

      {/* Simple inline snackbar for error notifications */}
      {snackbar.open && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor:
              snackbar.severity === "error"
                ? "#ef4444"
                : snackbar.severity === "warning"
                  ? "#f59e0b"
                  : "#10b981",
            color: "white",
            padding: "12px 24px",
            borderRadius: "8px",
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
            zIndex: 9999,
            fontSize: "14px",
            fontWeight: "500",
            maxWidth: "400px",
            textAlign: "center",
            animation: "slideDown 0.3s ease-out",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span>{snackbar.message}</span>
            <button
              onClick={closeSnackbar}
              style={{
                background: "none",
                border: "none",
                color: "white",
                cursor: "pointer",
                fontSize: "16px",
                marginLeft: "12px",
                padding: "0",
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Domain Restricted Modal */}
      {showDomainRestrictedModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
            <div className="flex items-center mb-4">
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mr-3">
                <svg
                  className="w-6 h-6 text-red-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  Domain Restricted
                </h3>
              </div>
            </div>

            <p className="text-gray-600 mb-6">{domainRestrictedMessage}</p>

            <div className="flex justify-end">
              <button
                onClick={() => setShowDomainRestrictedModal(false)}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200"
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes slideDown {
          from {
            transform: translateX(-50%) translateY(-100%);
            opacity: 0;
          }
          to {
            transform: translateX(-50%) translateY(0);
            opacity: 1;
          }
        }
      `}</style>
    </>
  );
}
