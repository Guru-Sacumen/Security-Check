import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  MessageSquare, X, Send, PenSquare, Maximize2, Minimize2, Sparkles, History, ArrowLeft, Trash2,
} from 'lucide-react';
import ChatMessage from './ChatMessage';
import {
  inferModuleFromRoute,
  sendMessage,
  getHistory,
  getConversations,
  deleteConversation,
  startConversation,
  getEnabledModules,
} from './services/chatService';

const MODULE_OPTIONS = [
  { value: 'general',           label: 'General' },
  { value: 'lab-validation',    label: 'Lab Validation' },
  { value: 'pre-built',         label: 'Integration Library' },
  { value: 'agentic-monitor',   label: 'AI Monitoring' },
  { value: 'automated-testing', label: 'AI Testing' },
  { value: 'support',           label: 'Support' },
];

const MODULE_LABELS = {
  'general':           'General',
  'lab-validation':    'Lab',
  'pre-built':         'Integration',
  'agentic-monitor':   'Monitoring',
  'automated-testing': 'AI Testing',
  'support':           'Support',
};

const WELCOME = "Hi! I'm the ConnectX assistant. Ask me about your labs, connectors, monitoring, testing, or support tickets.";
const STORAGE_KEY = 'connectx_chat_conv';

function formatRelativeDate(iso) {
  if (!iso) return '';
  const diff = Math.floor((Date.now() - new Date(iso)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return `${diff} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const ChatWidget = () => {
  const location = useLocation();
  const [open, setOpen]                   = useState(false);
  const [expanded, setExpanded]           = useState(false);
  const [showHistory, setShowHistory]     = useState(false);
  const [conversations, setConversations] = useState([]);
  const [module, setModule]               = useState('general');
  const [enabledModules, setEnabledModules] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages]           = useState([]);
  const [input, setInput]                 = useState('');
  const [streaming, setStreaming]         = useState(false);
  const [streamingId, setStreamingId]     = useState(null);
  const [error, setError]                 = useState(null);
  const [historyError, setHistoryError]   = useState(null);
  const [pulse, setPulse]                 = useState(true);
  const messagesEndRef = useRef(null);
  const inputRef       = useRef(null);
  const abortRef       = useRef(false);

  // Stop pulse after 8 s
  useEffect(() => {
    const t = setTimeout(() => setPulse(false), 8000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => { getEnabledModules().then(setEnabledModules); }, []);

  // On mount: restore convId from localStorage, then fetch messages from DB
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const { convId, mod } = JSON.parse(saved);
      setConversationId(convId);
      setModule(mod);
      getHistory(convId)
        .then(history => { if (history.length > 0) setMessages(history); })
        .catch(err => {
          console.error('[ChatWidget] getHistory failed on mount:', err);
          setHistoryError('Could not load previous messages. Starting fresh.');
        });
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  // Persist only convId + module (messages come from DB)
  useEffect(() => {
    if (conversationId) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ convId: conversationId, mod: module }));
    }
  }, [conversationId, module]);

  useEffect(() => {
    if (open && !conversationId) setModule(inferModuleFromRoute(location.pathname));
  }, [open, location.pathname]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 150);
  }, [open]);

  // Load conversation list when history panel opens
  useEffect(() => {
    if (showHistory) {
      getConversations(30)
        .then(setConversations)
        .catch(err => console.error('[ChatWidget] getConversations failed:', err));
    }
  }, [showHistory]);

  const handleToggle = () => { setOpen(p => !p); setError(null); setPulse(false); };

  const handleModuleChange = (e) => {
    setModule(e.target.value);
    setConversationId(null);
    setMessages([]);
    localStorage.removeItem(STORAGE_KEY);
  };

  const handleNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setError(null);
    setHistoryError(null);
    setShowHistory(false);
    localStorage.removeItem(STORAGE_KEY);
  };

  const handleDeleteConversation = async (e, convId) => {
    e.stopPropagation();
    try {
      await deleteConversation(convId);
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (convId === conversationId) {
        setConversationId(null);
        setMessages([]);
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (err) {
      console.error('[ChatWidget] deleteConversation failed:', err);
    }
  };

  // Resume a past conversation from the history panel
  const handleLoadConversation = (conv) => {
    setConversationId(conv.id);
    setModule(conv.module || 'general');
    setMessages([]);
    setShowHistory(false);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ convId: conv.id, mod: conv.module || 'general' }));
    getHistory(conv.id)
      .then(history => { if (history.length > 0) setMessages(history); })
      .catch(err => {
        console.error('[ChatWidget] getHistory failed on resume:', err);
        setError('Could not load conversation. Please try again.');
      });
  };

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setError(null);
    setHistoryError(null);
    if (inputRef.current) inputRef.current.style.height = '24px';
    abortRef.current = false;

    const userMsg = { id: null, role: 'user', content: text };
    setMessages(prev => [...prev, userMsg]);

    const tempId = `streaming-${Date.now()}`;
    setStreamingId(tempId);
    setStreaming(true);
    setMessages(prev => [...prev, { id: tempId, role: 'assistant', content: '' }]);

    let convId = conversationId;
    if (!convId) {
      try {
        convId = await startConversation(module);
        setConversationId(convId);
      } catch (err) {
        console.error('[ChatWidget] startConversation failed:', err);
        setError('Could not start conversation. Please try again.');
        setStreaming(false);
        setMessages(prev => prev.filter(m => m.id !== tempId));
        return;
      }
    }

    let accum = '';
    await sendMessage({
      message: text,
      module,
      conversationId: convId,
      onStart: () => {},
      onToken: (chunk) => {
        if (abortRef.current) return;
        accum += chunk;
        setMessages(prev => prev.map(m => m.id === tempId ? { ...m, content: accum } : m));
      },
      onReplace: (content) => {
        accum = content;
        setMessages(prev => prev.map(m => m.id === tempId ? { ...m, content } : m));
      },
      onDone: ({ intent, flagged }) => {
        setStreaming(false);
        setStreamingId(null);
        setMessages(prev => prev.map(m =>
          m.id === tempId ? { ...m, id: `msg-${Date.now()}`, intent, flagged } : m
        ));
      },
      onError: (msg) => {
        setStreaming(false);
        setStreamingId(null);
        setMessages(prev => prev.filter(m => m.id !== tempId));
        setError(msg || 'Something went wrong. Please try again.');
      },
    });
  }, [input, streaming, conversationId, module]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const panelWidth  = expanded ? 480 : 380;
  const panelHeight = expanded ? '80vh' : '520px';

  return (
    <>
      {/* Floating chat button */}
      {!open && (
        <div className="fixed bottom-6 right-6 z-50">
          {pulse && (
            <span
              className="absolute inset-0 rounded-full animate-ping"
              style={{ background: 'linear-gradient(135deg, var(--brand-blue) 0%, #8B5CF6 100%)', opacity: 0.35 }}
            />
          )}
          <button
            onClick={handleToggle}
            className="relative w-14 h-14 rounded-full shadow-lg flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
            style={{ background: 'linear-gradient(135deg, var(--brand-blue) 0%, #8B5CF6 100%)' }}
            title="Ask ConnectX AI"
          >
            <MessageSquare size={24} color="#fff" />
            <span
              className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #ef4444 100%)' }}
            >
              <Sparkles size={10} color="#fff" />
            </span>
          </button>
        </div>
      )}

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-6 right-6 z-50 flex flex-col rounded-2xl overflow-hidden animate-slide-up"
          style={{
            width: panelWidth,
            height: panelHeight,
            boxShadow: '0 20px 60px rgba(0,0,0,0.18)',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-light)',
          }}
        >
          {/* Header */}
          <div
            className="flex items-center gap-3 px-4 py-3 flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, var(--brand-blue) 0%, #8B5CF6 100%)' }}
          >
            {showHistory ? (
              <button
                onClick={() => setShowHistory(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                title="Back to chat"
              >
                <ArrowLeft size={14} />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                <MessageSquare size={16} color="#fff" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-sm leading-tight">
                {showHistory ? 'Past Conversations' : 'ConnectX AI'}
              </p>
              <p className="text-white/70 text-xs leading-tight">
                {showHistory ? 'Click any to resume' : 'Always here to help'}
              </p>
            </div>
            {!showHistory && (
              <>
                <button
                  onClick={() => setExpanded(e => !e)}
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                  title={expanded ? 'Compact' : 'Expand'}
                >
                  {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
                <button
                  onClick={() => setShowHistory(true)}
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                  title="Past conversations"
                >
                  <History size={14} />
                </button>
                <button
                  onClick={handleNewChat}
                  className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                  title="New chat"
                >
                  <PenSquare size={14} />
                </button>
              </>
            )}
            <button
              onClick={handleToggle}
              className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
              title="Close"
            >
              <X size={14} />
            </button>
          </div>

          {/* History panel */}
          {showHistory ? (
            <div className="flex-1 overflow-y-auto" style={{ backgroundColor: 'var(--bg-page)' }}>
              {conversations.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-2 text-center px-6">
                  <History size={32} style={{ color: 'var(--text-muted)', opacity: 0.4 }} />
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No past conversations yet</p>
                </div>
              ) : (
                <div className="p-3 flex flex-col gap-1.5">
                  {conversations.map(conv => (
                    <div
                      key={conv.id}
                      className="group flex items-start gap-1 rounded-xl transition-colors"
                      style={{
                        backgroundColor: conv.id === conversationId ? 'rgba(0,180,216,0.08)' : 'var(--bg-card)',
                        border: conv.id === conversationId
                          ? '1px solid rgba(0,180,216,0.25)'
                          : '1px solid var(--border-light)',
                      }}
                    >
                      <button
                        onClick={() => handleLoadConversation(conv)}
                        className="flex-1 text-left px-3 py-2.5 flex flex-col gap-0.5 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-xs px-1.5 py-0.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: 'rgba(0,180,216,0.1)', color: 'var(--brand-blue)', fontWeight: 500 }}
                          >
                            {MODULE_LABELS[conv.module] || conv.module}
                          </span>
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {formatRelativeDate(conv.updated_at)}
                          </span>
                        </div>
                        <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-main)' }}>
                          {conv.title}
                        </p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {conv.turn_count} {conv.turn_count === 1 ? 'message' : 'messages'}
                        </p>
                      </button>
                      <button
                        onClick={(e) => handleDeleteConversation(e, conv.id)}
                        className="p-2 mt-1 mr-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                        style={{ color: 'var(--danger)' }}
                        title="Delete conversation"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Module selector */}
              <div
                className="px-4 py-2.5 flex items-center gap-2 flex-shrink-0"
                style={{ borderBottom: '1px solid var(--border-light)', backgroundColor: 'var(--bg-page)' }}
              >
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Context:</span>
                <select
                  value={module}
                  onChange={handleModuleChange}
                  disabled={streaming}
                  className="text-xs flex-1 rounded-lg px-2.5 py-1.5 outline-none transition-colors"
                  style={{
                    border: '1px solid var(--border-light)',
                    backgroundColor: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    cursor: streaming ? 'not-allowed' : 'pointer',
                  }}
                >
                  {MODULE_OPTIONS.filter(opt => !enabledModules || enabledModules.includes(opt.value)).map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-4 py-4" style={{ backgroundColor: 'var(--bg-page)' }}>
                {messages.length === 0 && (
                  <div className="flex flex-col items-center justify-center h-full text-center px-4 gap-4">
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center"
                      style={{ background: 'linear-gradient(135deg, rgba(0,180,216,0.1) 0%, rgba(139,92,246,0.1) 100%)' }}
                    >
                      <MessageSquare size={26} style={{ color: 'var(--brand-blue)' }} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text-main)' }}>ConnectX AI Assistant</p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{WELCOME}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 justify-center mt-2">
                      {['What labs are running?', 'Connector status?', 'Any unhealthy endpoints?', 'Open tickets?'].map(prompt => (
                        <button
                          key={prompt}
                          onClick={() => { setInput(prompt); inputRef.current?.focus(); }}
                          className="text-xs px-3 py-1.5 rounded-full transition-colors"
                          style={{ border: '1px solid var(--border-light)', backgroundColor: 'var(--bg-card)', color: 'var(--text-muted)' }}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((msg, idx) => (
                  <ChatMessage key={msg.id || idx} message={msg} isStreaming={msg.id === streamingId} />
                ))}

                {historyError && (
                  <div
                    className="mx-2 px-3 py-2 rounded-xl text-xs mb-2"
                    style={{ backgroundColor: 'rgba(245,158,11,0.1)', color: 'var(--warning)', border: '1px solid rgba(245,158,11,0.2)' }}
                  >
                    {historyError}
                  </div>
                )}

                {error && (
                  <div
                    className="mx-2 px-4 py-3 rounded-xl text-xs animate-fade-in"
                    style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid rgba(239,68,68,0.2)' }}
                  >
                    {error}
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input bar */}
              <div
                className="px-3 py-3 flex-shrink-0"
                style={{ borderTop: '1px solid var(--border-light)', backgroundColor: 'var(--bg-card)' }}
              >
                <div
                  className="flex items-end gap-2 rounded-xl px-3 py-2"
                  style={{ border: '1.5px solid var(--border-light)', backgroundColor: 'var(--bg-page)' }}
                >
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => {
                      setInput(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask anything about your platform…"
                    rows={1}
                    disabled={streaming}
                    className="flex-1 resize-none bg-transparent outline-none text-sm leading-relaxed"
                    style={{ color: 'var(--text-main)', maxHeight: 120, overflow: 'auto', height: '24px' }}
                  />
                  <button
                    onClick={handleSend}
                    disabled={!input.trim() || streaming}
                    className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all"
                    style={{
                      background: !input.trim() || streaming
                        ? 'var(--border-light)'
                        : 'linear-gradient(135deg, var(--brand-blue) 0%, #8B5CF6 100%)',
                      cursor: !input.trim() || streaming ? 'not-allowed' : 'pointer',
                    }}
                    title="Send (Enter)"
                  >
                    {streaming ? (
                      <div className="w-3 h-3 rounded-full border-2 animate-spin" style={{ borderColor: 'var(--brand-blue)', borderTopColor: 'transparent' }} />
                    ) : (
                      <Send size={14} color={!input.trim() ? 'var(--text-muted)' : '#fff'} />
                    )}
                  </button>
                </div>
                <p className="text-center text-xs mt-2" style={{ color: 'var(--text-muted)' }}>
                  Enter to send · Shift+Enter for new line
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};

export default ChatWidget;
