"""Domain model registry exporting Base, all ORM entities, and enums."""

from app.core.database import Base
from app.models.ai import AIUsageLog, GolferPreferenceItem
from app.models.audit import AuditEvent
from app.models.base import (
    AllocationMethod,
    DecisionCategory,
    DecisionStatus,
    GroupRole,
    LateOptionAction,
    ObligationStatus,
    ParticipantRole,
    PaymentConfirmationStatus,
    PlatformRole,
    RSVPStatus,
    TripStatus,
    VotingMethod,
)
from app.models.commitment import (
    FinancialReconciliation,
    ParticipantObligation,
    PaymentRecord,
    TripCostCommitment,
)
from app.models.decision import Decision, DecisionOption, DecisionRecord, Vote
from app.models.group import Group, GroupMembership
from app.models.invitation import GroupAnnouncement, SecureInvitation
from app.models.media import MediaAsset
from app.models.participant import Participant
from app.models.planning import (
    ItineraryItem,
    NotificationItem,
    RoomAssignment,
    SupportIssue,
    TravelDetail,
)
from app.models.play import GolfRound, ScoreConflict, ScoreEvent
from app.models.trip import Trip
from app.models.user import User

__all__ = [
    "AIUsageLog",
    "AllocationMethod",
    "AuditEvent",
    "Base",
    "Decision",
    "DecisionCategory",
    "DecisionOption",
    "DecisionRecord",
    "DecisionStatus",
    "FinancialReconciliation",
    "GolfRound",
    "GolferPreferenceItem",
    "Group",
    "GroupAnnouncement",
    "GroupMembership",
    "GroupRole",
    "ItineraryItem",
    "LateOptionAction",
    "MediaAsset",
    "NotificationItem",
    "ObligationStatus",
    "Participant",
    "ParticipantObligation",
    "ParticipantRole",
    "PaymentConfirmationStatus",
    "PaymentRecord",
    "PlatformRole",
    "RSVPStatus",
    "RoomAssignment",
    "ScoreConflict",
    "ScoreEvent",
    "SecureInvitation",
    "SupportIssue",
    "TravelDetail",
    "Trip",
    "TripCostCommitment",
    "TripStatus",
    "User",
    "Vote",
    "VotingMethod",
]
