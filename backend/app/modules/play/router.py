"""Step 3 Play routes: idempotent append-only ScoreEvent sync & ScoreConflict resolution."""

from datetime import datetime, timezone
import re
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import is_trip_admin_or_owner
from app.core.security import get_current_user, is_guest_role
from app.models import GolfRound, PlatformRole, ScoreConflict, ScoreEvent, Trip, User

router = APIRouter(tags=["play"])


class GolfRoundCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    course_name: str = Field(min_length=2, max_length=160)
    game_format: str = Field(min_length=2, max_length=120)
    ruleset_version: str = Field(default="v1.0 (Frozen)", max_length=32)


def _serialize_round(r: GolfRound) -> dict:
    return {
        "id": r.id,
        "trip_id": r.trip_id,
        "round_key": r.round_key,
        "title": r.title,
        "course_name": r.course_name,
        "game_format": r.game_format,
        "ruleset_version": r.ruleset_version,
        "created_by_name": r.created_by_name,
        "created_at": r.created_at.isoformat(),
    }


@router.get("/trips/{trip_id}/play/rounds")
def list_play_rounds(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List persisted golf rounds for a trip (includes default baseline round if none created yet)."""
    _ = current_user
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    rows = list(
        db.scalars(
            select(GolfRound)
            .where(GolfRound.trip_id == trip.id)
            .order_by(GolfRound.created_at.asc())
        ).all()
    )
    serialized = [_serialize_round(r) for r in rows]
    has_demo_key = any(r["round_key"] == "round-1-demo" for r in serialized)
    if not has_demo_key:
        serialized.insert(
            0,
            {
                "id": f"default-{trip.id[:8]}",
                "trip_id": trip.id,
                "round_key": "round-1-demo",
                "title": "Round 1 — Morning Fourball",
                "course_name": trip.golf_course_summary or "Pinehurst No. 2 (Sample Data)",
                "game_format": "Fourball Match Play",
                "ruleset_version": "v1.0 (Frozen)",
                "created_by_name": "Trip Baseline",
                "created_at": trip.created_at.isoformat(),
            },
        )
    return serialized


@router.post("/trips/{trip_id}/play/rounds", status_code=201)
def create_play_round(
    trip_id: str,
    payload: GolfRoundCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Create and persist a versioned golf round (Group Owner or Delegated Admin only)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner or a Delegated Admin can create rounds.",
            403,
        )

    slug = re.sub(r"[^a-z0-9]+", "-", payload.title.strip().lower()).strip("-")[:32] or "round"
    round_key = f"{slug}-{uuid.uuid4().hex[:6]}"
    rnd = GolfRound(
        trip_id=trip.id,
        round_key=round_key,
        title=payload.title.strip(),
        course_name=payload.course_name.strip(),
        game_format=payload.game_format.strip(),
        ruleset_version=payload.ruleset_version.strip() or "v1.0 (Frozen)",
        created_by_name=current_user.full_name,
    )
    db.add(rnd)
    db.flush()

    record_audit_event(
        db,
        event_type="play.round_created",
        entity_type="golf_round",
        entity_id=rnd.id,
        summary=f"Created round '{rnd.title}' ({rnd.game_format}, {rnd.ruleset_version}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    db.refresh(rnd)
    return _serialize_round(rnd)


class ScoreEventIn(BaseModel):
    trip_id: str
    client_event_id: str = Field(min_length=3, max_length=80)
    player_name: str = Field(min_length=2, max_length=120)
    hole_number: int = Field(ge=1, le=18)
    strokes: int = Field(ge=1, le=15)
    device_id: str = "web-offline-queue"


class ScoreBatchSyncRequest(BaseModel):
    events: list[ScoreEventIn]


class ScoreConflictResolveRequest(BaseModel):
    resolved_strokes: int = Field(ge=1, le=15)
    resolution_reason: str = Field(min_length=3)


@router.get("/trips/{trip_id}/play/score-events")
def list_score_events(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """List append-only simulated score events and open conflicts for a trip."""
    _ = current_user
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    events = db.scalars(
        select(ScoreEvent)
        .where(ScoreEvent.trip_id == trip.id)
        .order_by(ScoreEvent.recorded_at.desc())
    ).all()
    conflicts = db.scalars(
        select(ScoreConflict)
        .where(ScoreConflict.trip_id == trip.id)
        .order_by(ScoreConflict.created_at.desc())
    ).all()

    return {
        "trip_id": trip.id,
        "simulated_scoring": True,
        "events": [
            {
                "id": e.id,
                "round_key": e.round_key,
                "client_event_id": e.client_event_id,
                "player_name": e.player_name,
                "hole_number": e.hole_number,
                "strokes": e.strokes,
                "scorer_name": e.scorer_name,
                "device_id": e.device_id,
                "is_simulated": e.is_simulated,
                "recorded_at": e.recorded_at.isoformat(),
            }
            for e in events
        ],
        "conflicts": [
            {
                "id": c.id,
                "round_key": c.round_key,
                "player_name": c.player_name,
                "hole_number": c.hole_number,
                "existing_strokes": c.existing_strokes,
                "competing_strokes": c.competing_strokes,
                "existing_scorer": c.existing_scorer,
                "competing_scorer": c.competing_scorer,
                "status": c.status,
                "resolved_strokes": c.resolved_strokes,
                "resolution_reason": c.resolution_reason,
                "resolved_by": c.resolved_by,
                "created_at": c.created_at.isoformat(),
            }
            for c in conflicts
        ],
    }


@router.post("/rounds/{round_key}/score-events:sync")
def sync_score_events_batch(
    round_key: str,
    payload: ScoreBatchSyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Idempotent offline score-event sync; preserves conflicts instead of silent overwrite (SCR-001, SCR-002)."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guest spectators cannot submit scores.", 403)

    accepted = 0
    deduplicated = 0
    conflicts_created = 0

    for ev in payload.events:
        if db.scalar(select(ScoreEvent).where(ScoreEvent.client_event_id == ev.client_event_id)):
            deduplicated += 1
            continue

        trip = db.get(Trip, ev.trip_id)
        if not trip:
            raise AppError("TRIP_NOT_FOUND", f"Trip '{ev.trip_id}' not found.", 404)

        prior = db.scalar(
            select(ScoreEvent)
            .where(
                ScoreEvent.trip_id == ev.trip_id,
                ScoreEvent.round_key == round_key,
                ScoreEvent.player_name == ev.player_name,
                ScoreEvent.hole_number == ev.hole_number,
            )
            .order_by(ScoreEvent.recorded_at.desc())
        )

        new_ev = ScoreEvent(
            trip_id=ev.trip_id,
            round_key=round_key,
            client_event_id=ev.client_event_id,
            player_name=ev.player_name,
            hole_number=ev.hole_number,
            strokes=ev.strokes,
            scorer_name=current_user.full_name,
            device_id=ev.device_id,
            is_simulated=True,
        )
        db.add(new_ev)
        accepted += 1

        if prior and prior.strokes != ev.strokes:
            conflicts_created += 1
            db.add(
                ScoreConflict(
                    trip_id=ev.trip_id,
                    round_key=round_key,
                    player_name=ev.player_name,
                    hole_number=ev.hole_number,
                    existing_strokes=prior.strokes,
                    competing_strokes=ev.strokes,
                    existing_scorer=prior.scorer_name,
                    competing_scorer=current_user.full_name,
                    status="open",
                )
            )

    db.commit()
    return {
        "round_key": round_key,
        "accepted": accepted,
        "deduplicated": deduplicated,
        "conflicts_created": conflicts_created,
        "simulated_scoring": True,
    }


@router.post("/score-conflicts/{conflict_id}:resolve")
def resolve_score_conflict(
    conflict_id: str,
    payload: ScoreConflictResolveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Resolve a competing hole score assertion with an audited reason (Owner/Admin only)."""
    conflict = db.get(ScoreConflict, conflict_id)
    if not conflict:
        raise AppError("CONFLICT_NOT_FOUND", "Score conflict not found.", 404)
    trip = db.get(Trip, conflict.trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    is_authorized = is_trip_admin_or_owner(db, trip, current_user) or (
        current_user.platform_role == PlatformRole.CAPTAIN.value
    )
    if not is_authorized:
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner or a Delegated Admin can resolve score conflicts.",
            403,
        )

    conflict.status = "resolved"
    conflict.resolved_strokes = payload.resolved_strokes
    conflict.resolution_reason = payload.resolution_reason
    conflict.resolved_by = current_user.full_name
    conflict.resolved_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        event_type="play.score_conflict_resolved",
        entity_type="score_conflict",
        entity_id=conflict.id,
        summary=(
            f"Resolved Hole {conflict.hole_number} conflict for {conflict.player_name} "
            f"to {payload.resolved_strokes} strokes."
        ),
        reason=payload.resolution_reason,
        actor=current_user,
        trip_id=conflict.trip_id,
    )
    db.commit()
    return {
        "id": conflict.id,
        "status": conflict.status,
        "resolved_strokes": conflict.resolved_strokes,
        "resolved_by": conflict.resolved_by,
    }
