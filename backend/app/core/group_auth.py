"""Object-level group authorization, owner protection, and secure invite token helpers."""

from datetime import datetime, timezone
import hashlib

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import (
    Group,
    GroupMembership,
    GroupRole,
    PlatformRole,
    SecureInvitation,
    Trip,
    User,
)


def hash_invite_token(raw_token: str) -> str:
    """Hash an opaque invitation token using SHA-256."""
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_active_membership(
    db: Session,
    group_id: str,
    user_id: str,
) -> GroupMembership | None:
    """Return active non-revoked membership for user in group."""
    return db.scalar(
        select(GroupMembership).where(
            GroupMembership.group_id == group_id,
            GroupMembership.user_id == user_id,
            GroupMembership.status == "active",
            GroupMembership.revoked_at.is_(None),
        )
    )


def resolve_group_role(
    db: Session,
    group: Group,
    user: User,
) -> tuple[str | None, GroupMembership | None]:
    """Resolve effective group role ('owner', 'admin', 'invited_golfer') with strict isolation."""
    membership = get_active_membership(db, group.id, user.id)
    if group.owner_user_id and group.owner_user_id == user.id:
        return GroupRole.OWNER.value, membership
    if membership:
        if membership.group_role in {r.value for r in GroupRole}:
            return membership.group_role, membership
        return GroupRole.INVITED_GOLFER.value, membership
    if user.platform_role == PlatformRole.OPERATIONS.value:
        return "operations", None
    return None, None


def require_group_member(
    db: Session,
    group_id: str,
    user: User,
) -> tuple[Group, str, GroupMembership | None]:
    """Ensure caller belongs to the group (or is Operations). Rejects non-members with 403."""
    group = db.get(Group, group_id)
    if not group:
        raise AppError("GROUP_NOT_FOUND", "Group not found.", 404)
    role, membership = resolve_group_role(db, group, user)
    if role is None:
        raise AppError(
            "GROUP_ACCESS_DENIED",
            "You do not have access to this private group.",
            403,
        )
    return group, role, membership


def require_group_admin_or_owner(
    db: Session,
    group_id: str,
    user: User,
) -> tuple[Group, str, GroupMembership | None]:
    """Ensure caller is the Group Owner or an active Group Admin of this specific group."""
    group, role, membership = require_group_member(db, group_id, user)
    if role not in {GroupRole.OWNER.value, GroupRole.ADMIN.value, "operations"}:
        raise AppError(
            "GROUP_ADMIN_REQUIRED",
            "Only the Group Leader or an authorized Group Admin can perform this action.",
            403,
        )
    return group, role, membership


def require_group_owner(
    db: Session,
    group_id: str,
    user: User,
) -> Group:
    """Ensure caller is the Group Leader / Owner (or Operations)."""
    group, role, _ = require_group_member(db, group_id, user)
    if role not in {GroupRole.OWNER.value, "operations"}:
        raise AppError(
            "GROUP_OWNER_REQUIRED",
            "Only the Group Leader / Owner can change this setting.",
            403,
        )
    return group


def is_trip_admin_or_owner(db: Session, trip: Trip, user: User) -> bool:
    """Return True if user is Owner or Delegated Admin of the trip's parent group (or Operations)."""
    if user.platform_role == PlatformRole.OPERATIONS.value:
        return True
    group = db.get(Group, trip.group_id)
    if not group:
        return False
    role, _ = resolve_group_role(db, group, user)
    return role in {GroupRole.OWNER.value, GroupRole.ADMIN.value, "operations"}


def assert_not_owner_target(group: Group, target_membership: GroupMembership) -> None:
    """Protect the Group Leader / Owner from being removed or demoted by any admin."""
    if (
        (group.owner_user_id and target_membership.user_id == group.owner_user_id)
        or target_membership.group_role == GroupRole.OWNER.value
    ):
        raise AppError(
            "OWNER_PROTECTED",
            "The Group Leader / Owner cannot be removed or demoted.",
            403,
        )


def assert_can_manage_admins(
    group: Group,
    acting_role: str,
    acting_membership: GroupMembership | None,
) -> None:
    """Allow owner, or an admin ONLY if explicitly delegated by the owner."""
    if acting_role in {GroupRole.OWNER.value, "operations"}:
        return
    if (
        acting_role == GroupRole.ADMIN.value
        and group.allow_admins_manage_admins
        and acting_membership is not None
        and acting_membership.can_manage_admins
    ):
        return
    raise AppError(
        "ADMIN_MANAGEMENT_FORBIDDEN",
        "Only the Group Owner (or an explicitly delegated Group Admin) can appoint or remove admins.",
        403,
    )


def validate_active_invitation(db: Session, raw_token: str) -> SecureInvitation:
    """Look up invitation by hashed token and enforce revocation, expiry, and max-uses."""
    if not raw_token or len(raw_token.strip()) < 16:
        raise AppError("INVITE_INVALID", "Invitation link is invalid.", 404)

    token_hash = hash_invite_token(raw_token)
    inv = db.scalar(select(SecureInvitation).where(SecureInvitation.token_hash == token_hash))
    if not inv:
        raise AppError("INVITE_INVALID", "Invitation link was not found.", 404)
    if inv.revoked_at is not None:
        raise AppError("INVITE_REVOKED", "This invitation link has been revoked.", 410)

    exp = _ensure_utc(inv.expires_at)
    if exp is not None and datetime.now(timezone.utc) > exp:
        raise AppError("INVITE_EXPIRED", "This invitation link has expired.", 410)

    if inv.max_uses is not None and inv.use_count >= inv.max_uses:
        raise AppError("INVITE_EXHAUSTED", "This invitation link has reached its usage limit.", 410)

    return inv
