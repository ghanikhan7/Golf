"""Shared model mixins, UUID/timestamp helpers, and BRD/PRD domain enums."""

from datetime import datetime, timezone
from enum import Enum
import uuid

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column


def generate_uuid() -> str:
    """Return a string UUID4 primary key compatible with SQLite and PostgreSQL."""
    return str(uuid.uuid4())


def utcnow() -> datetime:
    """Return current timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class UUIDPrimaryKeyMixin:
    """Mixin supplying a string UUID primary key column."""

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=generate_uuid)


class TimestampMixin:
    """Mixin supplying UTC created_at and updated_at columns."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        nullable=False,
    )


class PlatformRole(str, Enum):
    """Role-aware personas defined in BRD/PRD v2.0."""

    ORGANIZER = "organizer"
    CO_ORGANIZER = "co_organizer"
    TREASURER = "treasurer"
    CAPTAIN = "captain"
    GOLFER = "golfer"
    GUEST = "guest"
    OPERATIONS = "operations"


class GroupRole(str, Enum):
    """Three canonical group-level access roles."""

    OWNER = "owner"
    ADMIN = "admin"
    INVITED_GOLFER = "invited_golfer"


class TripStatus(str, Enum):
    """Lifecycle stages for a golf trip."""

    DRAFTING = "drafting"
    DECIDING = "deciding"
    COMMITTING = "committing"
    PLANNING = "planning"
    PLAYING = "playing"
    RECONCILING = "reconciling"
    CLOSED = "closed"


class ParticipantRole(str, Enum):
    """Role of a participant within a trip or group."""

    ORGANIZER = "organizer"
    CO_ORGANIZER = "co_organizer"
    TREASURER = "treasurer"
    CAPTAIN = "captain"
    GOLFER = "golfer"
    GUEST = "guest"


class RSVPStatus(str, Enum):
    """Attendance states defined in PLN-001."""

    INVITED = "invited"
    VIEWED = "viewed"
    INTERESTED = "interested"
    CONFIRMED = "confirmed"
    DECLINED = "declined"
    WAITLISTED = "waitlisted"


class DecisionCategory(str, Enum):
    """Domain category for a structured trip decision."""

    DESTINATION = "destination"
    DATES = "dates"
    COURSE = "course"
    LODGING = "lodging"
    FORMAT = "format"
    BUDGET = "budget"


class DecisionStatus(str, Enum):
    """Resolution states of a structured trip decision."""

    OPEN = "open"
    EXTENDED = "extended"
    REOPENED = "reopened"
    FINALIZED = "finalized"
    CANCELLED = "cancelled"


class VotingMethod(str, Enum):
    """Supported voting methods defined in DEC-003."""

    SINGLE_CHOICE = "single_choice"
    APPROVAL = "approval"
    RANKED_CHOICE = "ranked_choice"
    SCORE_RATING = "score_rating"
    AVAILABILITY = "availability"


class LateOptionAction(str, Enum):
    """Organizer resolution action when a material option arrives after voting opens (BR-05)."""

    REOPEN = "reopen"
    EXTEND = "extend"
    NO_REVOTE_JUSTIFIED = "no_revote_justified"


class ObligationStatus(str, Enum):
    """All 9 audited obligation statuses defined in BR-08 / FIN-011."""

    ESTIMATED = "estimated"
    CONFIRMED = "confirmed"
    DUE = "due"
    PARTIALLY_PAID = "partially_paid"
    PAID = "paid"
    OVERDUE = "overdue"
    WAIVED = "waived"
    REFUNDED = "refunded"
    DISPUTED = "disputed"


class PaymentConfirmationStatus(str, Enum):
    """Confirmation state for external payment records (FIN-008)."""

    SUBMITTED = "submitted"
    CONFIRMED = "confirmed"
    REJECTED = "rejected"
    DISPUTED = "disputed"
    REFUNDED = "refunded"


class AllocationMethod(str, Enum):
    """Supported cost allocation methods defined in FIN-003."""

    EQUAL = "equal"
    EXACT = "exact"
    PERCENTAGE = "percentage"
    SHARES = "shares"
    ROOM_TYPE = "room_type"
    NIGHTS = "nights"
    ROUNDS_PLAYED = "rounds_played"
    SELECTED_PARTICIPANTS = "selected_participants"
