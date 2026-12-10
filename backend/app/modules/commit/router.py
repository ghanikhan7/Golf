"""Step 2 Financial Allocation, External Payment Records, Exposure, and Reconciliation routes."""

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
import re

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import is_trip_admin_or_owner, resolve_group_role
from app.core.security import FINANCIAL_ADMIN_ROLES, get_current_user, is_guest_role
from app.models import (
    AllocationMethod,
    FinancialReconciliation,
    Group,
    GroupRole,
    NotificationItem,
    ObligationStatus,
    Participant,
    ParticipantObligation,
    PaymentConfirmationStatus,
    PaymentRecord,
    RSVPStatus,
    Trip,
    TripCostCommitment,
    User,
)
from app.modules.commit.schemas import (
    AllocateCommitmentRequest,
    CostCommitmentCreateRequest,
    ObligationStatusUpdateRequest,
    PaymentConfirmRequest,
    PaymentRecordCreateRequest,
    ReconcileRequest,
)

router = APIRouter(tags=["commit-and-pay"])

VALID_OBLIGATION_STATUSES = {s.value for s in ObligationStatus}
VALID_ALLOCATION_METHODS = {m.value for m in AllocationMethod}
RAW_CREDENTIAL_PATTERN = re.compile(r"\b(?:\d[ -]*?){13,19}\b")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _reject_raw_credentials(text: str | None) -> None:
    if text and RAW_CREDENTIAL_PATTERN.search(text):
        raise AppError(
            "CREDENTIALS_PROHIBITED",
            "Raw bank account or payment card numbers are prohibited (FIN-006 / BR-10).",
            400,
        )


def _compute_allocations(
    commitment: TripCostCommitment,
    targets: list[Participant],
    payload: AllocateCommitmentRequest,
) -> list[tuple[Participant, Decimal]]:
    allocatable = _q2(
        commitment.total_amount
        - commitment.organizer_fronted_amount
        - commitment.sponsorship_amount
        - commitment.approved_unallocated_amount
    )
    if allocatable < Decimal("0.00"):
        raise AppError("INVALID_ALLOCATION", "Offsets exceed committed vendor cost.", 400)
    if not targets:
        raise AppError("NO_TARGET_PARTICIPANTS", "No eligible non-exempt participants found.", 400)

    method = payload.allocation_method
    if method not in VALID_ALLOCATION_METHODS:
        raise AppError("INVALID_METHOD", f"Unsupported allocation method '{method}'.", 400)

    results: list[tuple[Participant, Decimal]] = []

    if method == AllocationMethod.EXACT.value:
        exact_map = payload.exact_amounts or {}
        total_given = _q2(sum((Decimal(str(exact_map.get(p.id, 0))) for p in targets), Decimal("0.00")))
        if abs(total_given - allocatable) > Decimal("1.00"):
            raise AppError(
                "ALLOCATION_MISMATCH",
                f"Exact amounts ({total_given}) do not reconcile to allocatable amount ({allocatable}).",
                400,
            )
        for p in targets:
            results.append((p, _q2(Decimal(str(exact_map.get(p.id, 0))))))
        return results

    if method == AllocationMethod.PERCENTAGE.value:
        pct_map = payload.percentages or {}
        pct_sum = sum((Decimal(str(pct_map.get(p.id, 0))) for p in targets), Decimal("0.00"))
        if abs(pct_sum - Decimal("100")) > Decimal("0.5"):
            raise AppError("PERCENTAGE_MISMATCH", "Percentages must sum to 100%.", 400)
        running = Decimal("0.00")
        for idx, p in enumerate(targets):
            if idx == len(targets) - 1:
                amt = _q2(allocatable - running)
            else:
                amt = _q2(allocatable * Decimal(str(pct_map.get(p.id, 0))) / Decimal("100"))
                running += amt
            results.append((p, amt))
        return results

    if method == AllocationMethod.SHARES.value:
        share_map = payload.shares or {p.id: Decimal("1") for p in targets}
        total_shares = sum((Decimal(str(share_map.get(p.id, 1))) for p in targets), Decimal("0.00"))
        if total_shares <= 0:
            raise AppError("INVALID_SHARES", "Total shares must be greater than zero.", 400)
        running = Decimal("0.00")
        for idx, p in enumerate(targets):
            if idx == len(targets) - 1:
                amt = _q2(allocatable - running)
            else:
                amt = _q2(allocatable * Decimal(str(share_map.get(p.id, 1))) / total_shares)
                running += amt
            results.append((p, amt))
        return results

    # Default: equal split across selected/confirmed targets with penny-exact remainder on last
    n = len(targets)
    base = _q2(allocatable / Decimal(n))
    running = Decimal("0.00")
    for idx, p in enumerate(targets):
        if idx == n - 1:
            amt = _q2(allocatable - running)
        else:
            amt = base
            running += base
        results.append((p, amt))
    return results


def build_reconciliation_snapshot(db: Session, trip: Trip) -> dict:
    """Compute live FinancialReconciliation metrics for a trip (BR-09, FIN-014)."""
    commitments = db.scalars(
        select(TripCostCommitment).where(TripCostCommitment.trip_id == trip.id)
    ).all()
    obligations = db.scalars(
        select(ParticipantObligation).where(ParticipantObligation.trip_id == trip.id)
    ).all()
    payments = db.scalars(
        select(PaymentRecord).where(PaymentRecord.trip_id == trip.id)
    ).all()

    total_committed = _q2(sum((c.total_amount for c in commitments), Decimal("0.00")))
    total_fronted = _q2(sum((c.organizer_fronted_amount for c in commitments), Decimal("0.00")))
    total_sponsorship = _q2(sum((c.sponsorship_amount for c in commitments), Decimal("0.00")))
    total_approved_unalloc = _q2(sum((c.approved_unallocated_amount for c in commitments), Decimal("0.00")))

    total_allocated = _q2(
        sum(
            (o.amount_due for o in obligations if o.status != ObligationStatus.WAIVED.value),
            Decimal("0.00"),
        )
    )
    total_confirmed_paid = _q2(
        sum(
            (
                pr.amount
                for pr in payments
                if pr.confirmation_status == PaymentConfirmationStatus.CONFIRMED.value
            ),
            Decimal("0.00"),
        )
    )
    total_refunded_waived = _q2(
        sum(
            (
                o.refunded_amount + (o.amount_due if o.status == ObligationStatus.WAIVED.value else Decimal("0.00"))
                for o in obligations
            ),
            Decimal("0.00"),
        )
    )
    total_overdue = _q2(
        sum(
            (
                max(o.amount_due - o.amount_paid, Decimal("0.00"))
                for o in obligations
                if o.status == ObligationStatus.OVERDUE.value
            ),
            Decimal("0.00"),
        )
    )
    total_disputed = _q2(
        sum(
            (
                pr.amount
                for pr in payments
                if pr.confirmation_status == PaymentConfirmationStatus.DISPUTED.value
            ),
            Decimal("0.00"),
        )
    )

    unallocated_amount = _q2(max(total_committed - total_allocated, Decimal("0.00")))
    outstanding_allocated_balance = _q2(
        max(total_allocated - total_confirmed_paid, Decimal("0.00"))
    )

    covered = _q2(total_allocated + total_fronted + total_sponsorship + total_approved_unalloc)
    variance = _q2(total_committed - covered)
    within_tolerance = abs(variance) <= trip.reconciliation_tolerance

    return {
        "total_committed_cost": float(total_committed),
        "total_allocated_obligations": float(total_allocated),
        "unallocated_amount": float(unallocated_amount),
        "outstanding_allocated_balance": float(outstanding_allocated_balance),
        "total_organizer_funded": float(total_fronted),
        "total_sponsorship": float(total_sponsorship),
        "total_approved_unallocated": float(total_approved_unalloc),
        "total_confirmed_paid": float(total_confirmed_paid),
        "total_refunded_or_waived": float(total_refunded_waived),
        "total_overdue": float(total_overdue),
        "total_disputed": float(total_disputed),
        "variance_amount": float(variance),
        "tolerance": float(trip.reconciliation_tolerance),
        "within_tolerance": within_tolerance,
        "at_risk_bookings_count": sum(1 for c in commitments if c.is_at_risk),
    }


def _can_manage_trip_financials(db: Session, trip: Trip, user: User) -> bool:
    """Owner-only group financial exposure (plus legacy treasurer/operations)."""
    if user.platform_role in {"treasurer", "operations"}:
        return True
    group = db.get(Group, trip.group_id)
    if not group:
        return False
    g_role, _ = resolve_group_role(db, group, user)
    return g_role == GroupRole.OWNER.value


@router.get("/trips/{trip_id}/financials")
def get_trip_financials(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Role-filtered financial ledger view (BR-14, FIN-005, FIN-017)."""
    if is_guest_role(current_user.platform_role):
        raise AppError(
            "FORBIDDEN",
            "Spectator / guest access excludes all trip financial data (BR-14 / FIN-017).",
            403,
        )

    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    is_admin = _can_manage_trip_financials(db, trip, current_user)
    participants = db.scalars(
        select(Participant).where(Participant.trip_id == trip.id)
    ).all()
    p_map = {p.id: p for p in participants}

    own_participant_ids = {
        p.id
        for p in participants
        if p.user_id == current_user.id or p.email.lower() == current_user.email.lower()
    }

    commitments = (
        db.scalars(
            select(TripCostCommitment)
            .where(TripCostCommitment.trip_id == trip.id)
            .order_by(TripCostCommitment.created_at.desc())
        ).all()
        if is_admin
        else []
    )

    ob_stmt = select(ParticipantObligation).where(ParticipantObligation.trip_id == trip.id)
    if not is_admin:
        if not own_participant_ids:
            obligations = []
        else:
            ob_stmt = ob_stmt.where(ParticipantObligation.participant_id.in_(own_participant_ids))
            obligations = db.scalars(ob_stmt).all()
    else:
        obligations = db.scalars(ob_stmt.order_by(ParticipantObligation.created_at.desc())).all()

    pr_stmt = select(PaymentRecord).where(PaymentRecord.trip_id == trip.id)
    if not is_admin:
        if not own_participant_ids:
            payment_records = []
        else:
            pr_stmt = pr_stmt.where(PaymentRecord.participant_id.in_(own_participant_ids))
            payment_records = db.scalars(pr_stmt).all()
    else:
        payment_records = db.scalars(pr_stmt.order_by(PaymentRecord.created_at.desc())).all()

    reconciliation = build_reconciliation_snapshot(db, trip) if is_admin else None

    return {
        "trip_id": trip.id,
        "viewer_role": current_user.platform_role,
        "scope": "organizer_exposure" if is_admin else "personal_obligations_only",
        "custody_notice": (
            "SQUEEZ does not hold or move participant trip funds (BR-10). "
            "Payment records describe external transactions only."
        ),
        "cost_commitments": [
            {
                "id": c.id,
                "title": c.title,
                "vendor_name": c.vendor_name,
                "category": c.category,
                "total_amount": float(c.total_amount),
                "deposit_amount": float(c.deposit_amount),
                "currency": c.currency,
                "due_date": c.due_date.isoformat() if c.due_date else None,
                "non_refundable_after": c.non_refundable_after.isoformat() if c.non_refundable_after else None,
                "cancellation_terms": c.cancellation_terms,
                "responsible_organizer": c.responsible_organizer,
                "organizer_fronted_amount": float(c.organizer_fronted_amount),
                "sponsorship_amount": float(c.sponsorship_amount),
                "approved_unallocated_amount": float(c.approved_unallocated_amount),
                "allocation_method": c.allocation_method,
                "is_allocated": c.is_allocated,
                "is_at_risk": c.is_at_risk,
                "notes": c.notes,
            }
            for c in commitments
        ],
        "obligations": [
            {
                "id": o.id,
                "cost_commitment_id": o.cost_commitment_id,
                "participant_id": o.participant_id,
                "participant_name": p_map[o.participant_id].full_name if o.participant_id in p_map else "Golfer",
                "title": o.title,
                "category": o.category,
                "recipient_label": o.recipient_label,
                "amount_due": float(o.amount_due),
                "amount_paid": float(o.amount_paid),
                "remaining_balance": float(max(o.amount_due - o.amount_paid - o.refunded_amount, Decimal("0.00"))),
                "refunded_amount": float(o.refunded_amount),
                "currency": o.currency,
                "status": o.status,
                "due_date": o.due_date.isoformat() if o.due_date else None,
                "is_deposit": o.is_deposit,
                "allocation_basis": o.allocation_basis,
                "explanation": o.explanation,
                "is_simulated": o.is_simulated,
            }
            for o in obligations
        ],
        "payment_records": [
            {
                "id": pr.id,
                "obligation_id": pr.obligation_id,
                "participant_id": pr.participant_id,
                "payer_name": pr.payer_name,
                "recipient_name": pr.recipient_name,
                "amount": float(pr.amount),
                "currency": pr.currency,
                "payment_date": pr.payment_date.isoformat(),
                "method_label": pr.method_label,
                "external_reference": pr.external_reference,
                "evidence_note": pr.evidence_note,
                "confirmation_status": pr.confirmation_status,
                "confirmed_by": pr.confirmed_by,
                "dispute_reason": pr.dispute_reason,
                "squeez_processed": pr.squeez_processed,
            }
            for pr in payment_records
        ],
        "reconciliation": reconciliation,
    }


@router.post("/trips/{trip_id}/cost-commitments", status_code=201)
def create_cost_commitment(
    trip_id: str,
    payload: CostCommitmentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Create a vendor/group TripCostCommitment (Section 14.2 command)."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if not _can_manage_trip_financials(db, trip, current_user):
        raise AppError("FORBIDDEN", "Only the Group Owner can add vendor cost commitments.", 403)

    c = TripCostCommitment(
        trip_id=trip.id,
        title=payload.title.strip(),
        vendor_name=payload.vendor_name.strip(),
        category=payload.category,
        total_amount=_q2(payload.total_amount),
        deposit_amount=_q2(payload.deposit_amount),
        currency=payload.currency.upper(),
        due_date=payload.due_date,
        non_refundable_after=payload.non_refundable_after,
        cancellation_terms=payload.cancellation_terms,
        responsible_organizer=current_user.full_name,
        organizer_fronted_amount=_q2(payload.organizer_fronted_amount),
        sponsorship_amount=_q2(payload.sponsorship_amount),
        approved_unallocated_amount=_q2(payload.approved_unallocated_amount),
        allocation_method=payload.allocation_method,
        notes=payload.notes,
    )
    db.add(c)
    db.flush()
    record_audit_event(
        db,
        event_type="financial.cost_commitment_created",
        entity_type="trip_cost_commitment",
        entity_id=c.id,
        summary=f"Recorded cost commitment '{c.title}' (${c.total_amount}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {"id": c.id, "title": c.title, "total_amount": float(c.total_amount)}


@router.post("/commitments/{commitment_id}:allocate")
def allocate_cost_commitment(
    commitment_id: str,
    payload: AllocateCommitmentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Preview or commit itemized ParticipantObligations from a TripCostCommitment (Section 14.2)."""
    commitment = db.get(TripCostCommitment, commitment_id)
    if not commitment:
        raise AppError("COMMITMENT_NOT_FOUND", "Cost commitment not found.", 404)
    trip = db.get(Trip, commitment.trip_id)
    assert trip is not None
    if not _can_manage_trip_financials(db, trip, current_user):
        raise AppError("FORBIDDEN", "Only the Group Owner can allocate obligations.", 403)

    stmt = select(Participant).where(
        Participant.trip_id == trip.id,
        Participant.financial_exempt.is_(False),
        Participant.role != "guest",
    )
    if payload.participant_ids:
        stmt = stmt.where(Participant.id.in_(payload.participant_ids))
    else:
        stmt = stmt.where(Participant.rsvp_status == RSVPStatus.CONFIRMED.value)

    targets = list(db.scalars(stmt.order_by(Participant.created_at.asc())).all())
    pairs = _compute_allocations(commitment, targets, payload)

    preview_rows = [
        {
            "participant_id": p.id,
            "participant_name": p.full_name,
            "amount_due": float(amt),
            "allocation_basis": payload.allocation_method,
        }
        for p, amt in pairs
    ]

    if payload.preview_only:
        return {
            "preview_only": True,
            "commitment_id": commitment.id,
            "allocated_total": float(sum((amt for _, amt in pairs), Decimal("0.00"))),
            "proposed_obligations": preview_rows,
        }

    # Remove prior un-paid auto-allocations for this commitment if re-allocating cleanly
    existing = db.scalars(
        select(ParticipantObligation).where(
            ParticipantObligation.cost_commitment_id == commitment.id
        )
    ).all()
    if any(o.amount_paid > 0 for o in existing):
        raise AppError(
            "PAID_OBLIGATIONS_EXIST",
            "Cannot silently reallocate a commitment that already has recorded payments (FIN-012).",
            409,
        )
    for old in existing:
        db.delete(old)

    created_ids: list[str] = []
    for p, amt in pairs:
        ob = ParticipantObligation(
            trip_id=trip.id,
            cost_commitment_id=commitment.id,
            participant_id=p.id,
            title=commitment.title,
            category=commitment.category,
            recipient_label=f"{commitment.responsible_organizer} (Trip Organizer)",
            amount_due=amt,
            amount_paid=Decimal("0.00"),
            currency=commitment.currency,
            status=ObligationStatus.DUE.value if payload.due_date or commitment.due_date else ObligationStatus.CONFIRMED.value,
            due_date=payload.due_date or commitment.due_date,
            is_deposit=payload.is_deposit,
            allocation_basis=payload.allocation_method,
            explanation=f"Allocated via {payload.allocation_method} from '{commitment.title}'.",
            is_simulated=True,
        )
        db.add(ob)
        db.flush()
        created_ids.append(ob.id)

    commitment.is_allocated = True
    commitment.allocation_method = payload.allocation_method

    record_audit_event(
        db,
        event_type="financial.commitment_allocated",
        entity_type="trip_cost_commitment",
        entity_id=commitment.id,
        summary=f"Allocated '{commitment.title}' across {len(pairs)} participants ({payload.allocation_method}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {
        "preview_only": False,
        "commitment_id": commitment.id,
        "created_obligation_ids": created_ids,
        "allocated_total": float(sum((amt for _, amt in pairs), Decimal("0.00"))),
        "obligations": preview_rows,
    }


@router.patch("/obligations/{obligation_id}/status")
def update_obligation_status(
    obligation_id: str,
    payload: ObligationStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Audited transition across the 9 obligation statuses (waived, refunded, overdue, etc.)."""
    if current_user.platform_role not in FINANCIAL_ADMIN_ROLES:
        raise AppError("FORBIDDEN", "Only organizers or treasurers can change obligation status.", 403)
    if payload.status not in VALID_OBLIGATION_STATUSES:
        raise AppError("INVALID_STATUS", f"Unsupported obligation status '{payload.status}'.", 400)

    ob = db.get(ParticipantObligation, obligation_id)
    if not ob:
        raise AppError("OBLIGATION_NOT_FOUND", "Obligation not found.", 404)
    trip = db.get(Trip, ob.trip_id)
    assert trip is not None

    old_status = ob.status
    ob.status = payload.status
    if payload.refunded_amount is not None:
        ob.refunded_amount = _q2(payload.refunded_amount)

    record_audit_event(
        db,
        event_type="financial.obligation_status_changed",
        entity_type="participant_obligation",
        entity_id=ob.id,
        summary=f"Transitioned obligation '{ob.title}' from {old_status} to {ob.status}.",
        reason=payload.reason,
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {"id": ob.id, "status": ob.status, "refunded_amount": float(ob.refunded_amount)}


@router.post("/obligations/{obligation_id}/payment-records", status_code=201)
def record_external_payment(
    obligation_id: str,
    payload: PaymentRecordCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Record an external payment assertion (Section 14.2 command; never stores card/bank credentials)."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guests cannot submit payment records.", 403)

    _reject_raw_credentials(payload.external_reference)
    _reject_raw_credentials(payload.evidence_note)
    _reject_raw_credentials(payload.method_label)

    ob = db.get(ParticipantObligation, obligation_id)
    if not ob:
        raise AppError("OBLIGATION_NOT_FOUND", "Obligation not found.", 404)
    participant = db.get(Participant, ob.participant_id)
    trip = db.get(Trip, ob.trip_id)
    assert participant is not None and trip is not None

    is_owner = (
        participant.user_id == current_user.id
        or participant.email.lower() == current_user.email.lower()
    )
    if not is_owner and current_user.platform_role not in FINANCIAL_ADMIN_ROLES:
        raise AppError("FORBIDDEN", "You can only submit payment records for your own obligations.", 403)

    remaining = max(ob.amount_due - ob.amount_paid, Decimal("0.00"))
    if _q2(payload.amount) > remaining + Decimal("0.01"):
        raise AppError(
            "EXCEEDS_REMAINING_BALANCE",
            f"Payment amount ({payload.amount}) exceeds remaining balance ({remaining}).",
            400,
        )

    pr = PaymentRecord(
        trip_id=trip.id,
        obligation_id=ob.id,
        participant_id=participant.id,
        payer_name=participant.full_name,
        recipient_name=payload.recipient_name.strip(),
        amount=_q2(payload.amount),
        currency=ob.currency,
        payment_date=payload.payment_date,
        method_label=payload.method_label.strip(),
        external_reference=payload.external_reference,
        evidence_note=payload.evidence_note,
        confirmation_status=PaymentConfirmationStatus.SUBMITTED.value,
        squeez_processed=False,
    )
    db.add(pr)
    db.flush()

    record_audit_event(
        db,
        event_type="financial.payment_submitted",
        entity_type="payment_record",
        entity_id=pr.id,
        summary=(
            f"Recorded external payment assertion of ${pr.amount} via {pr.method_label} "
            "(SQUEEZ did not process funds)."
        ),
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {
        "id": pr.id,
        "confirmation_status": pr.confirmation_status,
        "squeez_processed": pr.squeez_processed,
        "amount": float(pr.amount),
    }


@router.post("/payment-records/{payment_record_id}:confirm")
def confirm_or_dispute_payment(
    payment_record_id: str,
    payload: PaymentConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Confirm, reject, or dispute a player-submitted external payment record (Section 14.2)."""
    if current_user.platform_role not in FINANCIAL_ADMIN_ROLES:
        raise AppError("FORBIDDEN", "Only organizers or treasurers can confirm or dispute payments.", 403)
    pr = db.get(PaymentRecord, payment_record_id)
    if not pr:
        raise AppError("PAYMENT_NOT_FOUND", "Payment record not found.", 404)
    ob = db.get(ParticipantObligation, pr.obligation_id)
    trip = db.get(Trip, pr.trip_id)
    assert ob is not None and trip is not None

    action = payload.action.lower()
    if action == "confirm":
        if pr.confirmation_status != PaymentConfirmationStatus.CONFIRMED.value:
            pr.confirmation_status = PaymentConfirmationStatus.CONFIRMED.value
            pr.confirmed_by = current_user.full_name
            pr.confirmed_at = datetime.now(timezone.utc)
            ob.amount_paid = _q2(ob.amount_paid + pr.amount)
            if ob.amount_paid >= ob.amount_due:
                ob.status = ObligationStatus.PAID.value
            else:
                ob.status = ObligationStatus.PARTIALLY_PAID.value
    elif action == "reject":
        pr.confirmation_status = PaymentConfirmationStatus.REJECTED.value
        pr.dispute_reason = payload.reason
    elif action == "dispute":
        pr.confirmation_status = PaymentConfirmationStatus.DISPUTED.value
        pr.dispute_reason = payload.reason or "Disputed by treasurer for verification."
        ob.status = ObligationStatus.DISPUTED.value
    else:
        raise AppError("INVALID_ACTION", "Action must be confirm, reject, or dispute.", 400)

    record_audit_event(
        db,
        event_type=f"financial.payment_{action}ed",
        entity_type="payment_record",
        entity_id=pr.id,
        summary=f"Payment record ${pr.amount} marked '{pr.confirmation_status}' by {current_user.full_name}.",
        reason=payload.reason,
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {
        "id": pr.id,
        "confirmation_status": pr.confirmation_status,
        "obligation_status": ob.status,
        "obligation_amount_paid": float(ob.amount_paid),
    }


@router.post("/trips/{trip_id}:reconcile-financials")
def reconcile_trip_financials(
    trip_id: str,
    payload: ReconcileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Calculate and store FinancialReconciliation snapshot (Section 14.2 command)."""
    if current_user.platform_role not in FINANCIAL_ADMIN_ROLES:
        raise AppError("FORBIDDEN", "Only organizers or treasurers can reconcile trip financials.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    snap = build_reconciliation_snapshot(db, trip)
    rec = FinancialReconciliation(
        trip_id=trip.id,
        total_committed_cost=Decimal(str(snap["total_committed_cost"])),
        total_allocated_obligations=Decimal(str(snap["total_allocated_obligations"])),
        total_organizer_funded=Decimal(str(snap["total_organizer_funded"])),
        total_sponsorship=Decimal(str(snap["total_sponsorship"])),
        total_approved_unallocated=Decimal(str(snap["total_approved_unallocated"])),
        total_confirmed_paid=Decimal(str(snap["total_confirmed_paid"])),
        total_refunded_or_waived=Decimal(str(snap["total_refunded_or_waived"])),
        variance_amount=Decimal(str(snap["variance_amount"])),
        within_tolerance=snap["within_tolerance"],
        summary_json={"notes": payload.notes, **(payload.extra_summary or {})},
        reconciled_by=current_user.full_name,
    )
    db.add(rec)
    db.flush()

    record_audit_event(
        db,
        event_type="financial.reconciled",
        entity_type="financial_reconciliation",
        entity_id=rec.id,
        summary=(
            f"Reconciled trip financials: variance ${snap['variance_amount']:.2f} "
            f"(within tolerance: {snap['within_tolerance']})."
        ),
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {"reconciliation_id": rec.id, **snap}


@router.post("/trips/{trip_id}/financials/remind-overdue")
def send_overdue_reminders(
    trip_id: str,
    preview_only: bool = True,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Preview or dispatch targeted reminders strictly to due/overdue golfers (FIN-009)."""
    if current_user.platform_role not in FINANCIAL_ADMIN_ROLES:
        raise AppError("FORBIDDEN", "Only organizers or treasurers can send payment reminders.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    due_obs = db.scalars(
        select(ParticipantObligation).where(
            ParticipantObligation.trip_id == trip.id,
            ParticipantObligation.status.in_(
                [ObligationStatus.DUE.value, ObligationStatus.OVERDUE.value, ObligationStatus.PARTIALLY_PAID.value]
            ),
        )
    ).all()

    targets = []
    for ob in due_obs:
        p = db.get(Participant, ob.participant_id)
        if not p:
            continue
        rem = float(max(ob.amount_due - ob.amount_paid, Decimal("0.00")))
        if rem <= 0:
            continue
        targets.append(
            {
                "participant_id": p.id,
                "participant_name": p.full_name,
                "user_id": p.user_id,
                "obligation_title": ob.title,
                "remaining_amount": rem,
                "status": ob.status,
                "due_date": ob.due_date.isoformat() if ob.due_date else None,
            }
        )
        if not preview_only and p.user_id:
            db.add(
                NotificationItem(
                    user_id=p.user_id,
                    trip_id=trip.id,
                    category="financial",
                    title=f"Payment Reminder: {ob.title} (${rem:.2f})",
                    body=f"Status: {ob.status}. Please settle directly with {ob.recipient_label}.",
                    action_href="/app/financials",
                )
            )

    if not preview_only:
        record_audit_event(
            db,
            event_type="financial.reminders_sent",
            entity_type="trip",
            entity_id=trip.id,
            summary=f"Sent targeted payment reminders to {len(targets)} due/overdue obligations.",
            actor=current_user,
            group_id=trip.group_id,
            trip_id=trip.id,
        )
        db.commit()

    return {"preview_only": preview_only, "recipient_count": len(targets), "recipients": targets}
