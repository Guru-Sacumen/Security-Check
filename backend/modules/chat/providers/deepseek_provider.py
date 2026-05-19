import logging
import os
from typing import Iterator
from openai import OpenAI
from .base import BaseLLMProvider

logger = logging.getLogger(__name__)


class DeepSeekProvider(BaseLLMProvider):
    """
    DeepSeek via OpenAI-compatible SDK.
    Used for development — free tier, no cost pressure.
    """

    def __init__(self) -> None:
        self.client = OpenAI(
            api_key=os.getenv("DEEPSEEK_API_KEY", ""),
            base_url="https://api.deepseek.com",
        )
        self._models = {
            "classify": os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
            "chat":     os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
            "evaluate": os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
        }

    def chat(
        self,
        messages: list[dict],
        stream: bool = True,
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> Iterator[str]:
        logger.debug(
            f"[DeepSeekProvider.chat] model={self.get_model_name('chat')} "
            f"messages={len(messages)} stream={stream} max_tokens={max_tokens}"
        )
        # Strip any cacheable/cache_control keys DeepSeek doesn't understand
        clean_messages = [
            {k: v for k, v in m.items() if k not in ("cacheable", "cache_control")}
            for m in messages
        ]
        response = self.client.chat.completions.create(
            model=self.get_model_name("chat"),
            messages=clean_messages,
            stream=stream,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        if stream:
            for chunk in response:
                delta = chunk.choices[0].delta.content
                if delta:
                    yield delta
        else:
            yield response.choices[0].message.content or ""

    def count_tokens(self, text: str) -> int:
        try:
            import tiktoken
            enc = tiktoken.encoding_for_model("gpt-4")
            return len(enc.encode(text))
        except Exception:
            # Rough fallback: ~4 chars per token
            return len(text) // 4

    def format_messages(self, messages: list[dict]) -> list[dict]:
        # Strip internal flags; DeepSeek uses plain OpenAI format
        return [
            {k: v for k, v in m.items() if k not in ("cacheable", "cache_control")}
            for m in messages
        ]

    def supports_caching(self) -> bool:
        return False

    def get_model_name(self, intent: str) -> str:
        return self._models.get(intent, self._models["chat"])
