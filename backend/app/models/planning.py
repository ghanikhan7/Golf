"""Planning, notifications, and operations support domain models."""

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin, utcnow

if TYPE_CHECKING:
    from app.models.trip import Trip


class ItineraryItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Time-zoned trip schedule item (round, lodging check-in, meal, travel, custom)."""

    __tablename__ = "itinerary_items"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    item_type: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str | None] = mapped_column(String(160), nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="America/New_York", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    assigned_participants_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="itinerary_items")


class RoomAssignment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Lodging property, room, bed capacity, and participant assignments (PLN-004)."""

    __tablename__ = "room_assignments"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    property_name: Mapped[str] = mapped_column(String(160), nullable=False)
    room_label: Mapped[str] = mapped_column(String(120), nullable=False)
    room_type: Mapped[str] = mapped_column(String(64), default="Double Queen", nullable=False)
    bed_capacity: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    occupants_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="room_assignments")


class TravelDetail(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Flight, arrival, departure, and ground ride coordination (BR-14 privacy scoped)."""

    __tablename__ = "travel_details"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("participants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_name: Mapped[str] = mapped_column(String(120), nullable=False)
    arrival_airport: Mapped[str | None] = mapped_column(String(16), nullable=True)
    flight_number: Mapped[str | None] = mapped_column(String(32), nullable=True)
    arrives_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    departs_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ride_group: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="travel_details")


class NotificationItem(UUIDPrimaryKeyMixin, Base):
    """Targeted notification for late options, overdue payments, or trip updates."""

    __tablename__ = "notifications"

    user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    trip_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    action_href: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
        index=True,
    )


class SupportIssue(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Operations support ticket / reported issue."""

    __tablename__ = "support_issues"

    trip_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    reported_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    severity: Mapped[str] = mapped_column(String(24), default="medium", nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
