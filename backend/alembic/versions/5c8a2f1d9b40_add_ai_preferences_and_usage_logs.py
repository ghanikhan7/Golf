"""add_ai_preferences_and_usage_logs

Revision ID: 5c8a2f1d9b40
Revises: 2eb3f07e8aca
Create Date: 2026-12-10 23:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "5c8a2f1d9b40"
down_revision: Union[str, Sequence[str], None] = "2eb3f07e8aca"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add additive tables for DEC-012 Golfer Preferences and AI Usage / Quota Auditing."""
    op.create_table(
        "golfer_preference_items",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("category", sa.String(length=48), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("value", sa.String(length=280), nullable=False),
        sa.Column("source_type", sa.String(length=24), nullable=False, server_default="ai_extracted"),
        sa.Column("source_trip_id", sa.String(length=36), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["source_trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("golfer_preference_items", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_golfer_preference_items_source_trip_id"),
            ["source_trip_id"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_golfer_preference_items_status"),
            ["status"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_golfer_preference_items_user_id"),
            ["user_id"],
            unique=False,
        )

    op.create_table(
        "ai_usage_logs",
        sa.Column("user_id", sa.String(length=36), nullable=True),
        sa.Column("trip_id", sa.String(length=36), nullable=True),
        sa.Column("feature", sa.String(length=48), nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("model", sa.String(length=64), nullable=False),
        sa.Column("prompt_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("completion_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("ai_usage_logs", schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f("ix_ai_usage_logs_created_at"),
            ["created_at"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_ai_usage_logs_feature"),
            ["feature"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_ai_usage_logs_trip_id"),
            ["trip_id"],
            unique=False,
        )
        batch_op.create_index(
            batch_op.f("ix_ai_usage_logs_user_id"),
            ["user_id"],
            unique=False,
        )


def downgrade() -> None:
    """Remove additive AI tables."""
    with op.batch_alter_table("ai_usage_logs", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_ai_usage_logs_user_id"))
        batch_op.drop_index(batch_op.f("ix_ai_usage_logs_trip_id"))
        batch_op.drop_index(batch_op.f("ix_ai_usage_logs_feature"))
        batch_op.drop_index(batch_op.f("ix_ai_usage_logs_created_at"))
    op.drop_table("ai_usage_logs")

    with op.batch_alter_table("golfer_preference_items", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_golfer_preference_items_user_id"))
        batch_op.drop_index(batch_op.f("ix_golfer_preference_items_status"))
        batch_op.drop_index(batch_op.f("ix_golfer_preference_items_source_trip_id"))
    op.drop_table("golfer_preference_items")
