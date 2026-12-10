"""Append-only ScoreEvent and ScoreConflict models for Step 3 Play (BR-12, SCR-001, SCR-002)."""

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import UUIDPrimaryKeyMixin, utcnow


class GolfRound(UUIDPrimaryKeyMixin, Base):
    """Persisted trip golf round with frozen ruleset version (BR-13)."""

    __tablename__ = "golf_rounds"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    round_key: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    course_name: Mapped[str] = mapped_column(String(160), nullable=False)
    game_format: Mapped[str] = mapped_column(String(120), nullable=False)
    ruleset_version: Mapped[str] = mapped_column(String(32), default="v1.0 (Frozen)", nullable=False)
    created_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )


class ScoreEvent(UUIDPrimaryKeyMixin, Base):
    """Append-only score assertion synced from offline or online scorecard."""

    __tablename__ = "score_events"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    round_key: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    client_event_id: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    player_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hole_number: Mapped[int] = mapped_column(Integer, nullable=False)
    strokes: Mapped[int] = mapped_column(Integer, nullable=False)
    scorer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    device_id: Mapped[str] = mapped_column(String(80), default="web-local", nullable=False)
    ruleset_version: Mapped[str] = mapped_column(String(32), default="v1.0", nullable=False)
    is_simulated: Mapped[bool] = mapped_column(default=True, nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )


class ScoreConflict(UUIDPrimaryKeyMixin, Base):
    """Competing score assertion requiring explicit audited resolution (SCR-002)."""

    __tablename__ = "score_conflicts"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    round_key: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    player_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hole_number: Mapped[int] = mapped_column(Integer, nullable=False)
    existing_strokes: Mapped[int] = mapped_column(Integer, nullable=False)
    competing_strokes: Mapped[int] = mapped_column(Integer, nullable=False)
    existing_scorer: Mapped[str] = mapped_column(String(120), nullable=False)
    competing_scorer: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)
    resolved_strokes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    resolution_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    payload_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )
