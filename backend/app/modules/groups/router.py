"""Groups, delegated admin roles, owner protection, announcements, and activity routes."""

from datetime import datetime, timezone
import re

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import (
    assert_can_manage_admins,
    assert_not_owner_target,
    require_group_admin_or_owner,
    require_group_member,
    require_group_owner,
    resolve_group_role,
)
from app.core.security import get_current_user, hash_password, is_guest_role
from app.models import (
    AuditEvent,
    Group,
    GroupAnnouncement,
    GroupMembership,
    GroupRole,
    ParticipantRole,
    PlatformRole,
    Trip,
    User,
)
from app.modules.groups.schemas import (
    GroupAnnouncementCreateRequest,
    GroupAnnouncementOut,
    GroupCreateRequest,
    GroupDetailOut,
    GroupMemberAddRequest,
    GroupMemberOut,
    GroupMemberRoleUpdateRequest,
    GroupSettingsUpdateRequest,
    GroupSummaryOut,
    GroupUpdateRequest,
    PromoteAdminRequest,
)

router = APIRouter(prefix="/groups", tags=["groups"])

VALID_PARTICIPANT_ROLES = {r.value for r in ParticipantRole}


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return base or "golf-group"


def _serialize_group_summary(db: Session, group: Group, viewer: User) -> GroupSummaryOut:
    member_count = db.scalar(
        select(func.count())
        .select_from(GroupMembership)
        .where(
            GroupMembership.group_id == group.id,
            GroupMembership.status == "active",
            GroupMembership.revoked_at.is_(None),
        )
    ) or 0
    trip_count = db.scalar(
        select(func.count()).select_from(Trip).where(Trip.group_id == group.id)
    ) or 0
    viewer_role, _ = resolve_group_role(db, group, viewer)
    return GroupSummaryOut(
        id=group.id,
        name=group.name,
        slug=group.slug,
        description=group.description,
        home_club=group.home_club,
        captain_name=group.captain_name,
        owner_user_id=group.owner_user_id,
        default_currency=group.default_currency,
        profile_image_url=group.profile_image_url,
        cover_image_url=group.cover_image_url,
        allow_admins_manage_admins=group.allow_admins_manage_admins,
        viewer_group_role=viewer_role,
        member_count=member_count,
        trip_count=trip_count,
        created_at=group.created_at,
    )


def _build_group_detail(db: Session, group: Group, viewer: User) -> GroupDetailOut:
    summary = _serialize_group_summary(db, group, viewer)
    hide_emails = is_guest_role(viewer.platform_role)
    rows = db.execute(
        select(GroupMembership, User)
        .join(User, GroupMembership.user_id == User.id)
        .where(
            GroupMembership.group_id == group.id,
            GroupMembership.status == "active",
            GroupMembership.revoked_at.is_(None),
        )
        .order_by(GroupMembership.joined_at.asc())
    ).all()

    members = [
        GroupMemberOut(
            id=membership.id,
            group_id=membership.group_id,
            user_id=user.id,
            full_name=user.full_name,
            email=None if hide_emails else user.email,
            handicap_index=user.handicap_index,
            golf_experience=user.golf_experience,
            role=membership.role,
            group_role=(
                GroupRole.OWNER.value
                if (group.owner_user_id and user.id == group.owner_user_id)
                else membership.group_role
            ),
            can_manage_admins=membership.can_manage_admins,
            is_owner=bool(
                (group.owner_user_id and user.id == group.owner_user_id)
                or membership.group_role == GroupRole.OWNER.value
            ),
            status=membership.status,
            joined_at=membership.joined_at,
        )
        for membership, user in rows
    ]
    return GroupDetailOut(
        **summary.model_dump(),
        house_rules_json=group.house_rules_json,
        members=members,
    )


@router.get("", response_model=list[GroupSummaryOut])
def list_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GroupSummaryOut]:
    """List only groups the caller belongs to (or all groups for SQUEEZ Operations)."""
    if current_user.platform_role == PlatformRole.OPERATIONS.value:
        groups = db.scalars(select(Group).order_by(Group.created_at.desc())).all()
    else:
        member_group_ids = select(GroupMembership.group_id).where(
            GroupMembership.user_id == current_user.id,
            GroupMembership.status == "active",
            GroupMembership.revoked_at.is_(None),
        )
        groups = db.scalars(
            select(Group)
            .where(or_(Group.owner_user_id == current_user.id, Group.id.in_(member_group_ids)))
            .order_by(Group.created_at.desc())
        ).all()
    return [_serialize_group_summary(db, g, current_user) for g in groups]


