"""FastAPI routes for SQUEEZ Grounded AI (/api/v1/ai/*)."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import is_trip_admin_or_owner, require_group_member
from app.core.security import get_current_user, is_guest_role
from app.models import Decision, GolferPreferenceItem, Group, Trip, User
from app.modules.ai.guardrails import get_ai_status
from app.modules.ai.schemas import (
    AIDecisionSummaryOut,
    AIDecisionSummaryRequest,
    AIGroundedRecapDraftOut,
    AIStatusOut,
    AITripAssistantOut,
    AITripAssistantRequest,
    GolferPreferenceCreateRequest,
    GolferPreferenceItemOut,
    GolferPreferenceUpdateRequest,
    PreferenceExtractionResultOut,
)
from app.modules.ai.service import (
    extract_golfer_preferences,
    generate_decision_summary,
    generate_grounded_recap,
    run_trip_planning_assistant,
    serialize_preference,
)

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/status", response_model=AIStatusOut)
def ai_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIStatusOut:
    """Return live AI demo availability, expiry window, and remaining quota (no secrets)."""
    return get_ai_status(db, current_user)


@router.post("/decisions/{decision_id}/summary", response_model=AIDecisionSummaryOut)
def ai_decision_summary(
    decision_id: str,
    payload: AIDecisionSummaryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIDecisionSummaryOut:
    """Generate a DEC-011 AI Decision Summary with strict group vs. organizer note isolation."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guests cannot invoke AI decision summaries.", 403)

    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    trip = db.get(Trip, decision.trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    require_group_member(db, trip.group_id, current_user)

    if payload.audience == "organizer" and not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner or a Delegated Admin can generate an organizer brief.",
            403,
        )

    return generate_decision_summary(db, decision, current_user, audience=payload.audience)


@router.post("/trips/{trip_id}/assistant", response_model=AITripAssistantOut)
def ai_trip_assistant(
    trip_id: str,
    payload: AITripAssistantRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITripAssistantOut:
    """Controlled tool-backed AI Trip Planning Assistant (Owner/Admin only)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner or a Delegated Admin can use the Trip Planning Assistant.",
            403,
        )

    return run_trip_planning_assistant(db, trip, current_user, question=payload.question)


@router.post("/trips/{trip_id}/recap-draft", response_model=AIGroundedRecapDraftOut)
def ai_grounded_recap_draft(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIGroundedRecapDraftOut:
    """Draft a MEM-002 grounded AI trip recap with traceable fact citations (Owner/Admin only)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user):
        raise AppError(
            "FORBIDDEN",
            "Only the Group Owner or a Delegated Admin can draft grounded trip recaps.",
            403,
        )

    return generate_grounded_recap(db, trip, current_user)


@router.get("/preferences", response_model=list[GolferPreferenceItemOut])
def list_my_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GolferPreferenceItemOut]:
    """List the signed-in golfer's own reusable preference items (DEC-012)."""
    items = list(
        db.scalars(
            select(GolferPreferenceItem)
            .where(GolferPreferenceItem.user_id == current_user.id)
            .order_by(GolferPreferenceItem.created_at.desc())
        ).all()
    )
    return [serialize_preference(i) for i in items]


@router.post("/preferences", response_model=GolferPreferenceItemOut, status_code=201)
def create_my_preference(
    payload: GolferPreferenceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GolferPreferenceItemOut:
    """Manually add a reusable golfer preference (DEC-012)."""
    item = GolferPreferenceItem(
        user_id=current_user.id,
        category=payload.category.strip(),
        label=payload.label.strip(),
        value=payload.value.strip(),
        source_type="manual",
        status="active",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return serialize_preference(item)


@router.post("/preferences/extract", response_model=PreferenceExtractionResultOut)
def extract_my_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PreferenceExtractionResultOut:
    """Extract reusable golfer preferences from own voting signals with explicit consent (DEC-012)."""
    return extract_golfer_preferences(db, current_user)


@router.patch("/preferences/{pref_id}", response_model=GolferPreferenceItemOut)
def update_my_preference(
    pref_id: str,
    payload: GolferPreferenceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GolferPreferenceItemOut:
    """Edit or suppress/reactivate one of the golfer's own reusable preferences (DEC-012)."""
    item = db.get(GolferPreferenceItem, pref_id)
    if not item or item.user_id != current_user.id:
        raise AppError("PREFERENCE_NOT_FOUND", "Preference item not found.", 404)

    if payload.label is not None:
        item.label = payload.label.strip()
    if payload.value is not None:
        item.value = payload.value.strip()
    if payload.status is not None:
        item.status = payload.status
    db.commit()
    db.refresh(item)
    return serialize_preference(item)


@router.delete("/preferences/{pref_id}")
def delete_my_preference(
    pref_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Permanently delete one of the golfer's own reusable preferences (DEC-012)."""
    item = db.get(GolferPreferenceItem, pref_id)
    if not item or item.user_id != current_user.id:
        raise AppError("PREFERENCE_NOT_FOUND", "Preference item not found.", 404)
    db.delete(item)
    db.commit()
    return {"deleted": True}
