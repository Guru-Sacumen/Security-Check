import React from 'react';
import { ThumbsUp, ThumbsDown, Bot, User } from 'lucide-react';
import { submitFeedback } from './services/chatService';

const INTENT_LABELS = {
  lab_status:       'Lab',
  lab_action:       'Lab',
  connector_status: 'Integration',
  connector_help:   'Integration',
  monitoring:       'Monitoring',
  ai_testing:       'AI Testing',
  support:          'Support',
  general:          'General',
  escalate:         'Escalated',
};

const ChatMessage = ({ message, isStreaming = false }) => {
  const isAssistant = message.role === 'assistant';
  const [feedback, setFeedback] = React.useState(null);

  const handleFeedback = async (rating) => {
    if (feedback || !message.id || isStreaming) return;
    setFeedback(rating);
    try {
      await submitFeedback(message.id, rating);
    } catch {
      // Non-critical — don't show error for feedback failure
    }
  };

  if (!isAssistant) {
    return (
      <div className="flex justify-end mb-3 animate-fade-in">
        <div className="flex items-end gap-2 max-w-[80%]">
          <div
            className="px-4 py-2.5 rounded-2xl rounded-br-sm text-sm leading-relaxed"
            style={{
              background: 'linear-gradient(135deg, var(--brand-blue) 0%, #0284c7 100%)',
              color: '#fff',
            }}
          >
            {message.content}
          </div>
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--brand-blue)', opacity: 0.15 }}
          >
            <User size={14} style={{ color: 'var(--brand-blue)' }} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start mb-3 animate-fade-in">
      <div className="flex items-start gap-2 max-w-[88%]">
        {/* Bot avatar */}
        <div
          className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
          style={{ background: 'linear-gradient(135deg, var(--brand-blue) 0%, #8B5CF6 100%)' }}
        >
          <Bot size={14} color="#fff" />
        </div>

        <div className="flex flex-col gap-1">
          {/* Message bubble */}
          <div
            className="px-4 py-2.5 rounded-2xl rounded-tl-sm text-sm leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border-light)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {isStreaming && !message.content ? (
              <span className="flex gap-1 items-center py-0.5">
                <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--brand-blue)', animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--brand-blue)', animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full animate-bounce" style={{ backgroundColor: 'var(--brand-blue)', animationDelay: '300ms' }} />
              </span>
            ) : (
              <span style={{ whiteSpace: 'pre-wrap' }}>{message.content}</span>
            )}
            {isStreaming && message.content && (
              <span
                className="inline-block w-0.5 h-4 ml-0.5 animate-pulse align-text-bottom"
                style={{ backgroundColor: 'var(--brand-blue)' }}
              />
            )}
          </div>

          {/* Footer: intent badge + feedback */}
          {!isStreaming && message.id && (
            <div className="flex items-center gap-2 px-1">
              {message.intent && INTENT_LABELS[message.intent] && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'rgba(0,180,216,0.1)',
                    color: 'var(--brand-blue)',
                    fontWeight: 500,
                  }}
                >
                  {INTENT_LABELS[message.intent]}
                </span>
              )}
              {message.flagged && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--warning-bg)', color: 'var(--warning)' }}
                >
                  flagged
                </span>
              )}
              <div className="flex items-center gap-1 ml-auto">
                <button
                  onClick={() => handleFeedback(1)}
                  className="p-1 rounded transition-colors"
                  style={{
                    color: feedback === 1 ? 'var(--success)' : 'var(--text-muted)',
                    opacity: feedback !== null && feedback !== 1 ? 0.3 : 1,
                  }}
                  disabled={feedback !== null}
                  title="Helpful"
                >
                  <ThumbsUp size={12} />
                </button>
                <button
                  onClick={() => handleFeedback(-1)}
                  className="p-1 rounded transition-colors"
                  style={{
                    color: feedback === -1 ? 'var(--danger)' : 'var(--text-muted)',
                    opacity: feedback !== null && feedback !== -1 ? 0.3 : 1,
                  }}
                  disabled={feedback !== null}
                  title="Not helpful"
                >
                  <ThumbsDown size={12} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChatMessage;
