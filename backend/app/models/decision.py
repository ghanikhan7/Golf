"""Decision, DecisionOption, Vote, and DecisionRecord models for Step 1 Decide."""

from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import (
    DecisionCategory,
    DecisionStatus,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    VotingMethod,
    utcnow,
)

if TYPE_CHECKING:
    from app.models.participant import Participant
    from app.models.trip import Trip


class Decision(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured decision workspace for a Trip (BR-02..BR-06)."""

    __tablename__ = "decisions"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    category: Mapped[str] = mapped_column(
        String(32),
        default=DecisionCategory.DESTINATION.value,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        default=DecisionStatus.OPEN.value,
        nullable=False,
    )
    voting_method: Mapped[str] = mapped_column(
        String(32),
        default=VotingMethod.RANKED_CHOICE.value,
        nullable=False,
    )
    option_set_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="America/New_York", nullable=False)
    late_option_pending: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    late_option_action: Mapped[str | None] = mapped_column(String(32), nullable=True)
    late_option_justification: Mapped[str | None] = mapped_column(Text, nullable=True)
    winning_option_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    finalized_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="decisions")
    options: Mapped[list["DecisionOption"]] = relationship(
        "DecisionOption",
        back_populates="decision",
        cascade="all, delete-orphan",
    )
    votes: Mapped[list["Vote"]] = relationship(
        "Vote",
        back_populates="decision",
        cascade="all, delete-orphan",
    )
    records: Mapped[list["DecisionRecord"]] = relationship(
        "DecisionRecord",
        back_populates="decision",
        cascade="all, delete-orphan",
    )


class DecisionOption(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Comparable destination/course/package option with source, expiry, and version (BR-02)."""

    __tablename__ = "decision_options"

    decision_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("decisions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    label: Mapped[str] = mapped_column(String(160), nullable=False)
    destination_region: Mapped[str | None] = mapped_column(String(160), nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    courses_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    resort_details_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    estimated_cost: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    travel_info_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    inclusions_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    exclusions_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    source: Mapped[str] = mapped_column(String(160), default="Organizer curated", nullable=False)
    added_by_name: Mapped[str] = mapped_column(String(120), default="Organizer", nullable=False)
    added_by_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    option_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_late_addition: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    metadata_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)

    decision: Mapped["Decision"] = relationship("Decision", back_populates="options")


class Vote(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Rich versioned participant vote capturing method, reasons, constraints, and note privacy (BR-03, BR-04)."""

    __tablename__ = "votes"

    decision_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("decisions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("participants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    voting_method: Mapped[str] = mapped_column(
        String(32),
        default=VotingMethod.RANKED_CHOICE.value,
        nullable=False,
    )
    option_set_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    primary_option_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("decision_options.id", ondelete="SET NULL"),
        nullable=True,
    )
    response_payload_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    structured_reasons_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    conditional_acceptance: Mapped[str | None] = mapped_column(Text, nullable=True)
    max_budget: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    date_constraints_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    hard_constraints_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    group_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    organizer_only_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    revision_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    superseded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    decision: Mapped["Decision"] = relationship("Decision", back_populates="votes")
    participant: Mapped["Participant"] = relationship("Participant", back_populates="votes")


class DecisionRecord(UUIDPrimaryKeyMixin, Base):
    """Immutable reproducible record created when a decision is finalized (BR-06, DEC-011)."""

    __tablename__ = "decision_records"

    decision_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("decisions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    winning_option_id: Mapped[str] = mapped_column(String(36), nullable=False)
    option_set_version: Mapped[int] = mapped_column(Integer, nullable=False)
    finalized_by_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    finalized_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    participation_summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    tally_breakdown_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    reasons_summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    constraints_and_blockers_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        nullable=False,
    )
    unresolved_objections_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        nullable=False,
    )
    organizer_rationale: Mapped[str] = mapped_column(Text, nullable=False)
    option_snapshot_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False)
    finalized_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )

    decision: Mapped["Decision"] = relationship("Decision", back_populates="records")
    trip: Mapped["Trip"] = relationship("Trip", back_populates="decision_records")
