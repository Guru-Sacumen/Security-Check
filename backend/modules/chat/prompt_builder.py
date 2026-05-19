"""
Prompt Builder — assembles the 4-part message array sent to the LLM:
  [1] System prompt   (static, mark cacheable for Claude)
  [2] Module context  (DB-fetched, mark cacheable for Claude)
  [3] History block   (rolling summary + last N verbatim turns)
  [4] User message    (current, never cached)

The provider's format_messages() applies cache_control only if it supports caching.
"""
from __future__ import annotations

import os
from .providers.base import BaseLLMProvider
from .evaluator import redact_pii

SUMMARY_THRESHOLD = int(os.getenv("CHAT_SUMMARY_THRESHOLD", "6"))
VERBATIM_KEEP = int(os.getenv("CHAT_HISTORY_TURNS", "4"))

SYSTEM_PROMPT = """You are the ConnectX support assistant. ConnectX is a cybersecurity integration \
platform that helps security teams manage lab environments, monitor API endpoints, \
run automated tests, and connect to security tools.

You receive anonymized data about the user's current state in the platform. \
Use ONLY this data to answer questions. Do not guess or make up values.

Rules:
1. Answer based only on the data provided below.
2. Be concise — 2-4 sentences for simple queries, bullet points for lists.
3. If the data doesn't contain what's needed, say so and suggest contacting support.
4. Never mention internal IDs, database references, or technical backend details.
5. If the user asks about security incidents — always escalate.
6. Provide actionable next steps when possible.
7. Tone: professional, direct, helpful."""


def build_messages(
    context: str,
    summary: str,
    recent_turns: list[dict],
    user_message: str,
    provider: BaseLLMProvider,
) -> list[dict]:
    """
    Assembles the 4-part message list for the LLM call.

    Args:
        context:       Anonymized module context (empty string for 'general')
        summary:       Rolling summary of old turns (empty if < SUMMARY_THRESHOLD turns)
        recent_turns:  Last VERBATIM_KEEP turns as [{"role": ..., "content": ...}]
        user_message:  The current user message
        provider:      Active LLM provider (controls whether cacheable flag is applied)

    Returns:
        messages list ready to pass to provider.chat()
    """
    cacheable = provider.supports_caching()

    messages: list[dict] = []

    # [1] System prompt — static, cache it
    messages.append({
        "role": "user",
        "content": SYSTEM_PROMPT,
        "cacheable": cacheable,
    })

    # [2] Module context — semi-static per session, cache it
    if context:
        messages.append({
            "role": "user",
            "content": f"<context>\n{context}\n</context>",
            "cacheable": cacheable,
        })

    # [3] Conversation history — rolling summary + recent verbatim
    history_parts: list[str] = []
    if summary:
        history_parts.append(f"[Previous conversation summary]\n{summary}")
    if recent_turns:
        history_parts.append("[Recent messages]")
        for turn in recent_turns:
            label = "User" if turn["role"] == "user" else "Assistant"
            history_parts.append(f"{label}: {turn['content']}")

    if history_parts:
        messages.append({
            "role": "user",
            "content": redact_pii("\n".join(history_parts)),
            "cacheable": False,   # Changes every turn
        })

    # [4] Current user message — never cached
    messages.append({"role": "user", "content": user_message})

    return provider.format_messages(messages)
