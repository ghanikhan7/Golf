"""Health check and platform metadata endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import Base, get_db
from app.models import (
    AuditEvent,
    Decision,
    Group,
    Participant,
    ParticipantObligation,
    Trip,
    User,
)
from app.schemas.system import HealthResponse, ModuleDescriptor, PlatformMetaResponse

router = APIRouter(tags=["system"])

PRODUCT_MODULES: list[ModuleDescriptor] = [
    ModuleDescriptor(key="overview", name="Overview", phase="Overview", route="/app", status="active"),
    ModuleDescriptor(key="groups", name="My Groups", phase="Step 1 · Decide", route="/app/groups", status="active"),
    ModuleDescriptor(key="trips", name="My Trips", phase="Step 1 · Decide", route="/app/trips", status="active"),
    ModuleDescriptor(key="discover", name="Discover", phase="Step 5 · Differentiate", route="/app/discover", status="demo"),
    ModuleDescriptor(key="decisions", name="Decisions", phase="Step 1 · Decide", route="/app/decisions", status="active"),
    ModuleDescriptor(key="financials", name="Financials", phase="Step 2 · Commit & Pay", route="/app/financials", status="active"),
    ModuleDescriptor(key="golf", name="Golf & Scoring", phase="Step 3 · Play", route="/app/golf", status="demo"),
    ModuleDescriptor(key="memories", name="Memories", phase="Step 4 · Close & Remember", route="/app/memories", status="active"),
    ModuleDescriptor(key="notifications", name="Notifications", phase="Platform", route="/app/notifications", status="active"),
    ModuleDescriptor(key="profile", name="Profile", phase="Platform", route="/app/profile", status="active"),
    ModuleDescriptor(key="settings", name="Settings", phase="Platform", route="/app/settings", status="active"),
    ModuleDescriptor(key="operations", name="Operations", phase="Admin", route="/app/operations", status="restricted"),
]


@router.get("/health", response_model=HealthResponse)
def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    """Verify database connectivity and return service readiness."""
    db.execute(text("SELECT 1"))
    settings = get_settings()
    return HealthResponse(
        status="ok",
        service=settings.APP_NAME,
        environment=settings.APP_ENV,
        database_backend=settings.database_backend,
        prototype_mode=True,
    )


@router.get("/meta", response_model=PlatformMetaResponse)
def get_platform_meta(db: Session = Depends(get_db)) -> PlatformMetaResponse:
    """Return registered domain tables, product modules, and live entity counts."""
    settings = get_settings()
    entity_counts = {
        "users": db.scalar(select(func.count()).select_from(User)) or 0,
        "groups": db.scalar(select(func.count()).select_from(Group)) or 0,
        "trips": db.scalar(select(func.count()).select_from(Trip)) or 0,
        "participants": db.scalar(select(func.count()).select_from(Participant)) or 0,
        "decisions": db.scalar(select(func.count()).select_from(Decision)) or 0,
        "participant_obligations": db.scalar(select(func.count()).select_from(ParticipantObligation)) or 0,
        "audit_events": db.scalar(select(func.count()).select_from(AuditEvent)) or 0,
    }
    return PlatformMetaResponse(
        service=settings.APP_NAME,
        architecture="modular_monolith",
        database_backend=settings.database_backend,
        prototype_mode=True,
        simulated_financials=True,
        modules=PRODUCT_MODULES,
        domain_tables=sorted(Base.metadata.tables.keys()),
        entity_counts=entity_counts,
    )
