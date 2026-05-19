"""
Cache backend abstraction for the chat module.

Two implementations — same interface:
  InMemoryCache  : default, single-process, no dependencies
  RedisCache     : set REDIS_URL env var to activate automatically

Switching to Redis = zero code changes in callers.
"""
from __future__ import annotations

import json
import logging
import os
import time
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Interface
# ---------------------------------------------------------------------------

class CacheBackend(ABC):
    @abstractmethod
    def get(self, key: str) -> str | None:
        """Return cached value or None if missing / expired."""

    @abstractmethod
    def set(self, key: str, value: str, ttl: int) -> None:
        """Store value with TTL in seconds."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """Remove a key (e.g. on config change)."""

    # Convenience helpers — work for any backend
    def get_json(self, key: str) -> object | None:
        raw = self.get(key)
        return json.loads(raw) if raw is not None else None

    def set_json(self, key: str, value: object, ttl: int) -> None:
        self.set(key, json.dumps(value), ttl)


# ---------------------------------------------------------------------------
# In-memory implementation (current default)
# ---------------------------------------------------------------------------

class InMemoryCache(CacheBackend):
    """
    Per-process TTL cache backed by a plain dict.
    Thread-safe enough under CPython's GIL for chat workloads.
    Does NOT survive restarts and is NOT shared across workers.
    Replace with RedisCache when running multiple pods.
    """

    def __init__(self) -> None:
        self._store: dict[str, tuple[str, float]] = {}

    def get(self, key: str) -> str | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        value, expires_at = entry
        if time.time() > expires_at:
            del self._store[key]
            return None
        logger.debug(f"[cache.InMemory] HIT key={key} ttl_left={expires_at - time.time():.0f}s")
        return value

    def set(self, key: str, value: str, ttl: int) -> None:
        self._store[key] = (value, time.time() + ttl)
        logger.debug(f"[cache.InMemory] SET key={key} ttl={ttl}s chars={len(value)}")

    def delete(self, key: str) -> None:
        self._store.pop(key, None)
        logger.debug(f"[cache.InMemory] DEL key={key}")


# ---------------------------------------------------------------------------
# Redis implementation (activated by REDIS_URL env var)
# ---------------------------------------------------------------------------

class RedisCache(CacheBackend):
    """
    Redis-backed cache. Shared across all workers and pods.
    TTL is set on the Redis key itself — no client-side expiry logic.
    """

    def __init__(self, redis_url: str) -> None:
        import redis as redis_lib  # lazy import — not installed until needed
        self._client = redis_lib.from_url(redis_url, decode_responses=True)
        logger.info(f"[cache.Redis] connected to {redis_url}")

    def get(self, key: str) -> str | None:
        value = self._client.get(key)
        if value is not None:
            logger.debug(f"[cache.Redis] HIT key={key}")
        return value

    def set(self, key: str, value: str, ttl: int) -> None:
        self._client.setex(key, ttl, value)
        logger.debug(f"[cache.Redis] SET key={key} ttl={ttl}s")

    def delete(self, key: str) -> None:
        self._client.delete(key)
        logger.debug(f"[cache.Redis] DEL key={key}")


# ---------------------------------------------------------------------------
# Factory — reads env var, returns correct backend
# ---------------------------------------------------------------------------

_instance: CacheBackend | None = None


def get_cache() -> CacheBackend:
    """
    Returns the module-level cache singleton.
    Automatically selects Redis if REDIS_URL is set, otherwise in-memory.
    """
    global _instance
    if _instance is None:
        redis_url = os.getenv("REDIS_URL")
        if redis_url:
            try:
                _instance = RedisCache(redis_url)
                logger.info("[cache] backend=Redis")
            except Exception as exc:
                logger.error(f"[cache] Redis connection failed ({exc}) — falling back to InMemory")
                _instance = InMemoryCache()
        else:
            _instance = InMemoryCache()
            logger.info("[cache] backend=InMemory (set REDIS_URL to use Redis)")
    return _instance


# ---------------------------------------------------------------------------
# TTL constants — single source of truth for the whole chat module
# ---------------------------------------------------------------------------

TTL_CATALOG     = 1800   # 30 min — system/connector catalog sizes (rarely change)
TTL_MODULES     = 300    #  5 min — enabled_modules per tenant
TTL_MONITORING  = 300    #  5 min — CARE health stats
TTL_TESTING     = 600    # 10 min — AutoNXT test results
TTL_COUNTS      = 120    #  2 min — lab/connector/ticket counts
TTL_MEMBERSHIP  = 300    #  5 min — member count per tenant
