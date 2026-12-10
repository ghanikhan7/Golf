"""Pydantic schemas for Step 2 Financial Commitments, Obligations, Payments, and Reconciliation."""

from datetime import date
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field


class CostCommitmentCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    vendor_name: str = Field(min_length=2, max_length=160)
    category: str = "lodging"
    total_amount: Decimal = Field(gt=0)
    deposit_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    due_date: date | None = None
    non_refundable_after: date | None = None
    cancellation_terms: str | None = None
    organizer_fronted_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    sponsorship_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    approved_unallocated_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    allocation_method: str = "equal"
    notes: str | None = None


class AllocateCommitmentRequest(BaseModel):
    allocation_method: str = "equal"
    participant_ids: list[str] | None = None
    exact_amounts: dict[str, Decimal] | None = None
    percentages: dict[str, Decimal] | None = None
    shares: dict[str, Decimal] | None = None
    due_date: date | None = None
    is_deposit: bool = False
    preview_only: bool = False


class ObligationStatusUpdateRequest(BaseModel):
    status: str
    reason: str = Field(min_length=3)
    refunded_amount: Decimal | None = Field(default=None, ge=0)


class PaymentRecordCreateRequest(BaseModel):
    amount: Decimal = Field(gt=0)
    payment_date: date
    method_label: str = Field(min_length=2, max_length=64)
    recipient_name: str = Field(min_length=2, max_length=120)
    external_reference: str | None = Field(default=None, max_length=120)
    evidence_note: str | None = None


class PaymentConfirmRequest(BaseModel):
    action: str  # confirm | reject | dispute
    reason: str | None = None


class ReconcileRequest(BaseModel):
    notes: str | None = None
    extra_summary: dict[str, Any] | None = None