@router.post("", response_model=GroupDetailOut, status_code=201)
def create_group(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailOut:
    """Create a private golf group and assign the creator as Group Leader / Owner."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guest spectators cannot create groups.", 403)

    base_slug = _slugify(payload.name)
    slug = base_slug
    suffix = 1
    while db.scalar(select(Group).where(Group.slug == slug)) is not None:
        suffix += 1
        slug = f"{base_slug}-{suffix}"

    group = Group(
        name=payload.name.strip(),
        slug=slug,
        description=payload.description,
        home_club=payload.home_club,
        captain_name=payload.captain_name or current_user.full_name,
        owner_user_id=current_user.id,
        default_currency=payload.default_currency.upper(),
        house_rules_json=payload.house_rules_json,
        allow_admins_manage_admins=False,
    )
    db.add(group)
    db.flush()

    db.add(
        GroupMembership(
            group_id=group.id,
            user_id=current_user.id,
            role=ParticipantRole.ORGANIZER.value,
            group_role=GroupRole.OWNER.value,
            can_manage_admins=True,
            status="active",
        )
    )
    record_audit_event(
        db,
        event_type="group.created",
        entity_type="group",
        entity_id=group.id,
        summary=f"Created private group '{group.name}' with {current_user.full_name} as Owner.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, current_user)


@router.get("/{group_id}", response_model=GroupDetailOut)
def get_group(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailOut:
    """Return group details and active members (enforces group membership isolation)."""
    group, _, _ = require_group_member(db, group_id, current_user)
    return _build_group_detail(db, group, current_user)


@router.patch("/{group_id}", response_model=GroupDetailOut)
def update_group(
    group_id: str,
    payload: GroupUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailOut:
    """Edit group details (Group Owner or Group Admin)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(group, field, value)

    record_audit_event(
        db,
        event_type="group.updated",
        entity_type="group",
        entity_id=group.id,
        summary=f"Updated group details for '{group.name}'.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, current_user)


@router.patch("/{group_id}/settings", response_model=GroupDetailOut)
def update_group_settings(
    group_id: str,
    payload: GroupSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailOut:
    """Update protected group settings including delegated admin permissions (Owner only)."""
    group = require_group_owner(db, group_id, current_user)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(group, field, value)

    record_audit_event(
        db,
        event_type="group.settings_updated",
        entity_type="group",
        entity_id=group.id,
        summary=f"Owner updated settings for '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        payload=updates,
    )
    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, current_user)


@router.post("/{group_id}/members", response_model=GroupMemberOut, status_code=201)
def add_group_member(
    group_id: str,
    payload: GroupMemberAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberOut:
    """Add a golfer to the group (Owner or Group Admin). Re-activates previously removed member."""
    group, acting_role, acting_membership = require_group_admin_or_owner(db, group_id, current_user)
    if payload.role not in VALID_PARTICIPANT_ROLES:
        raise AppError("INVALID_ROLE", f"Unsupported role '{payload.role}'.", 400)
    if payload.group_role == GroupRole.OWNER.value:
        raise AppError("OWNER_TRANSFER_FORBIDDEN", "Cannot assign group ownership via member add.", 403)
    if payload.group_role == GroupRole.ADMIN.value:
        assert_can_manage_admins(group, acting_role, acting_membership)

    email_lower = payload.email.lower()
    user = db.scalar(select(User).where(User.email == email_lower))
    if not user:
        user = User(
            email=email_lower,
            password_hash=hash_password("SqueezInvited2026!"),
            full_name=payload.full_name.strip(),
            platform_role=(
                payload.role
                if payload.role in {r.value for r in PlatformRole}
                else PlatformRole.GOLFER.value
            ),
            handicap_index=payload.handicap_index,
            is_demo_account=False,
        )
        db.add(user)
        db.flush()

    existing = db.scalar(
        select(GroupMembership).where(
            GroupMembership.group_id == group.id,
            GroupMembership.user_id == user.id,
        )
    )
    if existing and existing.status == "active" and existing.revoked_at is None:
        raise AppError("ALREADY_MEMBER", "User is already an active member of this group.", 409)

    assigned_group_role = (
        payload.group_role
        if payload.group_role in {GroupRole.ADMIN.value, GroupRole.INVITED_GOLFER.value}
        else GroupRole.INVITED_GOLFER.value
    )

    if existing:
        existing.status = "active"
        existing.revoked_at = None
        existing.role = payload.role
        existing.group_role = assigned_group_role
        membership = existing
    else:
        membership = GroupMembership(
            group_id=group.id,
            user_id=user.id,
            role=payload.role,
            group_role=assigned_group_role,
            status="active",
        )
        db.add(membership)
        db.flush()

    record_audit_event(
        db,
        event_type="group.member_added",
        entity_type="group_membership",
        entity_id=membership.id,
        summary=f"Added {user.full_name} as {assigned_group_role} to '{group.name}'.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    db.refresh(membership)
    return GroupMemberOut(
        id=membership.id,
        group_id=membership.group_id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        handicap_index=user.handicap_index,
        golf_experience=user.golf_experience,
        role=membership.role,
        group_role=membership.group_role,
        can_manage_admins=membership.can_manage_admins,
        is_owner=False,
        status=membership.status,
        joined_at=membership.joined_at,
    )


@router.patch("/{group_id}/members/{member_id}", response_model=GroupMemberOut)
def update_group_member_role(
    group_id: str,
    member_id: str,
    payload: GroupMemberRoleUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberOut:
    """Update a member's trip/functional role (protects Group Owner)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    if payload.role not in VALID_PARTICIPANT_ROLES:
        raise AppError("INVALID_ROLE", f"Unsupported role '{payload.role}'.", 400)

    membership = db.get(GroupMembership, member_id)
    if not membership or membership.group_id != group.id or membership.revoked_at is not None:
        raise AppError("MEMBER_NOT_FOUND", "Group membership not found.", 404)

    assert_not_owner_target(group, membership)
    old_role = membership.role
    membership.role = payload.role
    user = db.get(User, membership.user_id)
    assert user is not None

    record_audit_event(
        db,
        event_type="group.member_role_updated",
        entity_type="group_membership",
        entity_id=membership.id,
        summary=f"Changed {user.full_name} functional role from {old_role} to {payload.role}.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    db.refresh(membership)
    return GroupMemberOut(
        id=membership.id,
        group_id=membership.group_id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        handicap_index=user.handicap_index,
        golf_experience=user.golf_experience,
        role=membership.role,
        group_role=membership.group_role,
        can_manage_admins=membership.can_manage_admins,
        is_owner=False,
        status=membership.status,
        joined_at=membership.joined_at,
    )


@router.post("/{group_id}/members/{member_id}/promote-admin", response_model=GroupMemberOut)
def promote_group_admin(
    group_id: str,
    member_id: str,
    payload: PromoteAdminRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberOut:
    """Appoint a member as Group Admin (Owner only, unless explicitly delegated)."""
    group, acting_role, acting_membership = require_group_admin_or_owner(db, group_id, current_user)
    assert_can_manage_admins(group, acting_role, acting_membership)

    membership = db.get(GroupMembership, member_id)
    if not membership or membership.group_id != group.id or membership.revoked_at is not None:
        raise AppError("MEMBER_NOT_FOUND", "Active group member not found.", 404)
    assert_not_owner_target(group, membership)

    membership.group_role = GroupRole.ADMIN.value
    if acting_role in {GroupRole.OWNER.value, "operations"}:
        membership.can_manage_admins = payload.can_manage_admins
    user = db.get(User, membership.user_id)
    assert user is not None

    record_audit_event(
        db,
        event_type="group.admin_appointed",
        entity_type="group_membership",
        entity_id=membership.id,
        summary=f"Appointed {user.full_name} as Group Admin in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        payload={"can_manage_admins": membership.can_manage_admins},
    )
    db.commit()
    db.refresh(membership)
    return GroupMemberOut(
        id=membership.id,
        group_id=membership.group_id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        handicap_index=user.handicap_index,
        golf_experience=user.golf_experience,
        role=membership.role,
        group_role=membership.group_role,
        can_manage_admins=membership.can_manage_admins,
        is_owner=False,
        status=membership.status,
        joined_at=membership.joined_at,
    )


@router.post("/{group_id}/members/{member_id}/demote-admin", response_model=GroupMemberOut)
def demote_group_admin(
    group_id: str,
    member_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberOut:
    """Remove Group Admin access (protects Group Owner)."""
    group, acting_role, acting_membership = require_group_admin_or_owner(db, group_id, current_user)
    assert_can_manage_admins(group, acting_role, acting_membership)

    membership = db.get(GroupMembership, member_id)
    if not membership or membership.group_id != group.id or membership.revoked_at is not None:
        raise AppError("MEMBER_NOT_FOUND", "Active group member not found.", 404)
    assert_not_owner_target(group, membership)

    membership.group_role = GroupRole.INVITED_GOLFER.value
    membership.can_manage_admins = False
    user = db.get(User, membership.user_id)
    assert user is not None

    record_audit_event(
        db,
        event_type="group.admin_removed",
        entity_type="group_membership",
        entity_id=membership.id,
        summary=f"Removed Group Admin access from {user.full_name} in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    db.refresh(membership)
    return GroupMemberOut(
        id=membership.id,
        group_id=membership.group_id,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        handicap_index=user.handicap_index,
        golf_experience=user.golf_experience,
        role=membership.role,
        group_role=membership.group_role,
        can_manage_admins=membership.can_manage_admins,
        is_owner=False,
        status=membership.status,
        joined_at=membership.joined_at,
    )


@router.delete("/{group_id}/members/{member_id}")
def remove_group_member(
    group_id: str,
    member_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Remove a member and immediately revoke their private group access (Owner protected)."""
    group, acting_role, acting_membership = require_group_admin_or_owner(db, group_id, current_user)
    membership = db.get(GroupMembership, member_id)
    if not membership or membership.group_id != group.id or membership.revoked_at is not None:
        raise AppError("MEMBER_NOT_FOUND", "Group membership not found.", 404)

    assert_not_owner_target(group, membership)
    if membership.group_role == GroupRole.ADMIN.value:
        assert_can_manage_admins(group, acting_role, acting_membership)

    user = db.get(User, membership.user_id)
    name = user.full_name if user else membership.user_id
    membership.status = "removed"
    membership.revoked_at = datetime.now(timezone.utc)
    membership.group_role = GroupRole.INVITED_GOLFER.value
    membership.can_manage_admins = False

    record_audit_event(
        db,
        event_type="group.member_removed",
        entity_type="group_membership",
        entity_id=member_id,
        summary=f"Removed {name} and revoked group access in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
    )
    db.commit()
    return {"removed": True, "access_revoked": True}


@router.get("/{group_id}/announcements", response_model=list[GroupAnnouncementOut])
def list_group_announcements(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GroupAnnouncementOut]:
    """List announcements for a group (active members only)."""
    group, _, _ = require_group_member(db, group_id, current_user)
    items = db.scalars(
        select(GroupAnnouncement)
        .where(GroupAnnouncement.group_id == group.id)
        .order_by(GroupAnnouncement.is_pinned.desc(), GroupAnnouncement.created_at.desc())
    ).all()
    return [
        GroupAnnouncementOut(
            id=a.id,
            group_id=a.group_id,
            trip_id=a.trip_id,
            author_name=a.author_name,
            title=a.title,
            body=a.body,
            is_pinned=a.is_pinned,
            created_at=a.created_at,
        )
        for a in items
    ]


@router.post("/{group_id}/announcements", response_model=GroupAnnouncementOut, status_code=201)
def create_group_announcement(
    group_id: str,
    payload: GroupAnnouncementCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupAnnouncementOut:
    """Post a group or trip update (Owner or Group Admin)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    ann = GroupAnnouncement(
        group_id=group.id,
        trip_id=payload.trip_id,
        author_user_id=current_user.id,
        author_name=current_user.full_name,
        title=payload.title.strip(),
        body=payload.body.strip(),
        is_pinned=payload.is_pinned,
    )
    db.add(ann)
    db.flush()
    record_audit_event(
        db,
        event_type="group.announcement_posted",
        entity_type="group_announcement",
        entity_id=ann.id,
        summary=f"Posted update '{ann.title}' in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=payload.trip_id,
    )
    db.commit()
    db.refresh(ann)
    return GroupAnnouncementOut(
        id=ann.id,
        group_id=ann.group_id,
        trip_id=ann.trip_id,
        author_name=ann.author_name,
        title=ann.title,
        body=ann.body,
        is_pinned=ann.is_pinned,
        created_at=ann.created_at,
    )


@router.delete("/{group_id}/announcements/{announcement_id}")
def delete_group_announcement(
    group_id: str,
    announcement_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Delete an announcement (Owner or Group Admin)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    ann = db.get(GroupAnnouncement, announcement_id)
    if not ann or ann.group_id != group.id:
        raise AppError("ANNOUNCEMENT_NOT_FOUND", "Announcement not found.", 404)
    db.delete(ann)
    db.commit()
    return {"deleted": True}


@router.get("/{group_id}/activity")
def get_group_activity(
    group_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Return chronological audit activity for a group (members only)."""
    group, _, _ = require_group_member(db, group_id, current_user)
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.group_id == group.id)
        .order_by(AuditEvent.created_at.desc())
        .limit(50)
    ).all()
    return [
        {
            "id": e.id,
            "event_type": e.event_type,
            "actor_name": e.actor_name,
            "actor_role": e.actor_role,
            "summary": e.summary,
            "reason": e.reason,
            "created_at": e.created_at.isoformat(),
        }
        for e in events
    ]
