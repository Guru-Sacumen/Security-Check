from abc import ABC, abstractmethod
from typing import Iterator


class BaseLLMProvider(ABC):
    """Sync abstract base for all LLM providers. No file outside providers/ imports the SDK directly."""

    @abstractmethod
    def chat(
        self,
        messages: list[dict],
        stream: bool = True,
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> Iterator[str]:
        """Yield response text chunks. When stream=False yields a single full string."""
        pass

    @abstractmethod
    def count_tokens(self, text: str) -> int:
        """Approximate token count for budget checks."""
        pass

    @abstractmethod
    def format_messages(self, messages: list[dict]) -> list[dict]:
        """Apply provider-specific transformations (e.g. cache_control for Claude)."""
        pass

    @abstractmethod
    def supports_caching(self) -> bool:
        """True only for Claude — controls whether PromptBuilder marks blocks cacheable."""
        pass

    @abstractmethod
    def get_model_name(self, intent: str) -> str:
        """Return model identifier for 'classify', 'chat', or 'evaluate'."""
        pass
