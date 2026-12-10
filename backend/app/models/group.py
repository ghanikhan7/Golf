"""Group and GroupMembership domain models representing recurring golf crews."""

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, JSON, String, Text, UniqueConstraint, false as sa_false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import (
    GroupRole,
    ParticipantRole,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    utcnow,
)

if TYPE_CHECKING:
    from app.models.invitation import GroupAnnouncement, SecureInvitation
    from app.models.media import MediaAsset
    from app.models.trip import Trip
    from app.models.user import User


class Group(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persistent golf group owned by a Group Leader / Owner (BR-01)."""

    __tablename__ = "groups"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    home_club: Mapped[str | None] = mapped_column(String(120), nullable=True)
    captain_name: Mapped[str] = mapped_column(String(120), nullable=False)
    owner_user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    default_currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    house_rules_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    profile_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    allow_admins_manage_admins: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=sa_false(),
        nullable=False,
    )

    trips: Mapped[list["Trip"]] = relationship(
        "Trip",
        back_populates="group",
        cascade="all, delete-orphan",
    )
    memberships: Mapped[list["GroupMembership"]] = relationship(
        "GroupMembership",
        back_populates="group",
        cascade="all, delete-orphan",
    )
    invitations: Mapped[list["SecureInvitation"]] = relationship(
        "SecureInvitation",
        back_populates="group",
        cascade="all, delete-orphan",
    )
    announcements: Mapped[list["GroupAnnouncement"]] = relationship(
        "GroupAnnouncement",
        back_populates="group",
        cascade="all, delete-orphan",
    )
    media_assets: Mapped[list["MediaAsset"]] = relationship(
        "MediaAsset",
        back_populates="group",
        cascade="all, delete-orphan",
    )


class GroupMembership(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Membership linking a User to a persistent Group with owner/admin/invited_golfer role."""

    __tablename__ = "group_memberships"
    __table_args__ = (
        UniqueConstraint("group_id", "user_id", name="uq_group_membership_group_user"),
    )

    group_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("groups.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(
        String(32),
        default=ParticipantRole.GOLFER.value,
        nullable=False,
    )
    group_role: Mapped[str] = mapped_column(
        String(32),
        default=GroupRole.INVITED_GOLFER.value,
        server_default=GroupRole.INVITED_GOLFER.value,
        nullable=False,
    )
    can_manage_admins: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=sa_false(),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    group: Mapped["Group"] = relationship("Group", back_populates="memberships")
    user: Mapped["User"] = relationship("User", back_populates="memberships")
