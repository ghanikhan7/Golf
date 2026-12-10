"""Trip domain model representing a single golf trip through its full lifecycle."""

from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, TripStatus, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.audit import AuditEvent
    from app.models.commitment import (
        FinancialReconciliation,
        ParticipantObligation,
        PaymentRecord,
        TripCostCommitment,
    )
    from app.models.decision import Decision, DecisionRecord
    from app.models.group import Group
    from app.models.participant import Participant
    from app.models.planning import ItineraryItem, RoomAssignment, TravelDetail


class Trip(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Golf trip belonging to a single persistent Group (BR-01)."""

    __tablename__ = "trips"

    group_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    destination: Mapped[str | None] = mapped_column(String(160), nullable=True)
    status: Mapped[str] = mapped_column(
        String(32),
        default=TripStatus.DRAFTING.value,
        nullable=False,
        index=True,
    )
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    proposed_dates_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    trip_character: Mapped[str | None] = mapped_column(String(120), nullable=True)
    target_budget_per_player: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 2),
        nullable=True,
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    preferences_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    reconciliation_tolerance: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("1.00"),
        nullable=False,
    )
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    accommodation_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    golf_course_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_recap_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    approved_recap_body: Mapped[str | None] = mapped_column(Text, nullable=True)
    recap_approved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    recap_approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    group: Mapped["Group"] = relationship("Group", back_populates="trips")
    participants: Mapped[list["Participant"]] = relationship(
        "Participant",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    decisions: Mapped[list["Decision"]] = relationship(
        "Decision",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    decision_records: Mapped[list["DecisionRecord"]] = relationship(
        "DecisionRecord",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    cost_commitments: Mapped[list["TripCostCommitment"]] = relationship(
        "TripCostCommitment",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    obligations: Mapped[list["ParticipantObligation"]] = relationship(
        "ParticipantObligation",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    payment_records: Mapped[list["PaymentRecord"]] = relationship(
        "PaymentRecord",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    reconciliations: Mapped[list["FinancialReconciliation"]] = relationship(
        "FinancialReconciliation",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    itinerary_items: Mapped[list["ItineraryItem"]] = relationship(
        "ItineraryItem",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    room_assignments: Mapped[list["RoomAssignment"]] = relationship(
        "RoomAssignment",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    travel_details: Mapped[list["TravelDetail"]] = relationship(
        "TravelDetail",
        back_populates="trip",
        cascade="all, delete-orphan",
    )
    audit_events: Mapped[list["AuditEvent"]] = relationship(
        "AuditEvent",
        back_populates="trip",
    )
