"""Controlled, permission-scoped, strictly READ-ONLY tools for SQUEEZ AI orchestration.

Security invariants:
- Never expose Vote.organizer_only_note in any group-visible context (DEC-005 / DEC-011).
- Never expose individual ParticipantObligation or PaymentRecord rows in any AI context (FIN-017).
- Never mutate votes, decisions, scores, or financial balances (BR-15).
"""

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Decision,
    DecisionOption,
    DecisionRecord,
    GolferPreferenceItem,
    Group,
    MediaAsset,
    Participant,
    ScoreEvent,
    Trip,
    User,
    Vote,
)
from app.modules.commit.router import build_reconciliation_snapshot
from app.modules.decide.service import compute_tally_and_analysis

DEMO_INVENTORY_PACKAGES: list[dict[str, Any]] = [
    {
        "id": "pkg-pinehurst-signature",
        "name": "Pinehurst Founders Manor Package",
        "region": "North Carolina, USA",
        "resort": "The Carolina Hotel & Manor Suites",
        "courses": ["Pinehurst No. 2", "Pinehurst No. 4", "Pinehurst No. 8", "No. 10"],
        "estimated_cost_per_player": 2650,
        "nights": 4,
        "is_squeez_partner": True,
        "is_demo_data": True,
        "live_availability_verified": False,
        "highlights": "Classic walking courses, private manor dining, guaranteed caddie blocks (demo).",
    },
    {
        "id": "pkg-bandon-links",
        "name": "Bandon Pacific Links Immersion",
        "region": "Oregon Coast, USA",
        "resort": "Chrome Lake 4-Bedroom Cottages",
        "courses": ["Pacific Dunes", "Bandon Dunes", "Bandon Trails", "Sheep Ranch"],
        "estimated_cost_per_player": 2950,
        "nights": 4,
        "is_squeez_partner": True,
        "is_demo_data": True,
        "live_availability_verified": False,
        "highlights": "Pure walking links golf, coastal cottages, group shuttle transfers (demo).",
    },
    {
        "id": "pkg-streamsong-dunes",
        "name": "Streamsong Three-Course Sandhills Retreat",
        "region": "Central Florida, USA",
        "resort": "Streamsong Lodge",
        "courses": ["Streamsong Red", "Streamsong Blue", "Streamsong Black"],
        "estimated_cost_per_player": 2290,
        "nights": 3,
        "is_squeez_partner": True,
        "is_demo_data": True,
        "live_availability_verified": False,
        "highlights": "Value-forward walking dunes, short Orlando/Tampa flight access (demo).",
    },
    {
        "id": "pkg-kiawah-ocean",
        "name": "Kiawah Ocean Championship Escape",
        "region": "South Carolina, USA",
        "resort": "The Sanctuary & Oceanfront Villas",
        "courses": ["The Ocean Course", "Osprey Point", "Oak Point"],
        "estimated_cost_per_player": 2450,
        "nights": 4,
        "is_squeez_partner": True,
        "is_demo_data": True,
        "live_availability_verified": False,
        "highlights": "Direct CHS airport access, championship oceanfront course, villa stays (demo).",
    },
    {
        "id": "pkg-scottsdale-external",
        "name": "Scottsdale Desert Public Links (External Alternative)",
        "region": "Arizona, USA",
        "resort": "Independent Scottsdale Villas (Non-Partner)",
        "courses": ["We-Ko-Pa Saguaro", "Troon North Monument", "Grayhawk Raptor"],
        "estimated_cost_per_player": 2150,
        "nights": 3,
        "is_squeez_partner": False,
        "is_demo_data": True,
        "live_availability_verified": False,
        "highlights": "Non-partner external benchmark with frequent direct flights to PHX (demo).",
    },
]


def get_trip_context(db: Session, trip: Trip) -> dict[str, Any]:
    """Read-only trip & group summary without any private financial records."""
    group = db.get(Group, trip.group_id)
    participants = list(
        db.scalars(select(Participant).where(Participant.trip_id == trip.id)).all()
    )
    confirmed_count = sum(1 for p in participants if p.rsvp_status == "confirmed")
    pending_count = sum(
        1 for p in participants if p.rsvp_status in {"invited", "viewed", "interested", "waitlisted"}
    )
    declined_count = sum(1 for p in participants if p.rsvp_status == "declined")

    return {
        "trip_id": trip.id,
        "trip_title": trip.title,
        "group_name": group.name if group else "Golf Group",
        "status": trip.status,
        "is_archived": bool(trip.is_archived),
        "destination": trip.destination or "Undecided (voting open)",
        "golf_course_summary": trip.golf_course_summary,
        "accommodation_summary": trip.accommodation_summary,
        "proposed_dates": trip.proposed_dates_json or [],
        "start_date": trip.start_date.isoformat() if trip.start_date else None,
        "end_date": trip.end_date.isoformat() if trip.end_date else None,
        "target_budget_per_player": (
            float(trip.target_budget_per_player)
            if trip.target_budget_per_player is not None
            else None
        ),
        "trip_character": trip.trip_character,
        "roster_counts": {
            "total_entries": len(participants),
            "confirmed": confirmed_count,
            "pending_or_interested": pending_count,
            "declined": declined_count,
        },
    }


