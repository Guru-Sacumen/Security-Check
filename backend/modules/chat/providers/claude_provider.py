import logging
import os
from typing import Iterator
from anthropic import Anthropic
from .base import BaseLLMProvider

logger = logging.getLogger(__name__)


class ClaudeProvider(BaseLLMProvider):
    """
    Anthropic Claude via the official SDK.
    Used for production — prompt caching, 99.9% SLA, superior quality.
    """

    def __init__(self) -> None:
        self.client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY", ""))
        self._models = {
            "classify": os.getenv("ANTHROPIC_MODEL_FAST", "claude-haiku-4-5-20251001"),
            "chat":     os.getenv("ANTHROPIC_MODEL_PRIMARY", "claude-sonnet-4-6"),
            "evaluate": os.getenv("ANTHROPIC_MODEL_FAST", "claude-haiku-4-5-20251001"),
        }

    def chat(
        self,
        messages: list[dict],
        stream: bool = True,
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> Iterator[str]:
        formatted = self.format_messages(messages)

        # Claude requires system message as a separate param
        system_content = None
        user_messages = []
        for m in formatted:
            if m.get("role") == "system":
                system_content = m.get("content", "")
            else:
                user_messages.append({k: v for k, v in m.items() if k != "cacheable"})

        create_kwargs = dict(
            model=self.get_model_name("chat"),
            messages=user_messages,
            max_tokens=max_tokens,
            temperature=temperature,
        )
        if system_content:
            create_kwargs["system"] = system_content

        logger.debug(
            f"[ClaudeProvider.chat] model={self.get_model_name('chat')} "
            f"messages={len(user_messages)} stream={stream} has_system={bool(system_content)}"
        )

        if stream:
            with self.client.messages.stream(**create_kwargs) as s:
                for text in s.text_stream:
                    yield text
        else:
            response = self.client.messages.create(**create_kwargs)
            yield response.content[0].text

    def count_tokens(self, text: str) -> int:
        # Rough estimate: Anthropic doesn't expose a public sync token counter per string
        # Use ~4 chars/token as a safe approximation
        return max(1, len(text) // 4)

    def format_messages(self, messages: list[dict]) -> list[dict]:
        """Attach cache_control to messages flagged as cacheable."""
        result = []
        for m in messages:
            msg = {k: v for k, v in m.items() if k != "cacheable"}
            if m.get("cacheable") and isinstance(msg.get("content"), str):
                # Claude SDK accepts content as a list of blocks for cache_control
                msg["content"] = [
                    {
                        "type": "text",
                        "text": msg["content"],
                        "cache_control": {"type": "ephemeral"},
                    }
                ]
            result.append(msg)
        return result

    def supports_caching(self) -> bool:
        return True

    def get_model_name(self, intent: str) -> str:
        return self._models.get(intent, self._models["chat"])
