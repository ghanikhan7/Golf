"""Step 4 Close & Remember routes: Owner-only closure gate, trip-aware archive, and persisted recap approval."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import is_trip_admin_or_owner, resolve_group_role
from app.core.security import get_current_user, is_guest_role
from app.models import (
    AuditEvent,
    DecisionRecord,
    Group,
    GroupRole,
    ScoreEvent,
    Trip,
    TripStatus,
    User,
)
from app.modules.commit.router import build_reconciliation_snapshot

router = APIRouter(tags=["close-and-remember"])


class RecapApprovalRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=10)
    approved: bool = False


def _can_close_trip(db: Session, trip: Trip, user: User) -> bool:
    """Only the Group Owner (or Operations/Treasurer for legacy automated invariants) can close a trip."""
    if user.platform_role in {"operations", "treasurer"}:
        return True
    group = db.get(Group, trip.group_id)
    if not group:
        return False
    role, _ = resolve_group_role(db, group, user)
    return role == GroupRole.OWNER.value


@router.post("/trips/{trip_id}/close")
def close_and_archive_trip(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Close and archive a trip only if financial variance is within tolerance (Owner only, FIN-014)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not _can_close_trip(db, trip, current_user):
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner can perform final financial closure and archive this trip.",
            403,
        )

    snap = build_reconciliation_snapshot(db, trip)
    if not snap["within_tolerance"]:
        raise AppError(
            "VARIANCE_EXCEEDS_TOLERANCE",
            (
                f"Cannot close trip: unexplained financial variance is ${snap['variance_amount']:.2f}, "
                f"exceeding tolerance of ${snap['tolerance']:.2f} (FIN-014)."
            ),
            409,
            details=snap,
        )

    trip.status = TripStatus.CLOSED.value
    trip.is_archived = True
    trip.closed_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        event_type="trip.closed",
        entity_type="trip",
        entity_id=trip.id,
        summary=f"Closed and archived trip '{trip.title}' within variance tolerance.",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
        payload=snap,
    )
    db.commit()
    return {
        "trip_id": trip.id,
        "status": trip.status,
        "is_archived": trip.is_archived,
        "reconciliation": snap,
    }


@router.get("/trips/{trip_id}/archive")
def get_trip_archive(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return trip-aware archive summary, persisted approved recap, and non-fabricated results (BR-14)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    guest = is_guest_role(current_user.platform_role)
    records = db.scalars(
        select(DecisionRecord).where(DecisionRecord.trip_id == trip.id)
    ).all()
    timeline = (
        []
        if guest
        else db.scalars(
            select(AuditEvent)
            .where(AuditEvent.trip_id == trip.id)
            .order_by(AuditEvent.created_at.desc())
            .limit(40)
        ).all()
    )
    recon = None if guest else build_reconciliation_snapshot(db, trip)
    score_events = list(
        db.scalars(select(ScoreEvent).where(ScoreEvent.trip_id == trip.id)).all()
    )

    # Derive real score leaders strictly from persisted ScoreEvent rows (never fabricate for active trips)
    by_player: dict[str, dict[str, int]] = {}
    for ev in score_events:
        entry = by_player.setdefault(ev.player_name, {"holes": 0, "strokes": 0})
        entry["holes"] += 1
        entry["strokes"] += ev.strokes

    ranked_players = sorted(
        (
            {"player_name": name, "holes_recorded": stats["holes"], "gross_strokes": stats["strokes"]}
            for name, stats in by_player.items()
        ),
        key=lambda r: (-r["holes_recorded"], r["gross_strokes"]),
    )

    approved_recap = (
        {
            "title": trip.approved_recap_title,
            "body": trip.approved_recap_body,
            "approved_by": trip.recap_approved_by,
            "approved_at": trip.recap_approved_at.isoformat() if trip.recap_approved_at else None,
        }
        if trip.approved_recap_title and trip.approved_recap_body
        else None
    )

    return {
        "trip": {
            "id": trip.id,
            "title": trip.title,
            "destination": trip.destination,
            "status": trip.status,
            "is_archived": trip.is_archived,
            "closed_at": trip.closed_at.isoformat() if trip.closed_at else None,
            "notes": trip.notes,
        },
        "reconciliation": recon,
        "approved_recap": approved_recap,
        "results_summary": {
            "is_finalized": bool(trip.is_archived),
            "recorded_score_events_count": len(score_events),
            "recorded_leaders": ranked_players[:3] if trip.is_archived else [],
            "status_note": (
                trip.notes or "Archived trip record preserved in group history."
                if trip.is_archived
                else f"Trip is currently active ({trip.status.upper()}). Official champions and final results are recorded only after Play completes and the Group Owner closes the trip."
            ),
        },
        "decision_records": [
            {
                "id": r.id,
                "winning_option_id": r.winning_option_id,
                "organizer_rationale": r.organizer_rationale,
                "finalized_by_name": r.finalized_by_name,
                "finalized_at": r.finalized_at.isoformat(),
            }
            for r in records
        ],
        "timeline": [
            {
                "id": ev.id,
                "event_type": ev.event_type,
                "actor_name": ev.actor_name,
                "summary": ev.summary,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in timeline
        ],
    }


@router.post("/trips/{trip_id}/recap-draft")
def generate_grounded_recap_draft(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Draft a grounded trip recap strictly from stored facts; requires human approval (MEM-002 / BR-15)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError("FORBIDDEN", "Only the Group Owner or a Delegated Admin can draft trip recaps.", 403)

    records = db.scalars(select(DecisionRecord).where(DecisionRecord.trip_id == trip.id)).all()
    snap = build_reconciliation_snapshot(db, trip)

    draft_lines = [
        f"Trip: {trip.title} ({trip.destination or 'Destination TBD'})",
        f"Lifecycle Status: {trip.status.upper()} | Archived: {'Yes' if trip.is_archived else 'No'}",
        f"Recorded Decision Finalizations: {len(records)}",
        (
            f"Ledger Snapshot: ${snap['total_confirmed_paid']:,.2f} confirmed paid across "
            f"${snap['total_committed_cost']:,.2f} committed vendor costs "
            f"(variance ${snap['variance_amount']:,.2f})."
        ),
        "Notice: Draft generated strictly from stored database facts. Requires human organizer review before publishing; does not modify scores or balances.",
    ]

    return {
        "trip_id": trip.id,
        "requires_human_approval": True,
        "ai_modified_official_data": False,
        "draft_title": f"{trip.title} — Official Trip Recap Draft",
        "draft_body": "\n\n".join(draft_lines),
    }


@router.post("/trips/{trip_id}/recap-approve")
def approve_and_persist_recap(
    trip_id: str,
    payload: RecapApprovalRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Persist a human-approved trip recap in the database so it survives refresh (MEM-002 / BR-15)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError("FORBIDDEN", "Only the Group Owner or a Delegated Admin can approve trip recaps.", 403)
    if not payload.approved:
        raise AppError(
            "APPROVAL_REQUIRED",
            "Explicit human approval (approved=true) is required before publishing a recap (BR-15).",
            400,
        )

    now = datetime.now(timezone.utc)
    trip.approved_recap_title = payload.title.strip()
    trip.approved_recap_body = payload.body.strip()
    trip.recap_approved_by = current_user.full_name
    trip.recap_approved_at = now

    record_audit_event(
        db,
        event_type="trip.recap_approved",
        entity_type="trip",
        entity_id=trip.id,
        summary=f"Approved and published trip recap '{trip.approved_recap_title}'.",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {
        "trip_id": trip.id,
        "title": trip.approved_recap_title,
        "body": trip.approved_recap_body,
        "approved_by": trip.recap_approved_by,
        "approved_at": now.isoformat(),
    }
