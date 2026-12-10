"""Step 1 Decide routes: decisions, options, versioned voting, late-option workflow, and finalization."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import is_trip_admin_or_owner
from app.core.security import ORGANIZER_ROLES, get_current_user, is_guest_role
from app.models import (
    Decision,
    DecisionOption,
    DecisionRecord,
    DecisionStatus,
    LateOptionAction,
    NotificationItem,
    Participant,
    Trip,
    User,
    Vote,
    VotingMethod,
)
from app.modules.decide.schemas import (
    DecisionCreateRequest,
    DecisionFinalizeRequest,
    DecisionOptionCreateRequest,
    DecisionReopenRequest,
    VoteSubmitRequest,
)
from app.modules.decide.service import (
    compute_tally_and_analysis,
    ensure_utc,
    serialize_option,
    serialize_vote,
)

router = APIRouter(tags=["decide"])

VALID_METHODS = {m.value for m in VotingMethod}
OPEN_DECISION_STATES = {
    DecisionStatus.OPEN.value,
    DecisionStatus.EXTENDED.value,
    DecisionStatus.REOPENED.value,
}


def _build_decision_payload(
    db: Session,
    decision: Decision,
    viewer: User,
    *,
    group_export: bool = False,
) -> dict:
    options = db.scalars(
        select(DecisionOption)
        .where(DecisionOption.decision_id == decision.id)
        .order_by(DecisionOption.created_at.asc())
    ).all()
    current_votes = db.scalars(
        select(Vote)
        .where(Vote.decision_id == decision.id, Vote.is_current.is_(True))
        .order_by(Vote.created_at.asc())
    ).all()
    participants = db.scalars(
        select(Participant).where(Participant.trip_id == decision.trip_id)
    ).all()
    p_map = {p.id: p for p in participants}

    latest_record = db.scalar(
        select(DecisionRecord)
        .where(DecisionRecord.decision_id == decision.id)
        .order_by(DecisionRecord.finalized_at.desc())
    )

    trip = db.get(Trip, decision.trip_id)
    viewer_is_admin = bool(trip and is_trip_admin_or_owner(db, trip, viewer))
    analysis = compute_tally_and_analysis(db, decision, list(options), list(current_votes), list(participants))
    serialized_votes = [
        serialize_vote(
            v,
            p_map.get(v.participant_id),
            viewer,
            group_export=group_export,
            viewer_is_group_admin=viewer_is_admin,
        )
        for v in current_votes
    ]

    record_out = None
    if latest_record:
        record_out = {
            "id": latest_record.id,
            "decision_id": latest_record.decision_id,
            "trip_id": latest_record.trip_id,
            "winning_option_id": latest_record.winning_option_id,
            "option_set_version": latest_record.option_set_version,
            "finalized_by_name": latest_record.finalized_by_name,
            "participation_summary_json": latest_record.participation_summary_json,
            "tally_breakdown_json": latest_record.tally_breakdown_json,
            "reasons_summary_json": latest_record.reasons_summary_json,
            "constraints_and_blockers_json": (
                [] if is_guest_role(viewer.platform_role) else latest_record.constraints_and_blockers_json
            ),
            "unresolved_objections_json": latest_record.unresolved_objections_json,
            "organizer_rationale": latest_record.organizer_rationale,
            "option_snapshot_json": latest_record.option_snapshot_json,
            "finalized_at": latest_record.finalized_at.isoformat(),
        }

    return {
        "id": decision.id,
        "trip_id": decision.trip_id,
        "category": decision.category,
        "title": decision.title,
        "description": decision.description,
        "status": decision.status,
        "voting_method": decision.voting_method,
        "option_set_version": decision.option_set_version,
        "deadline_at": decision.deadline_at.isoformat() if decision.deadline_at else None,
        "timezone": decision.timezone,
        "late_option_pending": decision.late_option_pending,
        "late_option_action": decision.late_option_action,
        "late_option_justification": decision.late_option_justification,
        "winning_option_id": decision.winning_option_id,
        "finalized_at": decision.finalized_at.isoformat() if decision.finalized_at else None,
        "options": [serialize_option(o) for o in options],
        "votes": serialized_votes,
        "analysis": analysis,
        "decision_record": record_out,
    }


@router.get("/trips/{trip_id}/decisions")
def list_trip_decisions(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List all structured decisions for a trip with role-scoped visibility."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    decisions = db.scalars(
        select(Decision)
        .where(Decision.trip_id == trip.id)
        .order_by(Decision.created_at.desc())
    ).all()
    return [_build_decision_payload(db, d, current_user) for d in decisions]


@router.post("/trips/{trip_id}/decisions", status_code=201)
def create_decision(
    trip_id: str,
    payload: DecisionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Create a structured decision workspace under a trip."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user) and current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only Group Owners or Admins can create trip decisions.", 403)
    if payload.voting_method not in VALID_METHODS:
        raise AppError("INVALID_VOTING_METHOD", f"Unsupported voting method '{payload.voting_method}'.", 400)

    decision = Decision(
        trip_id=trip.id,
        category=payload.category,
        title=payload.title.strip(),
        description=payload.description,
        status=DecisionStatus.OPEN.value,
        voting_method=payload.voting_method,
        option_set_version=1,
        deadline_at=payload.deadline_at,
        timezone=payload.timezone,
        created_by_user_id=current_user.id,
    )
    db.add(decision)
    db.flush()
    record_audit_event(
        db,
        event_type="decision.created",
        entity_type="decision",
        entity_id=decision.id,
        summary=f"Created decision '{decision.title}' ({decision.voting_method}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    db.refresh(decision)
    return _build_decision_payload(db, decision, current_user)


@router.get("/decisions/{decision_id}")
def get_decision(
    decision_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return full decision workspace payload filtered by caller permissions."""
    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    return _build_decision_payload(db, decision, current_user)


