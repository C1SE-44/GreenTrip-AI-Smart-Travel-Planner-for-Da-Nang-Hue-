"""Shared Gemini HTTP POST helper with ordered model fallback on overload/timeout."""
from __future__ import annotations

from collections.abc import Callable
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

GEMINI_FALLBACK_MODELS: tuple[str, ...] = ("gemini-3.6-flash", "gemini-3.5-flash-lite")
_RETRYABLE_STATUS_CODES: frozenset[int] = frozenset({404, 429, 500, 502, 503, 504})


def build_gemini_candidate_models(primary_model: str | None) -> list[str]:
    """Return ordered unique Gemini model IDs: primary -> 3.6-flash -> 3.5-flash-lite."""
    candidates: list[str] = []
    for model in (primary_model or "gemini-3.8-flash", *GEMINI_FALLBACK_MODELS):
        cleaned = (model or "").strip()
        if cleaned and cleaned not in candidates:
            candidates.append(cleaned)
    return candidates


def post_gemini_with_fallback(
    *,
    primary_model: str | None,
    api_key: str,
    payload: dict[str, Any],
    timeout: float,
    post_fn: Callable[..., httpx.Response],
) -> httpx.Response | None:
    """POST to Gemini generateContent across candidate models on timeout or overload."""
    candidates = build_gemini_candidate_models(primary_model)
    last_resp: httpx.Response | None = None
    for idx, model_name in enumerate(candidates):
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_name}:generateContent?key={api_key}"
        )
        try:
            resp = post_fn(url, json=payload, timeout=timeout)
        except httpx.TimeoutException as exc:
            logger.warning("Gemini model %s timed out (%s), trying next fallback", model_name, exc)
            continue
        last_resp = resp
        if resp.status_code == 200:
            return resp
        if resp.status_code in _RETRYABLE_STATUS_CODES and idx < len(candidates) - 1:
            logger.warning("Gemini model %s returned HTTP %s, trying next fallback", model_name, resp.status_code)
            continue
        return resp
    return last_resp
