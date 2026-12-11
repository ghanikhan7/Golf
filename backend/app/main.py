"""FastAPI application factory for SQUEEZ Golf Trips modular monolith."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.database import SessionLocal, init_db
from app.core.errors import register_exception_handlers
from app.core.seed import seed_demo_data
from app.modules.ai.router import router as ai_router
from app.modules.auth import router as auth_router
from app.modules.close import router as close_router
from app.modules.commit import router as commit_router
from app.modules.decide import router as decide_router
from app.modules.groups import router as groups_router
from app.modules.health import router as health_router
from app.modules.invitations import router as invitations_router
from app.modules.media import router as media_router
from app.modules.notifications import router as notifications_router
from app.modules.operations import router as operations_router
from app.modules.play import router as play_router
from app.modules.trips import router as trips_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Initialize schema and seed evaluation demo data in development."""
    init_db()
    settings = get_settings()
    if settings.APP_ENV == "development":
        db = SessionLocal()
        try:
            seed_demo_data(db)
        finally:
            db.close()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI modular monolith application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="0.2.0",
        description="Modular monolith evaluation prototype for SQUEEZ Golf Trips (BRD + PRD v2.0).",
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    for module_router in (
        health_router,
        auth_router,
        ai_router,
        groups_router,
        invitations_router,
        media_router,
        trips_router,
        decide_router,
        commit_router,
        play_router,
        close_router,
        notifications_router,
        operations_router,
    ):
        app.include_router(module_router, prefix=settings.API_V1_PREFIX)

    @app.get("/", tags=["system"])
    def read_root() -> dict[str, str | bool]:
        """Basic root descriptor pointing to API v1 endpoints."""
        return {
            "service": settings.APP_NAME,
            "architecture": "modular_monolith",
            "prototype_mode": True,
            "health_url": f"{settings.API_V1_PREFIX}/health",
            "meta_url": f"{settings.API_V1_PREFIX}/meta",
        }

    return app


app = create_app()
