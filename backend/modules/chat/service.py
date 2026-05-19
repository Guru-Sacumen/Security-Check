"""
Chat Orchestrator — wires all components together.

Flow per message:
  1. Classify intent (LLM, fast model)
  2. Build module context (DB query, anonymized)
  3. Load conversation history (summary + recent verbatim turns)
  4. Build prompt messages
  5. Stream LLM response
  6. Grade response (Phase 1: PII only; Phase 3+: full grader)
  7. Persist user + assistant messages
  8. Return final response text (or fallback)
"""
from __future__ import annotations

import json
import logging
import os
import queue
import re
import threading
import time
import uuid
from datetime import datetime
from typing import Generator

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

CHAT_LLM_GRADER_ENABLED = os.getenv("CHAT_LLM_GRADER_ENABLED", "false").lower() == "true"
LLM_TIMEOUT_SECONDS = int(os.getenv("CHAT_LLM_TIMEOUT_SECONDS", "30"))
LLM_MAX_RETRIES = int(os.getenv("CHAT_LLM_MAX_RETRIES", "2"))

from models.chat import ChatConversation, ChatMessage, ChatFeedback
from .cache import get_cache, TTL_MODULES
from .context_builder import build_context
from .evaluator import grade_response, redact_pii
from .llm_provider import get_llm_provider
from .prompt_builder import SUMMARY_THRESHOLD, VERBATIM_KEEP, build_messages
from .providers.base import BaseLLMProvider

_cache = get_cache()

CHAT_ENABLED = os.getenv("CHAT_ENABLED", "true").lower() == "true"


def _stream_with_timeout(provider: BaseLLMProvider, messages: list, timeout: int) -> Generator:
    """
    Stream LLM chunks via a producer thread + queue.
    If no chunk arrives within `timeout` seconds, raises TimeoutError.
    Safer than signal.alarm() which only works on the main thread.
    """
    chunk_queue: queue.Queue = queue.Queue()

    def _producer():
        try:
            for chunk in provider.chat(messages, stream=True):
                chunk_queue.put(chunk)
            chunk_queue.put(None)  # sentinel — stream finished
        except Exception as exc:
            chunk_queue.put(exc)

    threading.Thread(target=_producer, daemon=True).start()

    while True:
        try:
            item = chunk_queue.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError(f"LLM did not respond within {timeout}s")
        if item is None:
            break
        if isinstance(item, Exception):
            raise item
        yield item

# Intent → module mapping (used to detect cross-module questions)
INTENT_MODULE_MAP = {
    "lab_status":       "lab-validation",
    "lab_action":       "lab-validation",
    "connector_status": "pre-built",
    "connector_help":   "pre-built",
    "monitoring":       "agentic-monitor",
    "ai_testing":       "automated-testing",
    "support":          "support",
    "general":          "general",
    "escalate":         "general",
}

INTENTS = list(INTENT_MODULE_MAP.keys())

_CLASSIFY_PROMPT = f"""Classify the user support message into one or more intents from the list below.
Return ONLY a JSON array — no explanation, no extra text.
Examples:
  ["lab_status"]
  ["connector_status", "support"]
  ["lab_status", "connector_status", "support"]

Rules:
- Include every intent that clearly applies to the message.
- Return at most 3 intents.
- If nothing fits, return ["general"].

Valid intents: {', '.join(INTENTS)}

Definitions:
- lab_status: questions about sandbox or lab status/availability
- lab_action: requests to start, stop, or request lab access
- connector_status: questions about whether a connector is active/working
- connector_help: how-to questions about connectors
- monitoring: endpoint health, CARE monitoring questions
- ai_testing: AutoNXT test results, test runs
- support: ticket creation, ticket status, escalation
- general: platform overview, doesn't fit other categories
- escalate: security incidents, billing, critical bugs

User message: {{message}}"""