@router.post("/trips/{trip_id}/decision-options", status_code=201)
def add_decision_option(
    trip_id: str,
    payload: DecisionOptionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Add a sourced option (Section 14.2 command). Triggers late-option workflow if votes exist."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guests cannot propose decision options.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not is_trip_admin_or_owner(db, trip, current_user) and current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError(
            "FORBIDDEN",
            "Only Group Owners or Delegated Admins can add options to a group decision.",
            403,
        )

    decision: Decision | None = None
    if payload.decision_id:
        decision = db.get(Decision, payload.decision_id)
    else:
        decision = db.scalar(
            select(Decision)
            .where(Decision.trip_id == trip.id)
            .order_by(Decision.created_at.desc())
        )
    if not decision or decision.trip_id != trip.id:
        raise AppError("DECISION_NOT_FOUND", "Target decision not found for this trip.", 404)
    if decision.status == DecisionStatus.FINALIZED.value:
        raise AppError("DECISION_FINALIZED", "Cannot add options to a finalized decision without reopening.", 409)

    existing_votes = db.scalars(
        select(Vote).where(Vote.decision_id == decision.id, Vote.is_current.is_(True))
    ).all()
    has_prior_votes = len(existing_votes) > 0

    if has_prior_votes:
        decision.option_set_version += 1
        decision.late_option_pending = True
        decision.late_option_action = None
        decision.late_option_justification = None

    option = DecisionOption(
        decision_id=decision.id,
        label=payload.label.strip(),
        destination_region=payload.destination_region,
        summary=payload.summary,
        courses_json=payload.courses_json,
        resort_details_json=payload.resort_details_json,
        estimated_cost=payload.estimated_cost,
        travel_info_json=payload.travel_info_json,
        inclusions_json=payload.inclusions_json,
        exclusions_json=payload.exclusions_json,
        source=payload.source,
        added_by_name=current_user.full_name,
        added_by_user_id=current_user.id,
        last_verified_at=payload.last_verified_at or datetime.now(timezone.utc),
        expires_at=payload.expires_at,
        option_version=decision.option_set_version,
        is_late_addition=has_prior_votes,
        image_url=payload.image_url or "/images/dest-kiawah.png",
        metadata_json=payload.metadata_json,
    )
    db.add(option)
    db.flush()

    if has_prior_votes:
        # Notify prior voters that option set version changed (BR-05 / DEC-009)
        for v in existing_votes:
            if v.user_id:
                db.add(
                    NotificationItem(
                        user_id=v.user_id,
                        trip_id=trip.id,
                        category="decision",
                        title=f"Late Option Added (v{decision.option_set_version}): {option.label}",
                        body=(
                            f"'{option.label}' was added after you voted. Your v{v.option_set_version} vote "
                            "has NOT been applied to the new option; review and update if reopened."
                        ),
                        action_href="/app/decisions",
                    )
                )

    record_audit_event(
        db,
        event_type="decision.option_added",
        entity_type="decision_option",
        entity_id=option.id,
        summary=(
            f"Added {'LATE ' if has_prior_votes else ''}option '{option.label}' "
            f"(option set v{decision.option_set_version})."
        ),
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
        payload={
            "option_set_version": decision.option_set_version,
            "is_late_addition": has_prior_votes,
            "prior_vote_count": len(existing_votes),
        },
    )
    db.commit()
    return _build_decision_payload(db, decision, current_user)


