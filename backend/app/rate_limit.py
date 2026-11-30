from collections import defaultdict, deque
from collections.abc import Awaitable, Callable
import logging
import math
import threading
import time
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, Request, status

from app.config import get_settings

logger = logging.getLogger(__name__)
_REDIS_RETRY_COOLDOWN_SECONDS = 30.0
_ADMIT_SLIDING_WINDOW = """
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
if redis.call('ZCARD', key) >= tonumber(ARGV[3]) then
    local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
    return {0, math.max(1, math.ceil(tonumber(oldest[2]) + window - now))}
end
redis.call('ZADD', key, now, ARGV[4])
redis.call('EXPIRE', key, window + 5)
return {1, 0}
"""


class SlidingWindowRateLimiter:
    """Distributed Redis sliding-window rate limiter with automatic thread-safe in-memory fallback."""

    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._redis_url_cached = ""
        self._redis_client: Any = None
        self._redis_retry_after = 0.0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
            self._redis_retry_after = 0.0

    def _get_redis_client(self) -> Any | None:
        redis_url = (get_settings().REDIS_URL or "").strip()
        if not redis_url or time.monotonic() < self._redis_retry_after:
            return None

        with self._lock:
            if self._redis_client is not None and self._redis_url_cached == redis_url:
                return self._redis_client
            try:
                import redis  # noqa: PLC0415

                client = redis.Redis.from_url(
                    redis_url,
                    decode_responses=True,
                    socket_connect_timeout=0.5,
                    socket_timeout=0.5,
                )
                self._redis_client = client
                self._redis_url_cached = redis_url
                return client
            except Exception as exc:
                self._redis_retry_after = time.monotonic() + _REDIS_RETRY_COOLDOWN_SECONDS
                logger.warning("Redis unavailable for rate limiter, falling back to RAM window: %s", exc)
                return None

    def _check_redis(
        self,
        client: Any,
        bucket: str,
        client_ip: str,
        max_requests: int,
        window_seconds: int,
    ) -> tuple[bool, int]:
        now = time.time()
        redis_key = f"greentrip:rl:{bucket}:{client_ip}"
        # One Redis operation: concurrent workers cannot both admit the last slot.
        allowed, retry_after = client.eval(
            _ADMIT_SLIDING_WINDOW, 1, redis_key, now, window_seconds, max_requests, uuid4().hex,
        )
        return bool(int(allowed)), int(retry_after)

    def check(self, bucket: str, client_ip: str, max_requests: int, window_seconds: int) -> tuple[bool, int]:
        client = self._get_redis_client()
        if client is not None:
            try:
                return self._check_redis(client, bucket, client_ip, max_requests, window_seconds)
            except Exception as exc:
                self._redis_retry_after = time.monotonic() + _REDIS_RETRY_COOLDOWN_SECONDS
                logger.warning("Redis rate limiter failed, switching to RAM fallback: %s", exc)

        now = time.monotonic()
        cutoff = now - window_seconds
        key = (bucket, client_ip)
        with self._lock:
            timestamps = self._hits[key]
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if len(timestamps) >= max_requests:
                retry_after = max(1, math.ceil(timestamps[0] + window_seconds - now))
                return False, retry_after
            timestamps.append(now)
            return True, 0


rate_limiter = SlidingWindowRateLimiter()


def _extract_client_ip(request: Request) -> str:
    # Trusted proxy middleware sets request.client; raw forwarding headers are user input.
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(bucket: str, max_requests: int, window_seconds: int = 60) -> Callable[[Request], Awaitable[None]]:
    """Build a FastAPI dependency that enforces an IP-scoped sliding-window limit."""

    async def _enforce_rate_limit(request: Request) -> None:
        if not get_settings().RATE_LIMIT_ENABLED:
            return
        client_ip = _extract_client_ip(request)
        allowed, retry_after = rate_limiter.check(bucket, client_ip, max_requests, window_seconds)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
                headers={"Retry-After": str(retry_after)},
            )

    return _enforce_rate_limit


# Shared budget prevents bypassing the computation limit by switching route endpoints.
route_computation_limit = rate_limit("route_compute", max_requests=30, window_seconds=60)
