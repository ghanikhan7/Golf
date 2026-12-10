"""Financial domain models per BRD/PRD Section 13:
TripCostCommitment, ParticipantObligation, PaymentRecord, FinancialReconciliation.
SQUEEZ never holds/moves funds (BR-10) and never models payment status as a boolean.
"""

from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import (
    AllocationMethod,
    ObligationStatus,
    PaymentConfirmationStatus,
    TimestampMixin,
    UUIDPrimaryKeyMixin,
    utcnow,
)

if TYPE_CHECKING:
    from app.models.participant import Participant
    from app.models.trip import Trip


class TripCostCommitment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Confirmed vendor or group cost commitment (FIN-001)."""

    __tablename__ = "trip_cost_commitments"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    vendor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    deposit_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    non_refundable_after: Mapped[date | None] = mapped_column(Date, nullable=True)
    cancellation_terms: Mapped[str | None] = mapped_column(Text, nullable=True)
    responsible_organizer: Mapped[str] = mapped_column(String(120), nullable=False)
    organizer_fronted_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    sponsorship_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    approved_unallocated_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    allocation_method: Mapped[str] = mapped_column(
        String(32),
        default=AllocationMethod.EQUAL.value,
        nullable=False,
    )
    is_allocated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_at_risk: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="cost_commitments")
    obligations: Mapped[list["ParticipantObligation"]] = relationship(
        "ParticipantObligation",
        back_populates="cost_commitment",
        cascade="all, delete-orphan",
    )


class ParticipantObligation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Player-specific itemized obligation using the 9 audited PRD statuses (BR-08, FIN-002)."""

    __tablename__ = "participant_obligations"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    cost_commitment_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("trip_cost_commitments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    participant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("participants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(48), nullable=False)
    recipient_label: Mapped[str] = mapped_column(String(160), nullable=False)
    amount_due: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    amount_paid: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    refunded_amount: Mapped[Decimal] = mapped_column(
        Numeric(10, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(
        String(32),
        default=ObligationStatus.CONFIRMED.value,
        nullable=False,
        index=True,
    )
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_deposit: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    allocation_basis: Mapped[str] = mapped_column(String(64), default="equal", nullable=False)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="obligations")
    cost_commitment: Mapped["TripCostCommitment | None"] = relationship(
        "TripCostCommitment",
        back_populates="obligations",
    )
    participant: Mapped["Participant"] = relationship(
        "Participant",
        back_populates="obligations",
    )
    payment_records: Mapped[list["PaymentRecord"]] = relationship(
        "PaymentRecord",
        back_populates="obligation",
        cascade="all, delete-orphan",
    )


class PaymentRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """External payment assertion recorded without SQUEEZ holding/moving funds (BR-10, FIN-006)."""

    __tablename__ = "payment_records"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    obligation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("participant_obligations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("participants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    payer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    recipient_name: Mapped[str] = mapped_column(String(120), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    payment_date: Mapped[date] = mapped_column(Date, nullable=False)
    method_label: Mapped[str] = mapped_column(String(64), nullable=False)
    external_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    evidence_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    confirmation_status: Mapped[str] = mapped_column(
        String(32),
        default=PaymentConfirmationStatus.SUBMITTED.value,
        nullable=False,
        index=True,
    )
    confirmed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dispute_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    squeez_processed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    trip: Mapped["Trip"] = relationship("Trip", back_populates="payment_records")
    obligation: Mapped["ParticipantObligation"] = relationship(
        "ParticipantObligation",
        back_populates="payment_records",
    )
    participant: Mapped["Participant"] = relationship(
        "Participant",
        back_populates="payment_records",
    )


class FinancialReconciliation(UUIDPrimaryKeyMixin, Base):
    """Trip financial reconciliation comparing committed costs, obligations, and payments (BR-09, FIN-014)."""

    __tablename__ = "financial_reconciliations"

    trip_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("trips.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    total_committed_cost: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_allocated_obligations: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_organizer_funded: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_sponsorship: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_approved_unallocated: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_confirmed_paid: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    total_refunded_or_waived: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    variance_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    within_tolerance: Mapped[bool] = mapped_column(Boolean, nullable=False)
    summary_json: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    reconciled_by: Mapped[str] = mapped_column(String(120), nullable=False)
    reconciled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )

    trip: Mapped["Trip"] = relationship("Trip", back_populates="reconciliations")