def get_decision_context(
    db: Session,
    decision: Decision,
    *,
    audience: str,
) -> dict[str, Any]:
    """Read-only decision context strictly enforcing DEC-005 / DEC-011 private-note boundaries.

    - audience='group': Physically omits ALL organizer_only_note fields.
    - audience='organizer': Includes unattributed private-note list for abstract theme synthesis ONLY.
    """
    options = list(
        db.scalars(
            select(DecisionOption)
            .where(DecisionOption.decision_id == decision.id)
            .order_by(DecisionOption.created_at.asc())
        ).all()
    )
    current_votes = list(
        db.scalars(
            select(Vote)
            .where(Vote.decision_id == decision.id, Vote.is_current.is_(True))
            .order_by(Vote.created_at.asc())
        ).all()
    )
    participants = list(
        db.scalars(select(Participant).where(Participant.trip_id == decision.trip_id)).all()
    )
    analysis = compute_tally_and_analysis(db, decision, options, current_votes, participants)

    group_notes = [v.group_note.strip() for v in current_votes if v.group_note and v.group_note.strip()]
    context: dict[str, Any] = {
        "decision_id": decision.id,
        "title": decision.title,
        "category": decision.category,
        "status": decision.status,
        "voting_method": decision.voting_method,
        "option_set_version": decision.option_set_version,
        "late_option_pending": bool(decision.late_option_pending),
        "options": [
            {
                "id": o.id,
                "label": o.label,
                "region": o.destination_region,
                "estimated_cost": float(o.estimated_cost) if o.estimated_cost is not None else None,
                "courses": o.courses_json or [],
                "is_late_addition": bool(o.is_late_addition),
                "source": o.source,
            }
            for o in options
        ],
        "tally": analysis["tally"],
        "participation": analysis["participation"],
        "top_reasons": analysis.get("reasons_breakdown") or [],
        "blockers": [
            {
                "is_blocked": bool(b.get("is_blocked", False)),
                "max_budget": b.get("max_budget"),
                "hard_constraints": b.get("hard_constraints") or [],
                "date_constraints": b.get("date_constraints") or [],
            }
            for b in analysis.get("constraints_and_blockers") or []
        ],
        "conditional_preferences": [
            {
                "condition": c.get("condition") or c.get("conditional_acceptance") or "",
            }
            for c in analysis.get("conditional_acceptances") or []
            if c.get("condition") or c.get("conditional_acceptance")
        ],
        "group_visible_notes": group_notes,
    }

    if audience == "organizer":
        # Unattributed private notes ONLY for Owner/Admin brief (never include voter names!)
        unattributed_private = [
            v.organizer_only_note.strip()
            for v in current_votes
            if v.organizer_only_note and v.organizer_only_note.strip()
        ]
        context["organizer_private_notes_unattributed"] = unattributed_private
        context["private_notes_count"] = len(unattributed_private)
    else:
        context["private_notes_count"] = 0

    return context


def get_golfer_preferences(db: Session, user: User) -> dict[str, Any]:
    """Return active reusable preferences strictly if user has enabled preference_reuse_consent."""
    if not user.preference_reuse_consent:
        return {
            "consent_granted": False,
            "active_preferences": [],
            "profile_summary": {},
        }
    items = list(
        db.scalars(
            select(GolferPreferenceItem)
            .where(
                GolferPreferenceItem.user_id == user.id,
                GolferPreferenceItem.status == "active",
            )
            .order_by(GolferPreferenceItem.created_at.desc())
        ).all()
    )
    return {
        "consent_granted": True,
        "active_preferences": [
            {"category": i.category, "label": i.label, "value": i.value, "source": i.source_type}
            for i in items
        ],
        "profile_summary": {
            "home_airport": user.home_airport,
            "budget_range": user.budget_range,
            "golf_experience": user.golf_experience,
            "preferred_destinations": user.preferred_destinations_json or [],
        },
    }


