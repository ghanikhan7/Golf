"""Authentication, demo session switching, password reset, and profile onboarding routes."""

import secrets

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models import PlatformRole, User
from app.modules.auth.schemas import (
    AuthTokenResponse,
    DemoLoginRequest,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    ResetPasswordRequest,
    SignupRequest,
    UserProfileOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])

PUBLIC_SIGNUP_ROLES = {
    PlatformRole.ORGANIZER.value,
    PlatformRole.GOLFER.value,
    PlatformRole.CAPTAIN.value,
    PlatformRole.TREASURER.value,
}


@router.get("/demo-accounts", response_model=list[UserProfileOut])
def list_demo_accounts(db: Session = Depends(get_db)) -> list[User]:
    """List seeded evaluation demo accounts (only available when DEMO_AUTH_ENABLED=True)."""
    settings = get_settings()
    if not settings.DEMO_AUTH_ENABLED:
        return []
    users = db.scalars(
        select(User).where(User.is_demo_account.is_(True), User.is_active.is_(True))
    ).all()
    return list(users)


@router.post("/signup", response_model=AuthTokenResponse, status_code=201)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Register a new standard golfer/organizer account."""
    existing = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise AppError("EMAIL_EXISTS", "An account with that email already exists.", 409)

    role = payload.platform_role if payload.platform_role in PUBLIC_SIGNUP_ROLES else PlatformRole.GOLFER.value
    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        platform_role=role,
        is_demo_account=False,
    )
    db.add(user)
    db.flush()

    record_audit_event(
        db,
        event_type="user.signed_up",
        entity_type="user",
        entity_id=user.id,
        summary=f"Registered account {user.email} ({user.platform_role}).",
        actor=user,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user, is_demo_session=False)
    return AuthTokenResponse(
        access_token=token,
        is_demo_session=False,
        user=UserProfileOut.model_validate(user),
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Authenticate an existing account with email and password."""
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError("INVALID_CREDENTIALS", "Invalid email or password.", 401)
    if not user.is_active:
        raise AppError("INACTIVE_USER", "Account is currently disabled.", 403)

    token = create_access_token(user, is_demo_session=user.is_demo_account)
    return AuthTokenResponse(
        access_token=token,
        is_demo_session=user.is_demo_account,
        user=UserProfileOut.model_validate(user),
    )


@router.post("/demo-login", response_model=AuthTokenResponse)
def demo_login(payload: DemoLoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Issue a clearly-flagged evaluation demo session token (prototype mode only)."""
    settings = get_settings()
    if not settings.DEMO_AUTH_ENABLED:
        raise AppError("DEMO_DISABLED", "Demo authentication is disabled.", 403)

    user = db.scalar(
        select(User).where(
            User.email == payload.email.lower(),
            User.is_demo_account.is_(True),
            User.is_active.is_(True),
        )
    )
    if not user:
        raise AppError("DEMO_USER_NOT_FOUND", "Requested demo account was not found.", 404)

    token = create_access_token(user, is_demo_session=True)
    return AuthTokenResponse(
        access_token=token,
        is_demo_session=True,
        user=UserProfileOut.model_validate(user),
    )


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str | bool | None]:
    """Generate a simulated password-reset token for prototype verification."""
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user:
        return {
            "accepted": True,
            "simulated_delivery": True,
            "message": "If an account exists, a reset token has been generated.",
            "dev_reset_token": None,
        }
    token = f"SQZ-{secrets.token_hex(4).upper()}"
    user.reset_token = token
    db.commit()
    settings = get_settings()
    return {
        "accepted": True,
        "simulated_delivery": True,
        "message": "Simulated reset token generated (no outbound email sent in prototype).",
        "dev_reset_token": token if settings.APP_ENV == "development" else None,
    }


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str | bool]:
    """Reset password using the generated prototype reset token."""
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not user.reset_token or user.reset_token != payload.reset_token.strip():
        raise AppError("INVALID_RESET_TOKEN", "Reset token is invalid or expired.", 400)

    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    db.commit()
    return {"reset": True, "message": "Password updated. You may now sign in."}


@router.get("/me", response_model=UserProfileOut)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    """Return the authenticated user's profile and golf preferences."""
    return current_user


@router.patch("/me", response_model=UserProfileOut)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Update profile, handicap, destinations, budget, and travel preferences."""
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(current_user, field, value)

    record_audit_event(
        db,
        event_type="user.profile_updated",
        entity_type="user",
        entity_id=current_user.id,
        summary=f"Updated profile & golfer preferences for {current_user.full_name}.",
        actor=current_user,
    )
    db.commit()
    db.refresh(current_user)
    return current_user
