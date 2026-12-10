"""Deterministic tally, privacy enforcement, and late-option logic for Step 1 Decide."""

from collections import Counter
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import can_view_private_organizer_notes, is_guest_role
from app.models import Decision, DecisionOption, Participant, User, Vote, VotingMethod


def serialize_option(option: DecisionOption) -> dict[str, Any]:
    """Serialize a comparable DecisionOption with source and freshness metadata."""
    return {
        "id": option.id,
        "decision_id": option.decision_id,
        "label": option.label,
        "destination_region": option.destination_region,
        "summary": option.summary,
        "courses_json": option.courses_json or [],
        "resort_details_json": option.resort_details_json or {},
        "estimated_cost": float(option.estimated_cost) if option.estimated_cost is not None else None,
        "travel_info_json": option.travel_info_json or {},
        "inclusions_json": option.inclusions_json or [],
        "exclusions_json": option.exclusions_json or [],
        "source": option.source,
        "added_by_name": option.added_by_name,
        "last_verified_at": option.last_verified_at.isoformat() if option.last_verified_at else None,
        "expires_at": option.expires_at.isoformat() if option.expires_at else None,
        "option_version": option.option_version,
        "is_late_addition": option.is_late_addition,
        "image_url": option.image_url,
        "created_at": option.created_at.isoformat(),
    }


def serialize_vote(
    vote: Vote,
    participant: Participant | None,
    viewer: User,
    *,
    group_export: bool = False,
    viewer_is_group_admin: bool = False,
) -> dict[str, Any]:
    """Serialize a Vote while strictly enforcing BR-04 / DEC-005 / BR-14 note privacy."""
    guest = is_guest_role(viewer.platform_role)
    is_org = viewer_is_group_admin or can_view_private_organizer_notes(viewer.platform_role)
    is_own = vote.user_id == viewer.id

    if group_export or guest:
        visible_private_note = None
    elif is_org or is_own:
        visible_private_note = vote.organizer_only_note
    else:
        visible_private_note = None

    return {
        "id": vote.id,
        "decision_id": vote.decision_id,
        "participant_id": vote.participant_id,
        "participant_name": participant.full_name if participant else "Golfer",
        "voting_method": vote.voting_method,
        "option_set_version": vote.option_set_version,
        "primary_option_id": vote.primary_option_id,
        "response_payload_json": vote.response_payload_json,
        "structured_reasons_json": vote.structured_reasons_json or [],
        "conditional_acceptance": None if guest else vote.conditional_acceptance,
        "max_budget": None if guest else (float(vote.max_budget) if vote.max_budget is not None else None),
        "date_constraints_json": [] if guest else (vote.date_constraints_json or []),
        "hard_constraints_json": [] if guest else (vote.hard_constraints_json or []),
        "is_blocked": vote.is_blocked,
        "group_note": None if guest else vote.group_note,
        "organizer_only_note": visible_private_note,
        "has_private_note": bool(vote.organizer_only_note) if (is_org and not group_export) else False,
        "revision_number": vote.revision_number,
        "is_current": vote.is_current,
        "superseded_at": vote.superseded_at.isoformat() if vote.superseded_at else None,
        "created_at": vote.created_at.isoformat(),
    }