class ChatService:
    """
    One instance per request. The LLM provider is resolved once at startup
    (module-level singleton via _get_provider()) so we don't re-read env vars
    on every request.
    """

    def __init__(self, db: Session, provider: BaseLLMProvider | None = None):
        self.db = db
        self.llm = provider or _get_provider()

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def handle_message(
        self,
        conversation_id: str,
        user_message: str,
        module: str,
        tenant_id: str,
        user_id: str,
        role: str,
        auth_token: str | None = None,
    ) -> Generator[str, None, None]:
        """
        Main entry point. Yields SSE-formatted data lines.
        The router wraps this in StreamingResponse.
        """
        logger.info(
            f"[service.handle_message] ► START "
            f"conv={conversation_id} module={module} tenant={tenant_id} user={user_id}"
        )

        if not CHAT_ENABLED:
            logger.warning("[service.handle_message] chat disabled via CHAT_ENABLED=false")
            yield _sse("error", {"message": "Chat is currently disabled."})
            return

        # 1. Classify intent(s) — returns a list, supports multi-topic questions
        logger.debug(f"[service.step1.classify] message='{user_message[:80]}...'")
        intents = self._classify_intent(user_message)
        primary_intent = intents[0]
        detected_modules = {INTENT_MODULE_MAP.get(i, "general") for i in intents} - {"general"}
        logger.info(f"[service.step1.classify] intents={intents} detected_modules={detected_modules} requested_module={module}")

        # 2. Build context — selected module first, then all detected modules that are enabled
        enabled_modules = self.get_enabled_modules(tenant_id)
        context_parts: list[str] = []

        primary_ctx = build_context(module, primary_intent, tenant_id, user_id, role, self.db, auth_token=auth_token)
        if primary_ctx:
            context_parts.append(primary_ctx)

        for dm in detected_modules:
            if dm == module:
                continue  # already fetched above
            if dm not in enabled_modules:
                logger.info(f"[service.step2.context] skipping {dm} — not enabled for tenant={tenant_id}")
                continue
            ctx = build_context(dm, primary_intent, tenant_id, user_id, role, self.db, auth_token=auth_token)
            if ctx:
                context_parts.append(ctx)
                logger.info(f"[service.step2.context] added context for module={dm}")

        context = "\n\n".join(context_parts)
        logger.debug(f"[service.step2.context] context_parts={len(context_parts)} context_length={len(context)} chars")

        # 3. Load history
        logger.debug(f"[service.step3.history] loading history for conv={conversation_id}")
        summary, recent_turns = self._load_history(conversation_id, tenant_id)
        logger.debug(f"[service.step3.history] summary={'yes' if summary else 'none'} recent_turns={len(recent_turns)}")

        # 4. Build messages
        messages = build_messages(
            context=context,
            summary=summary,
            recent_turns=recent_turns,
            user_message=user_message,
            provider=self.llm,
        )
        logger.debug(f"[service.step4.prompt] messages_count={len(messages)} provider={self.llm.__class__.__name__}")
        # Log the full assembled prompt so you can verify what the LLM sees
        try:
            _loggable = [
                {
                    "role": m.get("role"),
                    "content": (
                        m["content"] if isinstance(m.get("content"), str)
                        else [
                            {"type": p.get("type"), "text": p.get("text", "")[:300] + ("…" if len(p.get("text", "")) > 300 else "")}
                            for p in m["content"]
                            if isinstance(p, dict)
                        ]
                    ),
                }
                for m in messages
            ]
            logger.debug(
                f"[service.step4.prompt] FULL PROMPT SENT TO LLM:\n"
                + json.dumps(_loggable, indent=2, default=str)
            )
        except Exception:
            pass  # Never let logging crash the request

        # 4b. Pre-LLM PII scan — redact any PII that slipped through context/history building
        messages = _redact_messages(messages)
        logger.debug("[service.step4b.pii] pre-LLM PII redaction applied to prompt")

        # 5. Stream LLM response
        response_chunks: list[str] = []
        model_name = self.llm.get_model_name("chat")
        logger.info(f"[service.step5.llm] ── LLM CALL 1 (main response) ─────────────────")
        logger.info(f"[service.step5.llm] model={model_name} | stream=True | messages={len(messages)}")

        yield _sse("start", {"model": model_name})

        last_exc = None
        for attempt in range(1, LLM_MAX_RETRIES + 2):  # +2: attempts 1..N+1
            try:
                if attempt > 1:
                    logger.warning(f"[service.step5.llm] retry attempt={attempt} after: {last_exc}")
                    time.sleep(1.5 * (attempt - 1))  # 1.5s, 3s backoff
                    response_chunks.clear()
                for chunk in _stream_with_timeout(self.llm, messages, LLM_TIMEOUT_SECONDS):
                    response_chunks.append(chunk)
                    yield _sse("token", {"content": chunk})
                break  # success — exit retry loop
            except TimeoutError as exc:
                last_exc = exc
                logger.warning(f"[service.step5.llm] timeout on attempt={attempt} after {LLM_TIMEOUT_SECONDS}s")
            except Exception as exc:
                last_exc = exc
                logger.error(f"[service.step5.llm] error on attempt={attempt}: {exc}", exc_info=True)
        else:
            logger.error(f"[service.step5.llm] all {LLM_MAX_RETRIES + 1} attempts failed")
            yield _sse("error", {"message": "LLM error — please try again."})
            return

        full_response = "".join(response_chunks)
        logger.info(f"[service.step5.llm] ✓ response received chars={len(full_response)}")

        # 6. Grade — LLM grader enabled (second LLM call)
        grader_mode = "LLM grader (2nd API call)" if CHAT_LLM_GRADER_ENABLED else "PII regex only (no LLM call)"
        logger.info(f"[service.step6.grade] ── GRADER START [{grader_mode}] ──────────────")
        logger.info(f"[service.step6.grade] evaluating response: chars={len(full_response)}")
        grade = grade_response(
            user_message=user_message,
            context=context,
            response=full_response,
            provider=self.llm,
            run_llm_grader=CHAT_LLM_GRADER_ENABLED,
        )
        logger.info(
            f"[service.step6.grade] ── GRADER DONE ─────────────────────────────────────\n"
            f"  score={grade.score:.2f} | pii={grade.pii_detected} | "
            f"answers_question={grade.answers_question} | grounded={grade.grounded_in_data} | "
            f"blocked={grade.blocked} | flagged={grade.flag_for_review}"
        )

        final_text = grade.final_response

        # 7. Persist messages
        logger.debug("[service.step7.persist] saving messages to DB")
        self._save_messages(
            conversation_id=conversation_id,
            user_message=user_message,
            assistant_response=final_text,
            intent=",".join(intents),
            model_used=model_name,
            input_tokens=self.llm.count_tokens("\n".join(m.get("content", "") if isinstance(m.get("content"), str) else "" for m in messages)),
            output_tokens=self.llm.count_tokens(full_response),
            grader_score=grade.score,
            flagged=grade.flag_for_review,
        )
        self._increment_turn(conversation_id, tenant_id)
        logger.debug("[service.step7.persist] ✓ messages saved")

        # 8. If response was blocked, replace streamed tokens with fallback
        if grade.blocked:
            logger.warning(f"[service.step8.output] response BLOCKED — sending fallback")
            yield _sse("replace", {"content": final_text})

        logger.info(f"[service.handle_message] ◄ DONE conv={conversation_id} intents={intents}")
        yield _sse("done", {"intent": primary_intent, "flagged": grade.flag_for_review})

    def get_or_create_conversation(
        self,
        conversation_id: str | None,
        module: str,
        tenant_id: str,
        user_id: str,
    ) -> str:
        if conversation_id:
            conv = (
                self.db.query(ChatConversation)
                .filter(
                    ChatConversation.id == conversation_id,
                    ChatConversation.tenant_id == tenant_id,
                )
                .first()
            )
            if conv:
                return conv.id

        new_conv = ChatConversation(
            id=str(uuid.uuid4()),
            tenant_id=tenant_id,
            user_id=user_id,
            module=module,
            status="active",
            turn_count=0,
        )
        self.db.add(new_conv)
        self.db.commit()
        return new_conv.id

    def delete_conversation(self, conversation_id: str, tenant_id: str, user_id: str) -> bool:
        conv = (
            self.db.query(ChatConversation)
            .filter(
                ChatConversation.id == conversation_id,
                ChatConversation.tenant_id == tenant_id,
                ChatConversation.user_id == user_id,
            )
            .first()
        )
        if not conv:
            return False
        self.db.delete(conv)
        self.db.commit()
        return True

    def list_conversations(self, tenant_id: str, user_id: str, limit: int = 20) -> list[dict]:
        convs = (
            self.db.query(ChatConversation)
            .filter(
                ChatConversation.tenant_id == tenant_id,
                ChatConversation.user_id == user_id,
            )
            .order_by(ChatConversation.updated_at.desc())
            .limit(limit)
            .all()
        )
        result = []
        for conv in convs:
            first_msg = (
                self.db.query(ChatMessage)
                .filter(ChatMessage.conversation_id == conv.id, ChatMessage.role == "user")
                .order_by(ChatMessage.created_at.asc())
                .first()
            )
            title = (
                (first_msg.content[:60] + "…") if first_msg and len(first_msg.content) > 60
                else (first_msg.content if first_msg else "New conversation")
            )
            result.append({
                "id": conv.id,
                "title": title,
                "module": conv.module,
                "turn_count": conv.turn_count,
                "updated_at": conv.updated_at.isoformat() if conv.updated_at else None,
                "created_at": conv.created_at.isoformat() if conv.created_at else None,
            })
        return result

    def get_history(self, conversation_id: str, tenant_id: str, limit: int = 50) -> list[dict]:
        conv = (
            self.db.query(ChatConversation)
            .filter(
                ChatConversation.id == conversation_id,
                ChatConversation.tenant_id == tenant_id,
            )
            .first()
        )
        if not conv:
            return []
        messages = (
            self.db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.asc())
            .limit(limit)
            .all()
        )
        return [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "intent": m.intent,
                "created_at": m.created_at.isoformat() if m.created_at else None,
                "flagged": m.flagged,
            }
            for m in messages
        ]

    def get_enabled_modules(self, tenant_id: str) -> list[str]:
        """Returns the list of chat module keys enabled for this tenant (cached per tenant)."""
        cache_key = f"enabled_modules:{tenant_id}"
        cached = _cache.get_json(cache_key)
        if cached is not None:
            return cached

        from models import TenantModuleVisibility
        from .context_builder import CONTEXT_BUILDERS
        visibility = (
            self.db.query(TenantModuleVisibility)
            .filter(TenantModuleVisibility.tenant_id == tenant_id)
            .first()
        )
        always_on = ["general"]
        if not visibility:
            result = always_on + list(CONTEXT_BUILDERS.keys())
        else:
            enabled = [m for m in (visibility.visible_modules or []) if m in CONTEXT_BUILDERS]
            result = always_on + enabled

        _cache.set_json(cache_key, result, TTL_MODULES)
        return result

    def save_feedback(self, message_id: str, tenant_id: str, rating: int) -> None:
        fb = ChatFeedback(
            id=str(uuid.uuid4()),
            message_id=message_id,
            tenant_id=tenant_id,
            rating=rating,
        )
        self.db.add(fb)
        self.db.commit()

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _classify_intent(self, message: str) -> list[str]:
        prompt = _CLASSIFY_PROMPT.format(message=message)
        try:
            chunks = list(self.llm.chat(
                messages=[{"role": "user", "content": prompt}],
                stream=False,
                temperature=0.0,
                max_tokens=60,
            ))
            raw = "".join(chunks).strip()
            # Parse JSON array from response
            match = re.search(r'\[.*?\]', raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group())
                valid = [i.strip().lower() for i in parsed if i.strip().lower() in INTENTS]
                if valid:
                    logger.debug(f"[_classify_intent] intents={valid}")
                    return valid
            # Fallback: try treating response as a single intent
            single = raw.strip().lower().strip('"').strip("'")
            if single in INTENTS:
                return [single]
            logger.warning(f"[_classify_intent] unparseable '{raw}' → fallback to ['general']")
            return ["general"]
        except Exception as exc:
            logger.error(f"[_classify_intent] failed: {exc}", exc_info=True)
            return ["general"]

    def _load_history(self, conversation_id: str, tenant_id: str) -> tuple[str, list[dict]]:  # noqa: C901
        """Returns (summary_text, recent_verbatim_turns)."""
        conv = self.db.query(ChatConversation).filter(
            ChatConversation.id == conversation_id,
            ChatConversation.tenant_id == tenant_id,
        ).first()
        if not conv:
            return "", []

        if conv.turn_count < SUMMARY_THRESHOLD:
            messages = (
                self.db.query(ChatMessage)
                .filter(ChatMessage.conversation_id == conversation_id)
                .order_by(ChatMessage.created_at.asc())
                .all()
            )
            return "", [{"role": m.role, "content": m.content} for m in messages]

        # Need summarization — find unsummarized turns (excluding the last VERBATIM_KEEP)
        all_msgs = (
            self.db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.asc())
            .all()
        )
        if len(all_msgs) <= VERBATIM_KEEP:
            return conv.summary or "", [{"role": m.role, "content": m.content} for m in all_msgs]

        to_summarize = [m for m in all_msgs[:-VERBATIM_KEEP] if not m.is_summarized]
        if to_summarize:
            logger.info(f"[_load_history] summarising {len(to_summarize)} turns for conv={conversation_id}")
            turns_text = "\n".join(
                f"{'User' if m.role == 'user' else 'Assistant'}: {redact_pii(m.content)}"
                for m in to_summarize
            )
            new_summary = self._summarize(conv.summary or "", turns_text)
            conv.summary = new_summary
            for m in to_summarize:
                m.is_summarized = True
            self.db.commit()
            logger.debug(f"[_load_history] summary updated ({len(new_summary)} chars)")

        recent = all_msgs[-VERBATIM_KEEP:]
        return conv.summary or "", [{"role": m.role, "content": m.content} for m in recent]

    def _summarize(self, existing: str, new_turns: str) -> str:
        prompt = f"""Summarise this support chat conversation concisely (max 80 words).

Existing summary: {existing or 'None'}

New turns:
{new_turns}

Preserve: what the user was trying to do, problems identified, what was resolved vs still open.
Do NOT include names, IDs, or email addresses."""
        try:
            chunks = list(self.llm.chat(
                messages=[{"role": "user", "content": prompt}],
                stream=False,
                temperature=0.3,
                max_tokens=150,
            ))
            return "".join(chunks).strip()
        except Exception:
            return existing

    def _save_messages(
        self,
        conversation_id: str,
        user_message: str,
        assistant_response: str,
        intent: str,
        model_used: str,
        input_tokens: int,
        output_tokens: int,
        grader_score: float,
        flagged: bool,
    ) -> None:
        user_msg = ChatMessage(
            id=str(uuid.uuid4()),
            conversation_id=conversation_id,
            role="user",
            content=user_message,
        )
        asst_msg = ChatMessage(
            id=str(uuid.uuid4()),
            conversation_id=conversation_id,
            role="assistant",
            content=assistant_response,
            intent=intent,
            model_used=model_used,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            grader_score=round(grader_score, 2),
            flagged=flagged,
        )
        self.db.add_all([user_msg, asst_msg])
        self.db.commit()

    def _increment_turn(self, conversation_id: str, tenant_id: str) -> None:
        conv = self.db.query(ChatConversation).filter(
            ChatConversation.id == conversation_id,
            ChatConversation.tenant_id == tenant_id,
        ).first()
        if conv:
            conv.turn_count = (conv.turn_count or 0) + 1
            conv.updated_at = datetime.utcnow()
            self.db.commit()


