import logging
import os
from pathlib import Path

from dotenv import load_dotenv

from .providers.base import BaseLLMProvider

logger = logging.getLogger(__name__)

# Load from project-root .env with override=True so .env always wins
# over stale shell exports. Walk up from this file to find the root .env.
def _load_env() -> None:
    here = Path(__file__).resolve()
    for parent in here.parents:
        env_file = parent / ".env"
        if env_file.exists():
            load_dotenv(dotenv_path=env_file, override=True)
            logger.info(f"[llm_provider] loaded env from {env_file}")
            break

_load_env()


def get_llm_provider() -> BaseLLMProvider:
    """
    Factory that reads LLM_PROVIDER env var and returns the configured provider.
    Defaults to 'deepseek' so development works without any extra config.

    To switch: set LLM_PROVIDER=claude in .env or environment.
    """
    from .providers.deepseek_provider import DeepSeekProvider
    from .providers.claude_provider import ClaudeProvider

    _providers = {
        "deepseek": DeepSeekProvider,
        "claude":   ClaudeProvider,
    }

    name = os.getenv("LLM_PROVIDER", "deepseek").lower()
    if name not in _providers:
        raise ValueError(
            f"Unknown LLM_PROVIDER '{name}'. Supported: {list(_providers.keys())}"
        )

    provider = _providers[name]()

    # Startup diagnostic — only confirms key is present, never logs any part of it
    if name == "deepseek":
        key = os.getenv("DEEPSEEK_API_KEY", "")
        key_status = "set" if len(key) > 10 else "MISSING"
        logger.info(f"[llm_provider] ► provider=DeepSeek  key={key_status}  model={provider.get_model_name('chat')}")
    elif name == "claude":
        key = os.getenv("ANTHROPIC_API_KEY", "")
        key_status = "set" if len(key) > 10 else "MISSING"
        logger.info(f"[llm_provider] ► provider=Claude  key={key_status}  model={provider.get_model_name('chat')}")

    return provider