def search_available_demo_packages(
    target_budget: float | None = None,
    trip_character: str | None = None,
) -> list[dict[str, Any]]:
    """Return curated demo packages + external benchmark with transparent budget match notes."""
    results = []
    for pkg in DEMO_INVENTORY_PACKAGES:
        price = pkg["estimated_cost_per_player"]
        budget_note = (
            f"Within ${target_budget:,.0f} target budget"
            if target_budget is not None and price <= target_budget
            else (
                f"${price - target_budget:,.0f} above ${target_budget:,.0f} target budget"
                if target_budget is not None
                else "Estimated demo pricing"
            )
        )
        results.append(
            {
                **pkg,
                "budget_fit_note": budget_note,
                "character_context": trip_character or "General group trip",
            }
        )
    return results


def get_approved_recap_facts(db: Session, trip: Trip) -> dict[str, Any]:
    """Gather strictly verified, non-private stored facts with traceable fact_ids (MEM-002)."""
    facts: list[dict[str, str]] = []

    facts.append(
        {
            "fact_id": f"trip:{trip.id}:status",
            "category": "trip",
            "statement": (
                f"Trip '{trip.title}' ({trip.destination or 'Destination TBD'}) is currently "
                f"in status '{trip.status}' (archived={bool(trip.is_archived)})."
            ),
        }
    )

    if trip.start_date and trip.end_date:
        facts.append(
            {
                "fact_id": f"trip:{trip.id}:dates",
                "category": "dates",
                "statement": f"Trip dates: {trip.start_date.isoformat()} to {trip.end_date.isoformat()}.",
            }
        )

    records = list(
        db.scalars(select(DecisionRecord).where(DecisionRecord.trip_id == trip.id)).all()
    )
    for rec in records:
        opt = db.get(DecisionOption, rec.winning_option_id)
        opt_label = opt.label if opt else rec.winning_option_id
        facts.append(
            {
                "fact_id": f"decision_record:{rec.id}",
                "category": "decision",
                "statement": (
                    f"Finalized winning option '{opt_label}' by {rec.finalized_by_name}: "
                    f"{rec.organizer_rationale}"
                ),
            }
        )

    score_events = list(
        db.scalars(select(ScoreEvent).where(ScoreEvent.trip_id == trip.id)).all()
    )
    if trip.is_archived and score_events:
        by_player: dict[str, dict[str, int]] = {}
        for ev in score_events:
            entry = by_player.setdefault(ev.player_name, {"holes": 0, "strokes": 0})
            entry["holes"] += 1
            entry["strokes"] += ev.strokes
        ranked = sorted(
            by_player.items(),
            key=lambda kv: (-kv[1]["holes"], kv[1]["strokes"]),
        )
        for idx, (name, stats) in enumerate(ranked[:3], start=1):
            facts.append(
                {
                    "fact_id": f"score_summary:{trip.id}:rank_{idx}",
                    "category": "golf_result",
                    "statement": (
                        f"Archived recorded leader #{idx}: {name} "
                        f"({stats['gross_strokes'] if 'gross_strokes' in stats else stats['strokes']} gross strokes across {stats['holes']} recorded holes)."
                    ),
                }
            )
    elif not trip.is_archived:
        facts.append(
            {
                "fact_id": f"trip:{trip.id}:no_final_champion",
                "category": "golf_result",
                "statement": (
                    "Trip is still active; no official champion or final competition results exist yet. "
                    "Do NOT invent any winner or final score."
                ),
            }
        )

    media_items = list(
        db.scalars(select(MediaAsset).where(MediaAsset.trip_id == trip.id)).all()
    )
    for m in media_items[:5]:
        if m.caption:
            facts.append(
                {
                    "fact_id": f"media:{m.id}",
                    "category": "photo",
                    "statement": f"Approved trip photo caption: '{m.caption}' (uploaded by {m.uploaded_by_name}).",
                }
            )

    # Aggregate-only financial closure summary (NEVER individual player obligations or payments)
    snap = build_reconciliation_snapshot(db, trip)
    facts.append(
        {
            "fact_id": f"reconciliation:{trip.id}:aggregate",
            "category": "financial_aggregate",
            "statement": (
                f"Aggregate trip commitment: ${snap['total_committed_cost']:,.2f} committed, "
                f"${snap['total_confirmed_paid']:,.2f} confirmed collected, "
                f"variance ${snap['variance_amount']:,.2f} "
                f"({'within' if snap['within_tolerance'] else 'above'} ${snap['tolerance']:,.2f} tolerance)."
            ),
        }
    )

    return {
        "trip_id": trip.id,
        "trip_title": trip.title,
        "is_archived": bool(trip.is_archived),
        "verified_facts": facts,
    }
