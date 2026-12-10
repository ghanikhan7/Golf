"""Helper for recording immutable AuditEvent entries across bounded contexts."""

from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditEvent, User


def record_audit_event(
    db: Session,
    *,
    event_type: str,
    entity_type: str,
    entity_id: str,
    summary: str,
    actor: User | None = None,
    actor_name: str | None = None,
    actor_role: str | None = None,
    group_id: str | None = None,
    trip_id: str | None = None,
    reason: str | None = None,
    payload: dict[str, Any] | None = None,
) -> AuditEvent:
    """Create and stage an AuditEvent in the active SQLAlchemy session."""
    event = AuditEvent(
        group_id=group_id,
        trip_id=trip_id,
        actor_user_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else (actor_name or "System"),
        actor_role=actor.platform_role if actor else (actor_role or "system"),
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary,
        reason=reason,
        payload_json=payload,
    )
    db.add(event)
    return event
