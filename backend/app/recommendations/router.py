"""FastAPI routes for content-based POI recommendations."""

from __future__ import annotations

import logging
from collections.abc import Generator

from fastapi import APIRouter, Depends, HTTPException, Response, status
from psycopg import Connection

from app.cache import poi_cache
from app.config import get_settings
from app.db.postgres import get_connection
from app.recommendations.schemas import RecommendationRequest, RecommendationResponse
from app.recommendations.service import (
    RecommendationSnapshotMismatch,
    get_poi_recommendations,
)


logger = logging.getLogger(__name__)

router = APIRouter()


def get_recommendation_connection() -> Generator[Connection | None, None, None]:
    """Provide and close a PostgreSQL connection for one request.

    If configuration or connection setup is unavailable, yield ``None`` so
    the repository can raise an explicit database-availability error.
    """
    try:
        connection = get_connection()
    except Exception:
        logger.exception("Could not open the recommendation database connection.")
        yield None
        return

    try:
        yield connection
    finally:
        connection.close()


def _lazy_connection() -> Connection | None:
    return None


@router.post(
    "/poi",
    response_model=RecommendationResponse,
    status_code=status.HTTP_200_OK,
    summary="Recommend POIs based on user interests",
)
def recommend_pois(
    request: RecommendationRequest,
    connection: Connection | None = Depends(_lazy_connection),
    response: Response = None,  # type: ignore[assignment]
) -> RecommendationResponse:
    """Return personalized, budget-filtered POI recommendations."""
    if response is not None:
        response.headers["Cache-Control"] = "no-store"

    settings = get_settings()
    cacheable = request.snapshot_id is None
    cache_key: str | None = None
    if cacheable:
        cache_key = poi_cache.build_pois_cache_key(
            "recommendations",
            request.model_dump(mode="json"),
        )
        cached_payload = poi_cache.get_json(cache_key)
        if cached_payload is not None:
            try:
                cached_model = RecommendationResponse.model_validate(cached_payload)
                if response is not None:
                    response.headers["X-Cache"] = "HIT"
                return cached_model
            except Exception:
                pass

    conn_gen: Generator[Connection | None, None, None] | None = None
    active_conn = connection
    if active_conn is None:
        conn_gen = get_recommendation_connection()
        active_conn = next(conn_gen, None)

    try:
        result = get_poi_recommendations(request, active_conn)
    except RecommendationSnapshotMismatch as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("Failed to rank POI recommendations.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to generate POI recommendations.",
        ) from exc
    finally:
        if conn_gen is not None:
            conn_gen.close()

    can_store = cacheable and cache_key is not None and (
        active_conn is not None or not settings.DATABASE_URL.strip()
    )
    if can_store and cache_key is not None:
        poi_cache.set_json(
            cache_key,
            result.model_dump(mode="json"),
            ttl_seconds=settings.POI_CACHE_TTL_SECONDS,
        )
        if response is not None:
            response.headers["X-Cache"] = "MISS"
    elif response is not None:
        response.headers["X-Cache"] = "BYPASS"

    return result
