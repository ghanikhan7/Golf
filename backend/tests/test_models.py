"""Tests verifying expanded BRD/PRD v2.0 SQLAlchemy domain models and constraints."""

from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import (
    AuditEvent,
    Decision,
    DecisionCategory,
    DecisionOption,
    DecisionRecord,
    DecisionStatus,
    FinancialReconciliation,
    Group,
    GroupMembership,
    ObligationStatus,
    Participant,
    ParticipantObligation,
    ParticipantRole,
    PaymentConfirmationStatus,
    PaymentRecord,
    PlatformRole,
    RSVPStatus,
    ScoreConflict,
    ScoreEvent,
    Trip,
    TripCostCommitment,
    TripStatus,
    User,
    Vote,
    VotingMethod,
)


def test_full_domain_model_graph_and_relationships(db_session: Session) -> None:
    """Create and traverse core BRD/PRD domain entities end-to-end."""
    user = User(
        email="graham.model@example.com",
        password_hash=hash_password("Pass1234!"),
        full_name="Graham Mercer",
        platform_role=PlatformRole.ORGANIZER.value,
        handicap_index=Decimal("7.4"),
    )
    db_session.add(user)
    db_session.flush()

    group = Group(
        name="Pinehurst Links Society",
        slug="pinehurst-links-society",
        description="Annual fall four-day buddy golf trip.",
        home_club="Country Club of North Carolina",
        captain_name="Graham Mercer",
        owner_user_id=user.id,
    )
    db_session.add(group)
    db_session.flush()

    db_session.add(
        GroupMembership(
            group_id=group.id,
            user_id=user.id,
            role=ParticipantRole.ORGANIZER.value,
        )
    )

    trip = Trip(
        group_id=group.id,
        title="2027 Pinehurst Invitational",
        destination="Pinehurst, NC",
        status=TripStatus.DECIDING.value,
        start_date=date(2027, 10, 14),
        end_date=date(2027, 10, 18),
        target_budget_per_player=Decimal("2400.00"),
        currency="USD",
    )
    db_session.add(trip)
    db_session.flush()

    captain = Participant(
        trip_id=trip.id,
        user_id=user.id,
        full_name="Graham Mercer",
        email="graham@example.com",
        role=ParticipantRole.ORGANIZER.value,
        rsvp_status=RSVPStatus.CONFIRMED.value,
        handicap_index=Decimal("7.4"),
    )
    player = Participant(
        trip_id=trip.id,
        full_name="Marcus Vance",
        email="marcus@example.com",
        role=ParticipantRole.GOLFER.value,
        rsvp_status=RSVPStatus.CONFIRMED.value,
        handicap_index=Decimal("12.1"),
    )
    db_session.add_all([captain, player])
    db_session.flush()

    decision = Decision(
        trip_id=trip.id,
        category=DecisionCategory.COURSE.value,
        title="Anchor Championship Round",
        status=DecisionStatus.OPEN.value,
        voting_method=VotingMethod.RANKED_CHOICE.value,
        option_set_version=1,
        deadline_at=datetime(2027, 4, 1, 18, 0, tzinfo=timezone.utc),
    )
    db_session.add(decision)
    db_session.flush()

    option_no2 = DecisionOption(
        decision_id=decision.id,
        label="Pinehurst No. 2",
        summary="Classic Donald Ross championship routing.",
        estimated_cost=Decimal("495.00"),
        source="Resort Quote",
    )
    db_session.add(option_no2)
    db_session.flush()

    vote = Vote(
        decision_id=decision.id,
        participant_id=captain.id,
        user_id=user.id,
        voting_method=VotingMethod.RANKED_CHOICE.value,
        option_set_version=1,
        primary_option_id=option_no2.id,
        response_payload_json={"ranked_option_ids": [option_no2.id]},
        structured_reasons_json=["course_quality"],
        group_note="Bucket-list anchor round.",
        organizer_only_note="Private organizer constraint note.",
    )
    db_session.add(vote)

    record = DecisionRecord(
        decision_id=decision.id,
        trip_id=trip.id,
        winning_option_id=option_no2.id,
        option_set_version=1,
        finalized_by_name="Graham Mercer",
        participation_summary_json={"responded_count": 1},
        tally_breakdown_json={"rows": []},
        reasons_summary_json={"top_reasons": []},
        constraints_and_blockers_json=[],
        unresolved_objections_json=[],
        organizer_rationale="Clear consensus on No. 2.",
        option_snapshot_json=[],
    )
    db_session.add(record)

    commitment = TripCostCommitment(
        trip_id=trip.id,
        title="Resort Hold Deposit",
        vendor_name="Pinehurst Resort",
        category="deposit",
        total_amount=Decimal("1000.00"),
        responsible_organizer="Graham Mercer",
    )
    db_session.add(commitment)
    db_session.flush()

    obligation = ParticipantObligation(
        trip_id=trip.id,
        cost_commitment_id=commitment.id,
        participant_id=player.id,
        title="Resort Hold Deposit",
        category="deposit",
        recipient_label="Graham Mercer",
        amount_due=Decimal("500.00"),
        status=ObligationStatus.DUE.value,
    )
    db_session.add(obligation)
    db_session.flush()

    payment = PaymentRecord(
        trip_id=trip.id,
        obligation_id=obligation.id,
        participant_id=player.id,
        payer_name="Marcus Vance",
        recipient_name="Graham Mercer",
        amount=Decimal("250.00"),
        payment_date=date(2027, 4, 1),
        method_label="Zelle",
        confirmation_status=PaymentConfirmationStatus.SUBMITTED.value,
    )
    db_session.add(payment)

    recon = FinancialReconciliation(
        trip_id=trip.id,
        total_committed_cost=Decimal("1000.00"),
        total_allocated_obligations=Decimal("1000.00"),
        total_organizer_funded=Decimal("0.00"),
        total_sponsorship=Decimal("0.00"),
        total_approved_unallocated=Decimal("0.00"),
        total_confirmed_paid=Decimal("0.00"),
        total_refunded_or_waived=Decimal("0.00"),
        variance_amount=Decimal("0.00"),
        within_tolerance=True,
        reconciled_by="Graham Mercer",
    )
    db_session.add(recon)

    db_session.add(
        ScoreEvent(
            trip_id=trip.id,
            round_key="r1",
            client_event_id="evt-1",
            player_name="Marcus Vance",
            hole_number=1,
            strokes=4,
            scorer_name="Graham Mercer",
        )
    )
    db_session.add(
        ScoreConflict(
            trip_id=trip.id,
            round_key="r1",
            player_name="Marcus Vance",
            hole_number=1,
            existing_strokes=4,
            competing_strokes=5,
            existing_scorer="Graham Mercer",
            competing_scorer="Marcus Vance",
        )
    )
    db_session.add(
        AuditEvent(
            group_id=group.id,
            trip_id=trip.id,
            actor_name="Graham Mercer",
            event_type="decision.created",
            entity_type="decision",
            entity_id=decision.id,
            summary="Opened Anchor Championship Round vote.",
        )
    )
    db_session.commit()

    db_session.refresh(group)
    assert len(group.trips) == 1
    assert len(group.memberships) == 1
    assert len(trip.participants) == 2
    assert len(trip.cost_commitments) == 1
    assert len(trip.obligations) == 1
    assert payment.squeez_processed is False
    assert obligation.is_simulated is True


def test_unique_constraints_prevent_duplicate_participant_and_group_membership(
    db_session: Session,
) -> None:
    """Enforce unique email per trip and unique user per group."""
    user = User(
        email="alex@example.com",
        password_hash=hash_password("Pass1234!"),
        full_name="Alex Cole",
    )
    db_session.add(user)
    db_session.flush()

    group = Group(name="Bandon Crew", slug="bandon-crew", captain_name="Alex Cole")
    db_session.add(group)
    db_session.flush()

    db_session.add(GroupMembership(group_id=group.id, user_id=user.id, role="organizer"))
    db_session.flush()

    db_session.add(GroupMembership(group_id=group.id, user_id=user.id, role="golfer"))
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()

    group2 = Group(name="Bandon Crew 2", slug="bandon-crew-2", captain_name="Alex Cole")
    db_session.add(group2)
    db_session.flush()
    trip = Trip(group_id=group2.id, title="Bandon Dunes 2027")
    db_session.add(trip)
    db_session.flush()

    db_session.add(Participant(trip_id=trip.id, full_name="Alex Cole", email="alex@example.com"))
    db_session.flush()
    db_session.add(Participant(trip_id=trip.id, full_name="Alex Two", email="alex@example.com"))
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()
