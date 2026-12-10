"""Password hashing, JWT session tokens, and role-based access control."""

from datetime import datetime, timedelta, timezone
from typing import Iterable

import bcrypt
from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.errors import AppError
from app.models.base import PlatformRole
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)

ORGANIZER_ROLES = {
    PlatformRole.ORGANIZER.value,
    PlatformRole.CO_ORGANIZER.value,
    PlatformRole.OPERATIONS.value,
}

FINANCIAL_ADMIN_ROLES = {
    PlatformRole.ORGANIZER.value,
    PlatformRole.CO_ORGANIZER.value,
    PlatformRole.TREASURER.value,
    PlatformRole.OPERATIONS.value,
}


def hash_password(plain_password: str) -> str:
    """Hash a password using bcrypt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            password_hash.encode("utf-8"),
        )
    except ValueError:
        return False


def create_access_token(user: User, is_demo_session: bool = False) -> str:
    """Issue a signed JWT containing user ID, email, role, and demo marker."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.platform_role,
        "demo": is_demo_session or user.is_demo_account,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    try:
        return jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.PyJWTError as exc:
        raise AppError("INVALID_TOKEN", "Authentication token is invalid or expired.", 401) from exc


def _resolve_user(
    db: Session,
    credentials: HTTPAuthorizationCredentials | None,
    x_demo_user_id: str | None,
) -> User | None:
    settings = get_settings()
    if credentials is not None and credentials.credentials:
        payload = decode_access_token(credentials.credentials)
        user_id = payload.get("sub")
        if not user_id:
            raise AppError("INVALID_TOKEN", "Token subject missing.", 401)
        user = db.get(User, user_id)
        if not user or not user.is_active:
            raise AppError("INACTIVE_USER", "Authenticated user account is unavailable.", 401)
        return user

    if settings.DEMO_AUTH_ENABLED and x_demo_user_id:
        user = db.scalar(select(User).where(User.id == x_demo_user_id, User.is_demo_account.is_(True)))
        if user and user.is_active:
            return user

    return None


def get_optional_user(
    db: Session = Depends(get_db),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
) -> User | None:
    """Return authenticated user if credentials are present, otherwise None."""
    return _resolve_user(db, credentials, x_demo_user_id)


def get_current_user(
    user: User | None = Depends(get_optional_user),
) -> User:
    """Require an authenticated user."""
    if user is None:
        raise AppError("UNAUTHORIZED", "Authentication required.", 401)
    return user


def require_roles(allowed_roles: Iterable[str]):
    """FastAPI dependency enforcing platform role membership."""
    allowed = set(allowed_roles)

    def _checker(user: User = Depends(get_current_user)) -> User:
        if user.platform_role not in allowed:
            raise AppError(
                "FORBIDDEN",
                f"Role '{user.platform_role}' is not authorized for this action.",
                403,
            )
        return user

    return _checker


def can_view_private_organizer_notes(role: str) -> bool:
    """Return True if platform role may view organizer-only voting notes."""
    return role in ORGANIZER_ROLES


def is_guest_role(role: str) -> bool:
    """Return True if caller is a guest/spectator with strictly redacted access."""
    return role == PlatformRole.GUEST.value
