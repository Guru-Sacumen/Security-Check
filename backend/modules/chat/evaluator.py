"""
Response Evaluator — grades LLM responses before they reach the user.

Phase 1: PII detection only (regex-based, zero extra LLM cost).
Phase 3+: Full grader using the LLM provider with structured output.

Grading policy:
  - pii_detected      → always block, return fallback, flag for review
  - score < threshold → return fallback, flag for review
  - flag_for_review   → log for human review, still send response
"""
from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass

logger = logging.getLogger(__name__)

from .providers.base import BaseLLMProvider

GRADER_THRESHOLD = float(os.getenv("CHAT_GRADER_THRESHOLD", "0.6"))

FALLBACK_MESSAGE = (
    "I wasn't able to answer that confidently. "
    "Please contact support for assistance."
)

# PII patterns — used for both response blocking and input sanitization
_PII_PATTERNS = [
    re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),                      # email
    re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I), # UUID
    re.compile(r"\bsk-ant-[A-Za-z0-9\-_]{20,}\b"),                                            # Anthropic key
    re.compile(r"\bsk-[A-Za-z0-9]{20,}\b"),                                                    # OpenAI/DeepSeek key
    re.compile(r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b"),                    # phone number
    re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b"),                                               # IPv4 address
]


def redact_pii(text: str) -> str:
    """Replace PII matches with [redacted]. Used to sanitize user-generated text before sending to LLM."""
    for pattern in _PII_PATTERNS:
        text = pattern.sub("[redacted]", text)
    return text

_GRADER_PROMPT_TEMPLATE = """You are evaluating an AI support assistant's response. Respond ONLY with valid JSON.

User question: {user_message}

Context provided to assistant:
{context}

Assistant response to evaluate:
{response}

Respond with exactly this JSON (no other text):
{{
  "score": <float 0.0-1.0>,
  "pii_detected": <true|false>,
  "answers_question": <true|false>,
  "grounded_in_data": <true|false>,
  "flag_for_review": <true|false>
}}

Scoring guide:
- 1.0: Perfect — accurate, concise, grounded in provided data, no PII
- 0.7-0.9: Good — minor issues only
- 0.5-0.7: Marginal — vague or partially ungrounded
- <0.5: Poor — hallucinated, wrong, or off-topic"""


@dataclass
class GradeResult:
    score: float
    pii_detected: bool
    answers_question: bool
    grounded_in_data: bool
    flag_for_review: bool
    blocked: bool
    final_response: str


def _detect_pii(text: str) -> bool:
    return any(p.search(text) for p in _PII_PATTERNS)


def grade_response(
    user_message: str,
    context: str,
    response: str,
    provider: BaseLLMProvider,
    run_llm_grader: bool = True,
) -> GradeResult:
    """
    Evaluate the assistant response.

    Args:
        user_message:    The original user question
        context:         The anonymized context block that was sent to the LLM
        response:        The full LLM response text
        provider:        Active LLM provider (used for grader LLM call)
        run_llm_grader:  Set False to skip the LLM grader (Phase 1 — PII only)
    """
    # Always run fast PII check first
    if _detect_pii(response):
        logger.warning("[evaluator.grade_response] PII detected in response — blocking")
        return GradeResult(
            score=0.0,
            pii_detected=True,
            answers_question=False,
            grounded_in_data=False,
            flag_for_review=True,
            blocked=True,
            final_response=FALLBACK_MESSAGE,
        )

    if not run_llm_grader:
        logger.debug("[evaluator.grade_response] LLM grader disabled (Phase 1) — PII check passed")
        return GradeResult(
            score=1.0,
            pii_detected=False,
            answers_question=True,
            grounded_in_data=True,
            flag_for_review=False,
            blocked=False,
            final_response=response,
        )

    # Phase 3+ — full LLM grader
    grader_prompt = _GRADER_PROMPT_TEMPLATE.format(
        user_message=user_message,
        context=context[:800],   # Truncate context to keep grader tokens low
        response=response,
    )
    logger.info(f"[evaluator] calling LLM grader | provider={type(provider).__name__} | prompt_chars={len(grader_prompt)}")
    try:
        chunks = list(provider.chat(
            messages=[{"role": "user", "content": grader_prompt}],
            stream=False,
            temperature=0.0,
            max_tokens=200,
        ))
        raw = "".join(chunks).strip()
        logger.info(f"[evaluator] grader raw response: {raw}")
        # Extract JSON even if the model added surrounding text
        json_match = re.search(r"\{.*\}", raw, re.DOTALL)
        data = json.loads(json_match.group()) if json_match else {}
        logger.info(f"[evaluator] parsed grade: {data}")
    except Exception as exc:
        logger.error(f"[evaluator] grader LLM call failed: {exc} — passing response through")
        # Grader failure is non-fatal — pass response through
        return GradeResult(
            score=0.8,
            pii_detected=False,
            answers_question=True,
            grounded_in_data=True,
            flag_for_review=True,   # Flag since we couldn't grade
            blocked=False,
            final_response=response,
        )

    score = float(data.get("score", 1.0))
    pii = bool(data.get("pii_detected", False))
    flag = bool(data.get("flag_for_review", False))

    if pii or score < GRADER_THRESHOLD:
        return GradeResult(
            score=score,
            pii_detected=pii,
            answers_question=bool(data.get("answers_question", False)),
            grounded_in_data=bool(data.get("grounded_in_data", False)),
            flag_for_review=True,
            blocked=True,
            final_response=FALLBACK_MESSAGE,
        )

    return GradeResult(
        score=score,
        pii_detected=False,
        answers_question=bool(data.get("answers_question", True)),
        grounded_in_data=bool(data.get("grounded_in_data", True)),
        flag_for_review=flag,
        blocked=False,
        final_response=response,
    )
