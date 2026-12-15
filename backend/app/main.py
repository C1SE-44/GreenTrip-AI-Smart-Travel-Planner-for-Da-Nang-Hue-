from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
import logging
import re
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response

from app.config import Settings, get_settings
from app.db import neo4j
from app.readiness import readiness_checks
from app.admin.router import router as admin_router
from app.accommodations.router import router as accommodations_router
from app.auth.router import router as auth_router
from app.assistant.router import router as assistant_router
from app.assistant.bootstrap import initialize_private_stores
from app.assistant.workspaces import router as workspaces_router
from app.community_green.router import router as community_green_router
from app.pois.router import router as pois_router
from app.trips.router import router as trips_router
from app.trips.my_trips_router import router as my_trips_router
from app.recommendations.router import router as recommendations_router
from app.saved_places.router import router as saved_places_router
from app.itineraries.router import router as itineraries_router
from app.transport.router import router as transport_router

logger = logging.getLogger(__name__)

_SAFE_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")

SECURITY_RESPONSE_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
}


def _resolve_request_id(header_value: str | None) -> str:
    candidate = (header_value or "").strip()
    if candidate and _SAFE_REQUEST_ID_RE.fullmatch(candidate):
        return candidate
    return uuid4().hex


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    try:
        initialize_private_stores(get_settings())
        yield
    finally:
        neo4j.close_driver()


app = FastAPI(title="GreenTrip AI API", lifespan=lifespan)


def configure_cors(target: FastAPI, settings: Settings) -> None:
    target.add_middleware(
        CORSMiddleware, allow_origins=settings.cors_allowed_origins, allow_credentials=True,
        allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "Accept", "X-Request-ID", "X-Idempotency-Key"],
        expose_headers=["X-Cache", "Retry-After", "X-Request-ID"],
    )


def configure_security_and_error_hygiene(target: FastAPI) -> None:
    @target.middleware("http")
    async def attach_request_id_and_security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = _resolve_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers.setdefault("X-Request-ID", request_id)
        for header_name, header_value in SECURITY_RESPONSE_HEADERS.items():
            response.headers.setdefault(header_name, header_value)
        return response

    @target.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None) or _resolve_request_id(
            request.headers.get("X-Request-ID")
        )
        # Keep stack traces and internal exception details in server logs only (never in client responses).
        logger.exception(
            "Unhandled API error request_id=%s method=%s path=%s",
            request_id,
            request.method,
            request.url.path,
            exc_info=exc,
        )
        headers = {"X-Request-ID": request_id, **SECURITY_RESPONSE_HEADERS}
        return JSONResponse(
            status_code=500,
            content={
                "detail": "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.",
                "request_id": request_id,
            },
            headers=headers,
        )


app.add_middleware(GZipMiddleware, minimum_size=1024)
configure_cors(app, get_settings())
configure_security_and_error_hygiene(app)
app.add_middleware(GZipMiddleware, minimum_size=1000)

app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(accommodations_router, prefix="/api/accommodations")
app.include_router(assistant_router)
app.include_router(workspaces_router)
app.include_router(pois_router)
app.include_router(community_green_router)
app.include_router(trips_router)
app.include_router(saved_places_router)
app.include_router(my_trips_router, prefix="/my-trips")
app.include_router(
    recommendations_router,
    prefix="/v1/recommendations",
    tags=["Recommendations"],
)
app.include_router(
    itineraries_router,
    prefix="/itineraries",
    tags=["Itineraries"],
)
app.include_router(transport_router, prefix="/api")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "greentrip-api"}


@app.get("/ready")
def ready() -> JSONResponse:
    checks = readiness_checks(get_settings())
    available = all(checks.values())
    return JSONResponse({"status": "ready" if available else "not_ready", "checks": checks},
                        status_code=200 if available else 503, headers={"Cache-Control": "no-store"})


@app.get("/")
async def root() -> dict[str, str]:
    return {"status": "ok", "service": "greentrip-api"}
