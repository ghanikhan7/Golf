"""SQUEEZ Operations & Admin routes strictly restricted to the 'operations' role."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.security import require_roles
from app.models import (
    AuditEvent,
    Decision,
    Group,
    ParticipantObligation,
    PlatformRole,
    SupportIssue,
    Trip,
    User,
    Vote,
)

router = APIRouter(prefix="/operations", tags=["operations"])

require_ops = require_roles([PlatformRole.OPERATIONS.value])
VALID_ROLES = {r.value for r in PlatformRole}


class OpsRoleUpdateRequest(BaseModel):
    platform_role: str
    is_active: bool | None = None
    reason: str = Field(min_length=3)


class OpsIssueCreateRequest(BaseModel):
    trip_id: str | None = None
    category: str = "support"
    severity: str = "medium"
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=3)


class OpsIssueUpdateRequest(BaseModel):
    status: str  # open | investigating | resolved
    resolution_note: str | None = None


@router.get("/overview")
def get_operations_overview(
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> dict:
    """Return platform metrics, system status, groups, and trips for SQUEEZ Operations."""
    _ = ops_user
    settings = get_settings()
    metrics = {
        "total_users": db.scalar(select(func.count()).select_from(User)) or 0,
        "total_groups": db.scalar(select(func.count()).select_from(Group)) or 0,
        "total_trips": db.scalar(select(func.count()).select_from(Trip)) or 0,
        "total_decisions": db.scalar(select(func.count()).select_from(Decision)) or 0,
        "total_current_votes": db.scalar(
            select(func.count()).select_from(Vote).where(Vote.is_current.is_(True))
        )
        or 0,
        "total_obligations": db.scalar(select(func.count()).select_from(ParticipantObligation)) or 0,
        "open_issues": db.scalar(
            select(func.count()).select_from(SupportIssue).where(SupportIssue.status != "resolved")
        )
        or 0,
        "audit_events": db.scalar(select(func.count()).select_from(AuditEvent)) or 0,
    }
    return {
        "system": {
            "service": settings.APP_NAME,
            "environment": settings.APP_ENV,
            "database_backend": settings.database_backend,
            "demo_auth_enabled": settings.DEMO_AUTH_ENABLED,
        },
        "metrics": metrics,
    }


@router.get("/users")
def list_platform_users(
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> list[dict]:
    _ = ops_user
    users = db.scalars(select(User).order_by(User.created_at.desc())).all()
    return [
        {
            "id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "platform_role": u.platform_role,
            "is_demo_account": u.is_demo_account,
            "is_active": u.is_active,
            "created_at": u.created_at.isoformat(),
        }
        for u in users
    ]


@router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: str,
    payload: OpsRoleUpdateRequest,
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> dict:
    if payload.platform_role not in VALID_ROLES:
        raise AppError("INVALID_ROLE", f"Unsupported role '{payload.platform_role}'.", 400)
    user = db.get(User, user_id)
    if not user:
        raise AppError("USER_NOT_FOUND", "User not found.", 404)

    old_role = user.platform_role
    user.platform_role = payload.platform_role
    if payload.is_active is not None:
        user.is_active = payload.is_active

    record_audit_event(
        db,
        event_type="ops.user_role_updated",
        entity_type="user",
        entity_id=user.id,
        summary=f"Operations changed {user.email} role from {old_role} to {user.platform_role}.",
        reason=payload.reason,
        actor=ops_user,
    )
    db.commit()
    return {"id": user.id, "platform_role": user.platform_role, "is_active": user.is_active}


@router.get("/audit")
def list_platform_audit(
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> list[dict]:
    _ = ops_user
    events = db.scalars(
        select(AuditEvent).order_by(AuditEvent.created_at.desc()).limit(100)
    ).all()
    return [
        {
            "id": e.id,
            "event_type": e.event_type,
            "entity_type": e.entity_type,
            "entity_id": e.entity_id,
            "actor_name": e.actor_name,
            "actor_role": e.actor_role,
            "summary": e.summary,
            "reason": e.reason,
            "created_at": e.created_at.isoformat(),
        }
        for e in events
    ]


@router.get("/issues")
def list_support_issues(
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> list[dict]:
    _ = ops_user
    issues = db.scalars(select(SupportIssue).order_by(SupportIssue.created_at.desc())).all()
    return [
        {
            "id": i.id,
            "trip_id": i.trip_id,
            "reported_by_name": i.reported_by_name,
            "category": i.category,
            "severity": i.severity,
            "title": i.title,
            "description": i.description,
            "status": i.status,
            "resolution_note": i.resolution_note,
            "created_at": i.created_at.isoformat(),
        }
        for i in issues
    ]


@router.post("/issues", status_code=201)
def create_support_issue(
    payload: OpsIssueCreateRequest,
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> dict:
    issue = SupportIssue(
        trip_id=payload.trip_id,
        reported_by_name=ops_user.full_name,
        category=payload.category,
        severity=payload.severity,
        title=payload.title.strip(),
        description=payload.description.strip(),
        status="open",
    )
    db.add(issue)
    db.flush()
    record_audit_event(
        db,
        event_type="ops.issue_logged",
        entity_type="support_issue",
        entity_id=issue.id,
        summary=f"Logged operations issue '{issue.title}'.",
        actor=ops_user,
        trip_id=payload.trip_id,
    )
    db.commit()
    return {"id": issue.id, "title": issue.title, "status": issue.status}


@router.patch("/issues/{issue_id}")
def update_support_issue(
    issue_id: str,
    payload: OpsIssueUpdateRequest,
    ops_user: User = Depends(require_ops),
    db: Session = Depends(get_db),
) -> dict:
    issue = db.get(SupportIssue, issue_id)
    if not issue:
        raise AppError("ISSUE_NOT_FOUND", "Support issue not found.", 404)
    issue.status = payload.status
    issue.resolution_note = payload.resolution_note

    record_audit_event(
        db,
        event_type="ops.issue_updated",
        entity_type="support_issue",
        entity_id=issue.id,
        summary=f"Operations updated issue '{issue.title}' to '{issue.status}'.",
        reason=payload.resolution_note,
        actor=ops_user,
        trip_id=issue.trip_id,
    )
    db.commit()
    return {"id": issue.id, "status": issue.status, "resolution_note": issue.resolution_note}
