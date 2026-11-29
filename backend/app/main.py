from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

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
        allow_headers=["Content-Type", "Authorization", "Accept"],
        expose_headers=["X-Cache", "Retry-After"],
    )


configure_cors(app, get_settings())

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