# ------------------------------------------------------------------
# Module-level provider singleton (avoid re-reading env on every request)
# ------------------------------------------------------------------
_provider_instance: BaseLLMProvider | None = None


def _get_provider() -> BaseLLMProvider:
    global _provider_instance
    if _provider_instance is None:
        _provider_instance = get_llm_provider()
    return _provider_instance


# ------------------------------------------------------------------
# SSE helpers
# ------------------------------------------------------------------

def _sse(event_type: str, data: dict) -> str:
    payload = json.dumps({"type": event_type, **data})
    return f"data: {payload}\n\n"


# ------------------------------------------------------------------
# Pre-LLM PII redaction
# ------------------------------------------------------------------

def _redact_messages(messages: list[dict]) -> list[dict]:
    """
    Walk every message in the assembled prompt and redact PII from text content.
    Handles both plain string content and Claude-style content block lists.
    The system prompt itself is never touched (it contains no user data).
    """
    result = []
    for msg in messages:
        content = msg.get("content")
        if isinstance(content, str):
            msg = {**msg, "content": redact_pii(content)}
        elif isinstance(content, list):
            cleaned = []
            for block in content:
                if isinstance(block, dict) and block.get("type") == "text":
                    cleaned.append({**block, "text": redact_pii(block.get("text", ""))})
                else:
                    cleaned.append(block)
            msg = {**msg, "content": cleaned}
        result.append(msg)
    return result
