import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Mail } from "lucide-react";
import { useTheme } from "../../contexts/ThemeContext";
// import ThemeToggle from "../../components/ThemeToggle";
import ModernLoginLayout from "../../components/ModernLoginLayout/ModernLoginLayout";
import "./ForgotPassword.css";
import { normalizeApiOrigin } from "../../common/utils/apiUtils";
import { logError } from '../../common/utils/errorHandler';

const API_BASE_URL = normalizeApiOrigin();

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState(""); // Store submitted email

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (!email) {
      setError("Please enter your email address");
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/auth/forgot-password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email }),
        },
      );

      const data = await response.json();

      if (response.ok) {
        setSubmittedEmail(email); // Store the email before clearing
        setEmail(""); // Clear email form
        // Navigate directly to verification page after successful submission
        navigate("/verify-code", {
          state: { email: email },
        });
      } else {
        setError(data.detail || "Failed to send verification code");
      }
    } catch (err) {
      logError('ForgotPasswordPage.handleSubmit', err);
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModernLoginLayout 
      title="Forgot Password?" 
      subtitle="No worries! Enter your email address below and we'll send you a 6-digit verification code to reset your password."
      showLeftContent={true}
    >
      <div className="text-center mb-8">
        <Mail className="w-16 h-16 text-blue-500 mx-auto mb-4" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="text-sm font-medium text-gray-700 mb-2 block">Email Address</label>
          <div className="relative group">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 transition-colors group-focus-within:text-blue-500" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              disabled={loading}
              className="w-full pl-10 pr-4 py-3 rounded-lg bg-white border border-gray-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-20 outline-none text-gray-900 placeholder:text-gray-500 transition-all duration-300"
            />
          </div>
        </div>

        {error && (
          <motion.p initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="text-red-500 text-sm">
            {error}
          </motion.p>
        )}

        <motion.button 
          type="submit" 
          whileHover={{ scale: 1.01, y: -1 }} 
          whileTap={{ scale: 0.98 }}
          className="w-full py-3 rounded-lg bg-blue-600 text-white font-semibold transition-all duration-300 hover:bg-blue-700"
          disabled={loading}
        >
          {loading ? "Sending Code..." : "Send Verification Code"}
        </motion.button>

        <div className="text-center">
          <button
            type="button"
            className="text-blue-600 hover:text-blue-700 text-sm font-medium transition-colors"
            onClick={() => navigate("/login")}
          >
            Remember your password? Sign in
          </button>
        </div>
      </form>

      {/* Theme Toggle - Top Right */}
      <div className="absolute top-4 right-4 z-10">
        {/* <ThemeToggle /> */}
      </div>
    </ModernLoginLayout>
  );
}
