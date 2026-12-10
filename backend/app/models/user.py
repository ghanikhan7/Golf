"""User account and golfer preference profile domain model."""

from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import PlatformRole, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.group import GroupMembership


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Registered user or demo persona with golfer profile and preferences."""

    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    platform_role: Mapped[str] = mapped_column(
        String(32),
        default=PlatformRole.GOLFER.value,
        nullable=False,
        index=True,
    )
    handicap_index: Mapped[Decimal | None] = mapped_column(Numeric(4, 1), nullable=True)
    golf_experience: Mapped[str | None] = mapped_column(String(64), nullable=True)
    home_airport: Mapped[str | None] = mapped_column(String(16), nullable=True)
    budget_range: Mapped[str | None] = mapped_column(String(64), nullable=True)
    preferred_destinations_json: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    travel_preferences_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    golf_preferences_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    preference_reuse_consent: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_demo_account: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    reset_token: Mapped[str | None] = mapped_column(String(120), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)

    memberships: Mapped[list["GroupMembership"]] = relationship(
        "GroupMembership",
        back_populates="user",
        cascade="all, delete-orphan",
    )