def compute_tally_and_analysis(
    db: Session,
    decision: Decision,
    options: list[DecisionOption],
    current_votes: list[Vote],
    participants: list[Participant],
) -> dict[str, Any]:
    """Deterministically tally votes across all 5 voting methods and aggregate reasons/blockers."""
    option_map = {o.id: o for o in options}
    scores: dict[str, float] = {o.id: 0.0 for o in options}
    first_choice_counts: dict[str, int] = {o.id: 0 for o in options}
    approval_counts: dict[str, int] = {o.id: 0 for o in options}
    stale_version_votes = 0

    reason_counter: Counter[str] = Counter()
    blockers: list[dict[str, Any]] = []
    conditional_notes: list[dict[str, Any]] = []

    p_map = {p.id: p for p in participants}

    for vote in current_votes:
        if vote.option_set_version < decision.option_set_version:
            stale_version_votes += 1

        payload = vote.response_payload_json or {}
        method = vote.voting_method

        if method == VotingMethod.RANKED_CHOICE.value:
            ranked_ids = payload.get("ranked_option_ids") or (
                [vote.primary_option_id] if vote.primary_option_id else []
            )
            total_opts = max(len(options), 3)
            for idx, oid in enumerate(ranked_ids):
                if oid in scores:
                    scores[oid] += max(total_opts - idx, 1)
                    if idx == 0:
                        first_choice_counts[oid] += 1
        elif method == VotingMethod.APPROVAL.value:
            approved_ids = payload.get("approved_option_ids") or (
                [vote.primary_option_id] if vote.primary_option_id else []
            )
            for oid in approved_ids:
                if oid in scores:
                    scores[oid] += 1.0
                    approval_counts[oid] += 1
        elif method == VotingMethod.SCORE_RATING.value:
            ratings = payload.get("ratings") or {}
            for oid, rating_val in ratings.items():
                if oid in scores:
                    scores[oid] += float(rating_val)
            if vote.primary_option_id and vote.primary_option_id in first_choice_counts:
                first_choice_counts[vote.primary_option_id] += 1
        elif method == VotingMethod.AVAILABILITY.value:
            avail_ids = payload.get("available_option_ids") or (
                [vote.primary_option_id] if vote.primary_option_id else []
            )
            for oid in avail_ids:
                if oid in scores:
                    scores[oid] += 1.0
                    approval_counts[oid] += 1
        else:  # single_choice
            chosen = payload.get("option_id") or vote.primary_option_id
            if chosen in scores:
                scores[chosen] += 1.0
                first_choice_counts[chosen] += 1

        for reason in vote.structured_reasons_json or []:
            reason_counter[reason] += 1

        p_name = p_map[vote.participant_id].full_name if vote.participant_id in p_map else "Golfer"
        if vote.is_blocked or vote.hard_constraints_json or vote.date_constraints_json or vote.max_budget is not None:
            blockers.append(
                {
                    "participant_name": p_name,
                    "is_blocked": vote.is_blocked,
                    "max_budget": float(vote.max_budget) if vote.max_budget is not None else None,
                    "hard_constraints": vote.hard_constraints_json or [],
                    "date_constraints": vote.date_constraints_json or [],
                }
            )
        if vote.conditional_acceptance:
            conditional_notes.append(
                {
                    "participant_name": p_name,
                    "condition": vote.conditional_acceptance,
                }
            )

    tally_rows = [
        {
            "option_id": o.id,
            "label": o.label,
            "option_version": o.option_version,
            "is_late_addition": o.is_late_addition,
            "score": round(scores[o.id], 2),
            "first_choice_votes": first_choice_counts[o.id],
            "approvals": approval_counts[o.id],
        }
        for o in options
    ]
    tally_rows.sort(key=lambda r: (r["score"], r["first_choice_votes"]), reverse=True)

    voted_participant_ids = {v.participant_id for v in current_votes}
    eligible_participants = [p for p in participants if p.role != "guest"]
    not_responded = [
        {"participant_id": p.id, "full_name": p.full_name}
        for p in eligible_participants
        if p.id not in voted_participant_ids
    ]

    return {
        "voting_method": decision.voting_method,
        "option_set_version": decision.option_set_version,
        "tally": tally_rows,
        "participation": {
            "eligible_count": len(eligible_participants),
            "responded_count": len(voted_participant_ids),
            "stale_version_votes": stale_version_votes,
            "blocked_count": sum(1 for v in current_votes if v.is_blocked),
            "not_responded": not_responded,
        },
        "reasons_breakdown": [
            {"reason": k, "count": v} for k, v in reason_counter.most_common()
        ],
        "constraints_and_blockers": blockers,
        "conditional_acceptances": conditional_notes,
    }


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt
