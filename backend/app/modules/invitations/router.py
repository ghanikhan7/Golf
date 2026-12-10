"""Secure invitation links, revocation, permitted preview, and identity verification."""

from datetime import datetime, timedelta, timezone
import secrets

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import (
    hash_invite_token,
    require_group_admin_or_owner,
    validate_active_invitation,
)
from app.core.security import create_access_token, get_current_user, hash_password
from app.models import (
    Decision,
    Group,
    GroupAnnouncement,
    GroupMembership,
    GroupRole,
    ItineraryItem,
    MediaAsset,
    Participant,
    ParticipantRole,
    PlatformRole,
    RSVPStatus,
    SecureInvitation,
    Trip,
    User,
)
from app.modules.auth.schemas import AuthTokenResponse, UserProfileOut
from app.modules.invitations.schemas import (
    InvitationCreateRequest,
    InvitationListItemOut,
    InvitationVerifyRequest,
)

router = APIRouter(tags=["invitations"])


def _invite_status(inv: SecureInvitation) -> str:
    if inv.revoked_at is not None:
        return "revoked"
    if inv.expires_at is not None:
        exp = inv.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > exp:
            return "expired"
    if inv.max_uses is not None and inv.use_count >= inv.max_uses:
        return "exhausted"
    return "active"


@router.post("/groups/{group_id}/invitations", status_code=201)
def create_invitation(
    group_id: str,
    payload: InvitationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Create an opaque, unguessable secure invitation link (never grants admin/owner)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)

    if payload.granted_group_role != GroupRole.INVITED_GOLFER.value:
        raise AppError(
            "INVALID_INVITE_ROLE",
            "Invitation links cannot grant group owner or admin privileges.",
            400,
        )
    if payload.scope_type not in {"group", "trip"}:
        raise AppError("INVALID_SCOPE", "scope_type must be 'group' or 'trip'.", 400)

    trip: Trip | None = None
    if payload.scope_type == "trip":
        if not payload.trip_id:
            raise AppError("TRIP_ID_REQUIRED", "trip_id is required for trip share links.", 400)
        trip = db.get(Trip, payload.trip_id)
        if not trip or trip.group_id != group.id:
            raise AppError("TRIP_NOT_FOUND", "Trip does not belong to this group.", 404)

    raw_token = secrets.token_urlsafe(32)
    expires_at = (
        datetime.now(timezone.utc) + timedelta(hours=payload.expires_in_hours)
        if payload.expires_in_hours
        else None
    )

    inv = SecureInvitation(
        token_hash=hash_invite_token(raw_token),
        token_preview=f"{raw_token[:8]}…",
        scope_type=payload.scope_type,
        group_id=group.id,
        trip_id=trip.id if trip else None,
        invited_email=payload.invited_email.lower() if payload.invited_email else None,
        invited_name=payload.invited_name,
        label=payload.label or (f"Share Trip: {trip.title}" if trip else f"Invite to {group.name}"),
        granted_group_role=GroupRole.INVITED_GOLFER.value,
        max_uses=payload.max_uses,
        expires_at=expires_at,
        created_by_user_id=current_user.id,
        created_by_name=current_user.full_name,
    )
    db.add(inv)
    db.flush()

    record_audit_event(
        db,
        event_type="invitation.created",
        entity_type="secure_invitation",
        entity_id=inv.id,
        summary=f"Created secure {inv.scope_type} invitation link '{inv.label}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=inv.trip_id,
    )
    db.commit()

    return {
        "id": inv.id,
        "scope_type": inv.scope_type,
        "label": inv.label,
        "share_token": raw_token,
        "invite_path": f"/invite/{raw_token}",
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "max_uses": inv.max_uses,
        "status": "active",
    }


@router.get("/groups/{group_id}/invitations", response_model=list[InvitationListItemOut])
def list_group_invitations(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[InvitationListItemOut]:
    """List secure invitations for a group (Owner or Group Admin only)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    items = db.scalars(
        select(SecureInvitation)
        .where(SecureInvitation.group_id == group.id)
        .order_by(SecureInvitation.created_at.desc())
    ).all()
    return [
        InvitationListItemOut(
            id=i.id,
            token_preview=i.token_preview,
            scope_type=i.scope_type,
            group_id=i.group_id,
            trip_id=i.trip_id,
            invited_email=i.invited_email,
            invited_name=i.invited_name,
            label=i.label,
            granted_group_role=i.granted_group_role,
            max_uses=i.max_uses,
            use_count=i.use_count,
            status=_invite_status(i),
            expires_at=i.expires_at,
            revoked_at=i.revoked_at,
            created_by_name=i.created_by_name,
            created_at=i.created_at,
        )
        for i in items
    ]


@router.post("/invitations/{invite_id}/revoke")
def revoke_invitation(
    invite_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Revoke an active invitation link immediately (Owner or Group Admin of that group)."""
    inv = db.get(SecureInvitation, invite_id)
    if not inv:
        raise AppError("INVITE_NOT_FOUND", "Invitation not found.", 404)
    group, _, _ = require_group_admin_or_owner(db, inv.group_id, current_user)

    inv.revoked_at = datetime.now(timezone.utc)
    inv.revoked_by_user_id = current_user.id

    record_audit_event(
        db,
        event_type="invitation.revoked",
        entity_type="secure_invitation",
        entity_id=inv.id,
        summary=f"Revoked secure invitation '{inv.label}' in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=inv.trip_id,
    )
    db.commit()
    return {"id": inv.id, "status": "revoked", "revoked_at": inv.revoked_at.isoformat()}


@router.get("/invite/{token}")
def preview_secure_invitation(
    token: str,
    db: Session = Depends(get_db),
) -> dict:
    """Public permitted preview for an active secure link (no private notes/financials/admin data)."""
    inv = validate_active_invitation(db, token)
    group = db.get(Group, inv.group_id)
    if not group:
        raise AppError("GROUP_NOT_FOUND", "Group no longer exists.", 404)

    trip: Trip | None = None
    if inv.trip_id:
        trip = db.get(Trip, inv.trip_id)
    else:
        trip = db.scalar(
            select(Trip)
            .where(Trip.group_id == group.id, Trip.is_archived.is_(False))
            .order_by(Trip.created_at.desc())
        )

    announcements = db.scalars(
        select(GroupAnnouncement)
        .where(GroupAnnouncement.group_id == group.id)
        .order_by(GroupAnnouncement.is_pinned.desc(), GroupAnnouncement.created_at.desc())
        .limit(8)
    ).all()

    media_stmt = select(MediaAsset).where(MediaAsset.group_id == group.id)
    if inv.trip_id:
        media_stmt = media_stmt.where(
            (MediaAsset.trip_id == inv.trip_id) | (MediaAsset.trip_id.is_(None))
        )
    media_assets = db.scalars(media_stmt.order_by(MediaAsset.created_at.desc()).limit(12)).all()

    itinerary = []
    open_decisions = []
    if trip:
        itinerary = db.scalars(
            select(ItineraryItem)
            .where(ItineraryItem.trip_id == trip.id)
            .order_by(ItineraryItem.starts_at.asc())
        ).all()
        open_decisions = db.scalars(
            select(Decision)
            .where(Decision.trip_id == trip.id)
            .order_by(Decision.created_at.desc())
        ).all()

    return {
        "scope_type": inv.scope_type,
        "label": inv.label,
        "requires_identity_verification": True,
        "email_locked": bool(inv.invited_email),
        "invited_name_hint": inv.invited_name,
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "group": {
            "name": group.name,
            "description": group.description,
            "home_club": group.home_club,
            "captain_name": group.captain_name,
            "profile_image_url": group.profile_image_url,
            "cover_image_url": group.cover_image_url,
        },
        "trip": (
            {
                "title": trip.title,
                "destination": trip.destination,
                "status": trip.status,
                "start_date": trip.start_date.isoformat() if trip.start_date else None,
                "end_date": trip.end_date.isoformat() if trip.end_date else None,
                "proposed_dates": trip.proposed_dates_json or [],
                "golf_course_summary": trip.golf_course_summary,
                "accommodation_summary": trip.accommodation_summary,
                "estimated_cost_per_player": (
                    float(trip.target_budget_per_player)
                    if trip.target_budget_per_player is not None
                    else None
                ),
                "currency": trip.currency,
                "cover_image_url": trip.cover_image_url,
            }
            if trip
            else None
        ),
        "itinerary": [
            {
                "item_type": i.item_type,
                "title": i.title,
                "location": i.location,
                "starts_at": i.starts_at.isoformat(),
                "timezone": i.timezone,
            }
            for i in itinerary
        ],
        "announcements": [
            {
                "title": a.title,
                "body": a.body,
                "author_name": a.author_name,
                "is_pinned": a.is_pinned,
                "created_at": a.created_at.isoformat(),
            }
            for a in announcements
        ],
        "shared_images": [
            {
                "id": m.id,
                "asset_kind": m.asset_kind,
                "caption": m.caption,
                "url": f"/api/v1/media/{m.id}/file?invite_token={token}",
            }
            for m in media_assets
        ],
        "decisions": [
            {
                "title": d.title,
                "category": d.category,
                "status": d.status,
                "voting_method": d.voting_method,
                "option_set_version": d.option_set_version,
            }
            for d in open_decisions
        ],
    }


@router.post("/invite/{token}/verify")
def verify_invitation_identity(
    token: str,
    payload: InvitationVerifyRequest,
    db: Session = Depends(get_db),
) -> dict:
    """Verify invited golfer's identity and grant scoped 'invited_golfer' access + JWT."""
    inv = validate_active_invitation(db, token)
    group = db.get(Group, inv.group_id)
    if not group:
        raise AppError("GROUP_NOT_FOUND", "Group not found.", 404)

    email_lower = payload.email.lower()
    if inv.invited_email and inv.invited_email.lower() != email_lower:
        raise AppError(
            "EMAIL_MISMATCH",
            "This invitation link is restricted to a different invited email address.",
            403,
        )

    user = db.scalar(select(User).where(User.email == email_lower))
    if not user:
        user = User(
            email=email_lower,
            password_hash=hash_password(secrets.token_urlsafe(16)),
            full_name=payload.full_name.strip(),
            platform_role=PlatformRole.GOLFER.value,
            handicap_index=payload.handicap_index,
            is_demo_account=False,
        )
        db.add(user)
        db.flush()

    membership = db.scalar(
        select(GroupMembership).where(
            GroupMembership.group_id == group.id,
            GroupMembership.user_id == user.id,
        )
    )
    if membership:
        if membership.revoked_at is not None or membership.status != "active":
            membership.status = "active"
            membership.revoked_at = None
            membership.group_role = GroupRole.INVITED_GOLFER.value
    else:
        membership = GroupMembership(
            group_id=group.id,
            user_id=user.id,
            role=ParticipantRole.GOLFER.value,
            group_role=GroupRole.INVITED_GOLFER.value,
            status="active",
        )
        db.add(membership)
        db.flush()

    # Ensure participant entry on target trip (or latest active trip) so golfer can RSVP & vote
    target_trip: Trip | None = None
    if inv.trip_id:
        target_trip = db.get(Trip, inv.trip_id)
    else:
        target_trip = db.scalar(
            select(Trip)
            .where(Trip.group_id == group.id, Trip.is_archived.is_(False))
            .order_by(Trip.created_at.desc())
        )

    participant_id = None
    if target_trip:
        participant = db.scalar(
            select(Participant).where(
                Participant.trip_id == target_trip.id,
                Participant.email == email_lower,
            )
        )
        if not participant:
            participant = Participant(
                trip_id=target_trip.id,
                user_id=user.id,
                full_name=user.full_name,
                email=email_lower,
                role=ParticipantRole.GOLFER.value,
                rsvp_status=RSVPStatus.VIEWED.value,
                handicap_index=user.handicap_index,
            )
            db.add(participant)
            db.flush()
        else:
            participant.user_id = user.id
        participant_id = participant.id

    inv.use_count += 1
    record_audit_event(
        db,
        event_type="invitation.verified",
        entity_type="secure_invitation",
        entity_id=inv.id,
        summary=f"{user.full_name} verified identity via secure invitation link.",
        actor=user,
        group_id=group.id,
        trip_id=target_trip.id if target_trip else None,
    )
    db.commit()
    db.refresh(user)

    access_token = create_access_token(user, is_demo_session=False)
    return {
        "auth": AuthTokenResponse(
            access_token=access_token,
            is_demo_session=False,
            user=UserProfileOut.model_validate(user),
        ).model_dump(),
        "group_id": group.id,
        "group_role": membership.group_role,
        "trip_id": target_trip.id if target_trip else None,
        "participant_id": participant_id,
    }
