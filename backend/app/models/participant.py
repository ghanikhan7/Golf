"""Participant domain model representing a trip invitee or confirmed golfer."""

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, ForeignKey, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import (
    ParticipantRole,
    RSVPStatus,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
)

if TYPE_CHECKING:
    from app.models.commitment import ParticipantObligation, PaymentRecord
    from app.models.decision import Vote
    from app.models.trip import Trip


class Participant(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Golfer or guest participating in or invited to a Trip."""

    __tablename__ = "participants"
    __table_args__ = (
        UniqueConstraint("trip_id", "email", name="uq_participant_trip_email"),
    )

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        String(32),
        default=ParticipantRole.GOLFER.value,
        nullable=False,
    )
    rsvp_status: Mapped[str] = mapped_column(
        String(32),
        default=RSVPStatus.INVITED.value,
        nullable=False,
    )
    handicap_index: Mapped[Decimal | None] = mapped_column(Numeric(4, 1), nullable=True)
    room_preference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    travel_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_waitlisted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    financial_exempt: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    exemption_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    exemption_approved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="participants")
    votes: Mapped[list["Vote"]] = relationship(
        "Vote",
        back_populates="participant",
        cascade="all, delete-orphan",
    )
    obligations: Mapped[list["ParticipantObligation"]] = relationship(
        "ParticipantObligation",
        back_populates="participant",
        cascade="all, delete-orphan",
    )
    payment_records: Mapped[list["PaymentRecord"]] = relationship(
        "PaymentRecord",
        back_populates="participant",
        cascade="all, delete-orphan",
    )
