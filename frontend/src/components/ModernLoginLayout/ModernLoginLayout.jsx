import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Mail, ArrowRight, Plug, FlaskConical, Brain, TestTube2, HeadphonesIcon, Zap, Shield, BarChart3 } from 'lucide-react';

const PILLARS = [
  { icon: Zap, label: "Pre-Built Connectors", desc: "Ready-to-deploy integrations across security categories", color: "hsl(25 95% 55%)" },
  { icon: Shield, label: "Labs", desc: "Virtual & live sandbox environments for testing", color: "hsl(220 95% 55%)" },
  { icon: BarChart3, label: "AI Monitoring", desc: "Real-time API drift detection & self-healing", color: "hsl(280 95% 55%)" },
  { icon: TestTube2, label: "AI Testing", desc: "Automated connector testing & validation", color: "hsl(35 90% 55%)" },
  { icon: HeadphonesIcon, label: "Support", desc: "Dedicated support & ticket management", color: "hsl(340 75% 55%)" },
];

const LIFECYCLE_STEPS = ["Build", "Labs", "Monitor", "Test", "Support"];

const ModernLoginLayout = ({ children, title, subtitle, showLeftContent = true }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [stats, setStats] = useState({
    connectors: '0',
    labs: '0',
    support: '24/7'
  });
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await fetch('/api/v1/public/stats');
        if (response.ok) {
          const data = await response.json();
          setStats({
            connectors: data.connectors >= 1000 ? `${data.connectors.toLocaleString()}+` : data.connectors.toString(),
            labs: data.labs >= 1000 ? `${data.labs.toLocaleString()}+` : data.labs.toString(),
            support: data.support
          });
        }
      } catch (error) {
        // Keep default values on error
      } finally {
        setLoading(false);
      }
    };

    if (showLeftContent) {
      fetchStats();
    }
  }, [showLeftContent]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email || !password) { 
      setError("Please fill in all fields"); 
      return; 
    }
    const blockedDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'aol.com'];
    const domain = email.split('@')[1]?.toLowerCase();
    if (blockedDomains.includes(domain)) {
      setError("Please use your corporate email address. Personal email domains are not allowed.");
      return;
    }
    // This will be handled by the parent component
  };

  const handleSocialLogin = (provider) => {
    setError(`${provider} login coming soon. Please use your corporate email.`);
  };

  return (
    <div className="min-h-screen flex">
      {/* Left - Hero with lifecycle */}
      <div className="hidden lg:flex lg:w-[55%] relative overflow-hidden flex-col"
        style={{ background: 'linear-gradient(160deg, hsl(222 35% 8%) 0%, hsl(215 55% 14%) 30%, hsl(250 45% 18%) 60%, hsl(210 60% 12%) 100%)' }}>
        
        {/* Mesh gradient layers */}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 80% 50% at 20% 80%, hsl(210 100% 50% / 0.12), transparent)' }} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 40% at 80% 20%, hsl(280 80% 50% / 0.1), transparent)' }} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 50% 50% at 50% 50%, hsl(170 80% 50% / 0.06), transparent)' }} />
        <div className="absolute inset-0 bg-grid-pattern opacity-[0.03]" />

        {/* Animated orbs */}
        <motion.div className="absolute top-16 right-16 w-80 h-80 rounded-full"
          style={{ background: 'radial-gradient(circle, hsl(210 100% 50% / 0.25), transparent 70%)' }}
          animate={{ y: [0, -20, 0], x: [0, 10, 0], scale: [1, 1.1, 1] }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }} />
        <motion.div className="absolute bottom-24 left-10 w-64 h-64 rounded-full"
          style={{ background: 'radial-gradient(circle, hsl(280 70% 58% / 0.2), transparent 70%)' }}
          animate={{ y: [0, 15, 0], x: [0, -8, 0], scale: [1, 1.08, 1] }}
          transition={{ duration: 12, repeat: Infinity, ease: "easeInOut", delay: 2 }} />

        {/* Floating particles */}
        {[...Array(6)].map((_, i) => (
          <motion.div key={i} className="absolute w-1 h-1 rounded-full bg-white/20"
            style={{ left: `${15 + i * 15}%`, top: `${20 + (i % 3) * 25}%` }}
            animate={{ y: [0, -30, 0], opacity: [0.2, 0.6, 0.2] }}
            transition={{ duration: 4 + i, repeat: Infinity, ease: "easeInOut", delay: i * 0.5 }} />
        ))}

        {/* Main content - centered */}
        {showLeftContent && (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-12">
            <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-xl w-full text-center">
              
              {/* ConnectX branding centered */}
              <div className="flex items-center justify-center mb-2">
                <img 
                  src="/assets/connectx-logo-white.png" 
                  alt="Connect" 
                  className="h-16 w-auto object-contain"
                />
              </div>
              <motion.p className="text-base text-white/60 leading-relaxed mb-2"
                initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.6 }}>
                World's First AI Unified Platform For All Connector Needs
              </motion.p>
              <motion.p className="text-sm text-white/70 leading-relaxed mb-10"
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.6 }}>
                Reduce Connector Total Cost of Ownership by up to <span className="text-lg font-extrabold" style={{ color: 'hsl(25 95% 55%)' }}>80%</span>
              </motion.p>

              {/* Connector Lifecycle Flow */}
              <motion.div className="mb-10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>
                <div className="flex items-center justify-center gap-1">
                  {LIFECYCLE_STEPS.map((step, i) => (
                    <motion.div key={step} className="flex items-center gap-1"
                      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.1 }}>
                      <div className="px-4 py-2 rounded-lg text-sm font-semibold text-white/90"
                        style={{ background: 'hsl(0 0% 100% / 0.08)', border: '1px solid hsl(0 0% 100% / 0.1)' }}>
                        {step}
                      </div>
                      {i < LIFECYCLE_STEPS.length - 1 && (
                        <ArrowRight className="w-4 h-4 text-white/30 flex-shrink-0" />
                      )}
                    </motion.div>
                  ))}
                </div>
              </motion.div>

              {/* 5 Pillars */}
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.6 }}>
                <p className="text-[10px] uppercase tracking-[0.2em] text-white/40 font-semibold mb-4">Platform Capabilities</p>
                <div className="space-y-2 text-left max-w-md mx-auto">
                  {PILLARS.map((pillar, i) => {
                    const Icon = pillar.icon;
                    return (
                      <motion.div key={pillar.label}
                        initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.7 + i * 0.1, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        className="group flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300"
                        style={{ background: 'hsl(0 0% 100% / 0.05)', border: '1px solid hsl(0 0% 100% / 0.06)' }}>
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                          style={{ background: `${pillar.color.replace(')', ' / 0.2)')}` }}>
                          <Icon className="w-4.5 h-4.5" style={{ color: pillar.color }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-white">{pillar.label}</p>
                          <p className="text-[11px] text-white/50">{pillar.desc}</p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>

              {/* Highlight stats */}
              <motion.div className="mt-8 flex items-center justify-center gap-6"
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.5 }}>
                {[
                  { value: loading ? "..." : stats.connectors, label: "Pre-Built Connectors" },
                  { value: loading ? "..." : stats.labs, label: "Labs" },
                  { value: loading ? "..." : stats.support, label: "Support" },
                ].map((stat, i) => (
                  <div key={i} className="text-center">
                    <p className="text-xl font-bold text-white min-h-[1.5rem] flex items-center justify-center">
                      {loading ? (
                        <motion.div 
                          className="w-8 h-1 bg-white/30 rounded-full"
                          animate={{ width: ["20%", "80%", "20%"] }}
                          transition={{ duration: 1.5, repeat: Infinity }}
                        />
                      ) : (
                        stat.value
                      )}
                    </p>
                    <p className="text-[10px] text-white/40 font-medium uppercase tracking-wider">{stat.label}</p>
                  </div>
                ))}
              </motion.div>
            </motion.div>
          </div>
        )}
      </div>

      {/* Right - Form Content */}
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-white">
        <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md">
          
          {/* <div className="lg:hidden flex items-center justify-center gap-3 mb-10">
              <span className="font-display text-3xl font-bold">Connect<span style={{ color: 'hsl(25 95% 55%)' }}>X</span></span>
          </div> */}

          <div className="lg:hidden flex items-center justify-center gap-3 mb-10">
              <img 
                src="/assets/connectx-logo-black.png" 
                alt="Connect" 
                className="h-16 w-auto object-contain"
              />
          </div>

          <h2 className="font-display text-3xl font-bold mb-2 text-gray-900">{title}</h2>
          <p className="text-gray-600 mb-8">{subtitle}</p>

          {children}

          {/* Powered by Sacumen */}
          <motion.div className="mt-8 flex items-center justify-center gap-2"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
            <span className="text-[10px] text-gray-500 font-medium">Powered by</span>
            <img 
              src="/assets/sacumen-logo-black.png" 
              alt="Sacumen" 
              className="h-4 w-auto object-contain"
            />
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
};

export default ModernLoginLayout;