@router.post("/decisions/{decision_id}/votes", status_code=201)
def submit_vote(
    decision_id: str,
    payload: VoteSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Submit or revise a participant's rich vote, preserving history and option_set_version."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guest spectators cannot cast votes.", 403)

    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    if decision.status not in OPEN_DECISION_STATES:
        raise AppError("DECISION_CLOSED", f"Voting is closed (status: {decision.status}).", 409)

    deadline = ensure_utc(decision.deadline_at)
    if deadline and datetime.now(timezone.utc) > deadline:
        raise AppError("DEADLINE_PASSED", "Decision voting deadline has passed.", 409)

    trip = db.get(Trip, decision.trip_id)
    assert trip is not None

    # Resolve target participant (organizer may submit on behalf of a roster participant if specified)
    participant: Participant | None = None
    if payload.participant_id:
        participant = db.get(Participant, payload.participant_id)
        if not participant or participant.trip_id != trip.id:
            raise AppError("PARTICIPANT_NOT_FOUND", "Participant not found on this trip.", 404)
        is_self = (
            participant.user_id == current_user.id
            or participant.email.lower() == current_user.email.lower()
        )
        if not is_self and current_user.platform_role not in ORGANIZER_ROLES:
            raise AppError("FORBIDDEN", "You can only submit your own vote.", 403)
    else:
        participant = db.scalar(
            select(Participant).where(
                Participant.trip_id == trip.id,
                (Participant.user_id == current_user.id)
                | (Participant.email == current_user.email.lower()),
            )
        )
        if not participant:
            raise AppError("NOT_A_PARTICIPANT", "You are not registered on this trip roster.", 403)

    if participant.role == "guest":
        raise AppError("FORBIDDEN", "Guest participants cannot cast votes.", 403)

    # Validate primary option belongs to this decision if supplied
    if payload.primary_option_id:
        opt = db.get(DecisionOption, payload.primary_option_id)
        if not opt or opt.decision_id != decision.id:
            raise AppError("INVALID_OPTION", "Selected option does not belong to this decision.", 400)

    # Supersede existing current vote to preserve full revision history (DEC-008)
    prior_current = db.scalar(
        select(Vote).where(
            Vote.decision_id == decision.id,
            Vote.participant_id == participant.id,
            Vote.is_current.is_(True),
        )
    )
    revision_num = 1
    if prior_current:
        prior_current.is_current = False
        prior_current.superseded_at = datetime.now(timezone.utc)
        revision_num = prior_current.revision_number + 1

    new_vote = Vote(
        decision_id=decision.id,
        participant_id=participant.id,
        user_id=participant.user_id or current_user.id,
        voting_method=decision.voting_method,
        option_set_version=decision.option_set_version,
        primary_option_id=payload.primary_option_id,
        response_payload_json=payload.response_payload_json or (
            {"option_id": payload.primary_option_id} if payload.primary_option_id else {}
        ),
        structured_reasons_json=payload.structured_reasons_json,
        conditional_acceptance=payload.conditional_acceptance,
        max_budget=payload.max_budget,
        date_constraints_json=payload.date_constraints_json,
        hard_constraints_json=payload.hard_constraints_json,
        is_blocked=payload.is_blocked,
        group_note=payload.group_note,
        organizer_only_note=payload.organizer_only_note,
        revision_number=revision_num,
        is_current=True,
    )
    db.add(new_vote)
    db.flush()

    record_audit_event(
        db,
        event_type="decision.vote_submitted",
        entity_type="vote",
        entity_id=new_vote.id,
        summary=(
            f"{participant.full_name} submitted vote revision #{revision_num} "
            f"on option set v{decision.option_set_version}."
        ),
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
        payload={"option_set_version": decision.option_set_version, "revision_number": revision_num},
    )
    db.commit()
    return _build_decision_payload(db, decision, current_user)


@router.post("/decisions/{decision_id}:reopen")
def reopen_or_resolve_late_option(
    decision_id: str,
    payload: DecisionReopenRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Handle late-arriving option or reopen decision (BR-05 / DEC-009)."""
    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    trip = db.get(Trip, decision.trip_id)
    assert trip is not None
    if not is_trip_admin_or_owner(db, trip, current_user) and current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only Group Owners or Admins can reopen or extend decisions.", 403)

    valid_actions = {a.value for a in LateOptionAction}
    if payload.action not in valid_actions:
        raise AppError("INVALID_ACTION", f"Unsupported action '{payload.action}'.", 400)

    if payload.action == LateOptionAction.NO_REVOTE_JUSTIFIED.value and not (
        payload.justification and payload.justification.strip()
    ):
        raise AppError(
            "JUSTIFICATION_REQUIRED",
            "Written organizer justification is required when proceeding without a revote.",
            400,
        )

    if payload.action == LateOptionAction.EXTEND.value:
        if not payload.new_deadline_at:
            raise AppError("DEADLINE_REQUIRED", "new_deadline_at is required to extend a vote.", 400)
        decision.deadline_at = payload.new_deadline_at
        decision.status = DecisionStatus.EXTENDED.value
    elif payload.action == LateOptionAction.REOPEN.value:
        decision.status = DecisionStatus.REOPENED.value
        if payload.new_deadline_at:
            decision.deadline_at = payload.new_deadline_at

    decision.late_option_pending = False
    decision.late_option_action = payload.action
    decision.late_option_justification = payload.justification

    record_audit_event(
        db,
        event_type="decision.late_option_handled",
        entity_type="decision",
        entity_id=decision.id,
        summary=f"Organizer applied '{payload.action}' on '{decision.title}' (v{decision.option_set_version}).",
        reason=payload.justification,
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return _build_decision_payload(db, decision, current_user)


@router.post("/decisions/{decision_id}:finalize")
def finalize_decision(
    decision_id: str,
    payload: DecisionFinalizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Finalize decision and create an immutable reproducible DecisionRecord (BR-06)."""
    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    trip = db.get(Trip, decision.trip_id)
    assert trip is not None
    if not is_trip_admin_or_owner(db, trip, current_user) and current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only Group Owners or Admins can finalize a decision.", 403)
    if decision.late_option_pending:
        raise AppError(
            "LATE_OPTION_PENDING",
            "Resolve the pending late-arriving option (reopen, extend, or justify no revote) before finalizing.",
            409,
        )

    existing_record = db.scalar(
        select(DecisionRecord).where(DecisionRecord.decision_id == decision.id)
    )
    if decision.status == DecisionStatus.FINALIZED.value or existing_record is not None:
        raise AppError(
            "DECISION_ALREADY_FINALIZED",
            "This decision is already finalized. Immutable DecisionRecords cannot be silently overwritten.",
            409,
        )

    winning = db.get(DecisionOption, payload.winning_option_id)
    if not winning or winning.decision_id != decision.id:
        raise AppError("INVALID_OPTION", "Winning option does not belong to this decision.", 400)

    trip = db.get(Trip, decision.trip_id)
    assert trip is not None

    options = db.scalars(
        select(DecisionOption).where(DecisionOption.decision_id == decision.id)
    ).all()
    current_votes = db.scalars(
        select(Vote).where(Vote.decision_id == decision.id, Vote.is_current.is_(True))
    ).all()
    participants = db.scalars(
        select(Participant).where(Participant.trip_id == decision.trip_id)
    ).all()

    analysis = compute_tally_and_analysis(
        db, decision, list(options), list(current_votes), list(participants)
    )
    now = datetime.now(timezone.utc)
    decision.status = DecisionStatus.FINALIZED.value
    decision.winning_option_id = winning.id
    decision.finalized_at = now

    propagated_trip_fields: dict[str, object] = {}
    if decision.category == "destination":
        trip.destination = winning.label
        propagated_trip_fields["destination"] = winning.label

        if winning.courses_json:
            courses_summary = ", ".join(str(c).strip() for c in winning.courses_json if str(c).strip())
            if courses_summary:
                trip.golf_course_summary = courses_summary
                propagated_trip_fields["golf_course_summary"] = courses_summary

        if winning.estimated_cost is not None:
            trip.target_budget_per_player = winning.estimated_cost
            propagated_trip_fields["target_budget_per_player"] = float(winning.estimated_cost)

        if winning.resort_details_json and isinstance(winning.resort_details_json, dict):
            prop_name = winning.resort_details_json.get("property") or winning.resort_details_json.get("resort")
            room_type = winning.resort_details_json.get("room_type")
            if prop_name:
                accom = f"{prop_name} ({room_type})" if room_type else str(prop_name)
                trip.accommodation_summary = accom
                propagated_trip_fields["accommodation_summary"] = accom

    record = DecisionRecord(
        decision_id=decision.id,
        trip_id=trip.id,
        winning_option_id=winning.id,
        option_set_version=decision.option_set_version,
        finalized_by_user_id=current_user.id,
        finalized_by_name=current_user.full_name,
        participation_summary_json=analysis["participation"],
        tally_breakdown_json={"method": decision.voting_method, "rows": analysis["tally"]},
        reasons_summary_json={"top_reasons": analysis["reasons_breakdown"]},
        constraints_and_blockers_json=analysis["constraints_and_blockers"],
        unresolved_objections_json=payload.unresolved_objections_json,
        organizer_rationale=payload.organizer_rationale.strip(),
        option_snapshot_json=[serialize_option(o) for o in options],
        finalized_at=now,
    )
    db.add(record)
    db.flush()

    record_audit_event(
        db,
        event_type="decision.finalized",
        entity_type="decision_record",
        entity_id=record.id,
        summary=f"Finalized '{decision.title}' -> '{winning.label}' (v{decision.option_set_version}).",
        reason=payload.organizer_rationale,
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
        payload={"propagated_trip_fields": propagated_trip_fields} if propagated_trip_fields else None,
    )
    db.commit()
    return _build_decision_payload(db, decision, current_user)


@router.get("/decisions/{decision_id}/history")
def get_decision_history(
    decision_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return full vote revision history and audit events for a decision (privacy-enforced)."""
    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)

    all_votes = db.scalars(
        select(Vote)
        .where(Vote.decision_id == decision.id)
        .order_by(Vote.created_at.desc())
    ).all()
    participants = db.scalars(
        select(Participant).where(Participant.trip_id == decision.trip_id)
    ).all()
    p_map = {p.id: p for p in participants}

    return {
        "decision_id": decision.id,
        "option_set_version": decision.option_set_version,
        "vote_revisions": [
            serialize_vote(v, p_map.get(v.participant_id), current_user, group_export=False)
            for v in all_votes
        ],
    }


@router.get("/decisions/{decision_id}/export")
def export_decision_for_group(
    decision_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Group-safe decision export strictly stripping ALL organizer-only notes (DEC-005)."""
    decision = db.get(Decision, decision_id)
    if not decision:
        raise AppError("DECISION_NOT_FOUND", "Decision not found.", 404)
    payload = _build_decision_payload(db, decision, current_user, group_export=True)
    payload["export_notice"] = (
        "Group-safe export: organizer-only private notes are strictly excluded per BR-04 / DEC-005."
    )
    return payload
