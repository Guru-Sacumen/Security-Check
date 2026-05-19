"""
Rate limiter for authentication endpoints.

PURPOSE: Prevent brute force attacks on auth endpoints by limiting request rate
CHANGE: Lightweight in-memory rate limiting implementation without slowapi.

Security Features:
- IP-based rate limiting for auth entry points
- Account-targeted email-based throttling for login and forgot-password
- Header feedback for retry-after and remaining attempts
"""

import os
import threading
import time
from collections import defaultdict, deque
from typing import Optional

from fastapi import HTTPException, Request, status

_lock = threading.Lock()
_request_buckets: dict[str, deque[float]] = defaultdict(deque)


def _get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()

    if request.client and request.client.host:
        return request.client.host

    return "unknown"


def _cleanup_bucket(bucket: deque[float], window_seconds: int, now: float) -> None:
    expiration = now - window_seconds
    while bucket and bucket[0] <= expiration:
        bucket.popleft()


def _record_request(key: str, limit: int, window_seconds: int) -> tuple[int, int]:
    now = time.time()
    bucket = _request_buckets[key]
    _cleanup_bucket(bucket, window_seconds, now)

    if len(bucket) >= limit:
        retry_after = max(1, int(window_seconds - (now - bucket[0])))
        return retry_after, 0

    bucket.append(now)
    remaining = limit - len(bucket)
    return 0, remaining


def auth_rate_limit(
    request: Request,
    route_name: str,
    identifier: Optional[str] = None,
) -> None:
    """Enforce rate limits on auth endpoints."""
    rate_limits = {
        "login": [
            ("ip", int(os.getenv("AUTH_RATE_LIMIT_LOGIN_PER_IP", "10")), 60),
            ("identifier", int(os.getenv("AUTH_RATE_LIMIT_LOGIN_PER_IDENTIFIER", "5")), 900),
        ],
        "forgot-password": [
            ("ip", int(os.getenv("AUTH_RATE_LIMIT_FORGOT_PER_IP", "8")), 60),
            ("identifier", int(os.getenv("AUTH_RATE_LIMIT_FORGOT_PER_IDENTIFIER", "3")), 900),
        ],
        "reset-password": [
            ("ip", int(os.getenv("AUTH_RATE_LIMIT_RESET_PER_IP", "6")), 300),
        ],
        "token": [
            ("ip", int(os.getenv("AUTH_RATE_LIMIT_TOKEN_PER_IP", "10")), 60),
            ("identifier", int(os.getenv("AUTH_RATE_LIMIT_TOKEN_PER_IDENTIFIER", "5")), 900),
        ],
    }

    if route_name not in rate_limits:
        return

    client_ip = _get_client_ip(request)
    for bucket_type, limit, window_seconds in rate_limits[route_name]:
        if bucket_type == "ip":
            key = f"{route_name}:ip:{client_ip}"
        elif bucket_type == "identifier" and identifier:
            key = f"{route_name}:id:{identifier.strip().lower()}"
        else:
            continue

        with _lock:
            retry_after, remaining = _record_request(key, limit, window_seconds)

        if retry_after > 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    "Too many authentication attempts. Please try again later."
                ),
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": str(remaining),
                },
            )


def public_rate_limit(
    request: Request,
    route_name: str,
) -> None:
    """Enforce rate limits on public endpoints."""
    rate_limits = {
        "public-stats": [("ip", 60, 60)],
        "access-requests": [("ip", 10, 60)],
        "credential-link": [("ip", 20, 60)],
    }

    if route_name not in rate_limits:
        return

    client_ip = _get_client_ip(request)
    for bucket_type, limit, window_seconds in rate_limits[route_name]:
        if bucket_type == "ip":
            key = f"{route_name}:ip:{client_ip}"
        else:
            continue

        with _lock:
            retry_after, remaining = _record_request(key, limit, window_seconds)

        if retry_after > 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": str(remaining),
                },
            )
