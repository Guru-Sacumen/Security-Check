import apiClient from '../../../common/services/apiClient';

const MODULE_ROUTE_MAP = {
  '/lab':         'lab-validation',
  '/integration': 'pre-built',
  '/monitoring':  'agentic-monitor',
  '/testing':     'automated-testing',
  '/support':     'support',
  '/overview':    'general',
};

/**
 * Infer the default chat module from the current browser route.
 * Falls back to 'general'.
 */
export function inferModuleFromRoute(pathname) {
  for (const [route, module] of Object.entries(MODULE_ROUTE_MAP)) {
    if (pathname.startsWith(route)) return module;
  }
  return 'general';
}

/**
 * Fetch the list of chat module keys enabled for the current tenant.
 */
export async function getEnabledModules() {
  try {
    const res = await apiClient.get('/chat/modules');
    return res.data.modules || [];
  } catch {
    return ['general']; // fallback: always show at least general
  }
}

/**
 * Fetch recent conversations for the current user.
 */
export async function deleteConversation(conversationId) {
  await apiClient.delete(`/chat/conversations/${conversationId}`);
}

export async function getConversations(limit = 20) {
  try {
    const res = await apiClient.get('/chat/conversations', { params: { limit } });
    return res.data.conversations || [];
  } catch (err) {
    console.error('[chatService] getConversations failed:', err?.response?.status, err?.response?.data || err?.message);
    return [];
  }
}

/**
 * Start a new conversation or reuse an existing one.
 */
export async function startConversation(module) {
  const res = await apiClient.post(`/chat/conversation?module=${module}`);
  return res.data.conversation_id;
}

/**
 * Fetch conversation history.
 */
export async function getHistory(conversationId, limit = 50) {
  const res = await apiClient.get(`/chat/history/${conversationId}`, { params: { limit } });
  return res.data.messages || [];
}

/**
 * Submit thumbs feedback.
 * @param {string} messageId
 * @param {1|-1} rating
 */
export async function submitFeedback(messageId, rating) {
  await apiClient.post('/chat/feedback', { message_id: messageId, rating });
}

/**
 * Send a message and handle the SSE stream.
 *
 * Calls onToken(chunk) for each streamed token.
 * Calls onDone({ intent, flagged }) when stream ends.
 * Calls onError(message) on failure.
 * Calls onReplace(text) if the response was blocked and replaced.
 * Calls onStart({ model }) when the LLM starts responding.
 *
 * Returns { conversationId } so the caller can persist it.
 */
export async function sendMessage({
  message,
  module,
  conversationId,
  onStart,
  onToken,
  onReplace,
  onDone,
  onError,
}) {
  // We use fetch directly for SSE with POST (EventSource only supports GET)
  const baseUrl = apiClient.buildUrl('/chat/message');
  const token = localStorage.getItem('connectx_token');

  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, module, conversation_id: conversationId }),
  });

  if (!response.ok) {
    const text = await response.text();
    onError?.(`Request failed: ${response.status} ${text}`);
    return { conversationId };
  }

  // Extract conversation_id from response headers if backend sets it,
  // otherwise keep the one passed in.
  let resolvedConvId = conversationId;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE: events separated by \n\n, each line starts with "data: "
    const events = buffer.split('\n\n');
    buffer = events.pop(); // last chunk might be incomplete

    for (const event of events) {
      const line = event.trim();
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (raw === '[DONE]') break;

      try {
        const payload = JSON.parse(raw);
        switch (payload.type) {
          case 'start':
            onStart?.({ model: payload.model });
            break;
          case 'token':
            onToken?.(payload.content);
            break;
          case 'replace':
            onReplace?.(payload.content);
            break;
          case 'done':
            onDone?.({ intent: payload.intent, flagged: payload.flagged });
            break;
          case 'error':
            onError?.(payload.message);
            break;
          default:
            break;
        }
      } catch {
        // Ignore malformed SSE lines
      }
    }
  }

  return { conversationId: resolvedConvId };
}
