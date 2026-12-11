"""AI guardrails: kill-switch, 3-day demo expiry, quota limits, and usage auditing."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.models import AIUsageLog, User
from app.modules.ai.schemas import AIStatusOut


def parse_expiry(expires_at_raw: str) -> datetime | None:
    """Parse ISO-8601 UTC expiry timestamp if configured."""
    raw = (expires_at_raw or "").strip()
    if not raw:
        return None
    normalized = raw.replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def get_ai_status(db: Session, user: User, settings: Settings | None = None) -> AIStatusOut:
    """Return live AI availability, expiry window, and remaining quota without exposing secrets."""
    cfg = settings or get_settings()
    now = datetime.now(timezone.utc)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    daily_used_global = int(
        db.scalar(
            select(func.count(AIUsageLog.id)).where(
                AIUsageLog.created_at >= day_start,
                AIUsageLog.status == "success",
            )
        )
        or 0
    )
    daily_used_user = int(
        db.scalar(
            select(func.count(AIUsageLog.id)).where(
                AIUsageLog.user_id == user.id,
                AIUsageLog.created_at >= day_start,
                AIUsageLog.status == "success",
            )
        )
        or 0
    )

    expiry_dt = None
    is_expired = False
    reason: str | None = None

    try:
        expiry_dt = parse_expiry(cfg.AI_DEMO_EXPIRES_AT)
        if expiry_dt and now >= expiry_dt:
            is_expired = True
            reason = "The 3-day AI demonstration window has expired."
    except ValueError:
        is_expired = True
        reason = "AI demo expiry timestamp is invalid; AI is paused for safety."

    if not cfg.AI_ENABLED:
        reason = "AI features are currently disabled by configuration."
    elif cfg.AI_PROVIDER.lower() != "gemini":
        reason = f"Unsupported AI provider '{cfg.AI_PROVIDER}'. Only free-tier Gemini is enabled."
    elif not cfg.GEMINI_API_KEY.strip():
        reason = "AI provider API key is not configured on the server."
    elif is_expired:
        pass
    elif daily_used_global >= cfg.AI_DAILY_LIMIT_GLOBAL:
        reason = "Daily global free-tier AI demo quota has been reached. Resets tomorrow UTC."
    elif daily_used_user >= cfg.AI_DAILY_LIMIT_PER_USER:
        reason = "Your daily AI demo request limit has been reached. Resets tomorrow UTC."

    available = reason is None
    return AIStatusOut(
        enabled=cfg.AI_ENABLED,
        available=available,
        provider=cfg.AI_PROVIDER,
        model=cfg.AI_MODEL,
        demo_expires_at=expiry_dt.isoformat() if expiry_dt else None,
        is_expired=is_expired,
        daily_limit_global=cfg.AI_DAILY_LIMIT_GLOBAL,
        daily_used_global=daily_used_global,
        daily_limit_user=cfg.AI_DAILY_LIMIT_PER_USER,
        daily_used_user=daily_used_user,
        reason=reason,
    )


def enforce_ai_guardrails(
    db: Session,
    user: User,
    feature: str,
    trip_id: str | None = None,
    settings: Settings | None = None,
) -> Settings:
    """Enforce kill-switch, 3-day demo expiry, RPM limit, and daily quota before calling any LLM."""
    cfg = settings or get_settings()
    status = get_ai_status(db, user, cfg)

    if not status.enabled:
        raise AppError("AI_DISABLED", status.reason or "AI is currently disabled.", 503)

    if status.is_expired:
        log_ai_usage(
            db,
            user=user,
            trip_id=trip_id,
            feature=feature,
            provider=cfg.AI_PROVIDER,
            model=cfg.AI_MODEL,
            status="blocked",
            error_code="AI_DEMO_EXPIRED",
            summary="Blocked request after 3-day demo expiry.",
        )
        raise AppError(
            "AI_DEMO_EXPIRED",
            status.reason or "The 3-day AI demonstration window has expired.",
            410,
        )

    if not cfg.GEMINI_API_KEY.strip():
        raise AppError(
            "AI_NOT_CONFIGURED",
            "Gemini API key is not configured on the backend server.",
            503,
        )

    if status.daily_used_global >= cfg.AI_DAILY_LIMIT_GLOBAL:
        raise AppError(
            "AI_QUOTA_EXHAUSTED",
            "Daily free-tier AI demo quota has been reached. No paid fallback is used.",
            429,
        )

    if status.daily_used_user >= cfg.AI_DAILY_LIMIT_PER_USER:
        raise AppError(
            "AI_USER_QUOTA_EXHAUSTED",
            "You have reached your daily AI request limit for this demo.",
            429,
        )

    one_min_ago = datetime.now(timezone.utc) - timedelta(minutes=1)
    rpm_used = int(
        db.scalar(
            select(func.count(AIUsageLog.id)).where(
                AIUsageLog.user_id == user.id,
                AIUsageLog.created_at >= one_min_ago,
                AIUsageLog.status == "success",
            )
        )
        or 0
    )
    if rpm_used >= cfg.AI_RPM_LIMIT_PER_USER:
        raise AppError(
            "AI_RATE_LIMITED",
            "Too many AI requests in the last minute. Please wait a moment and try again.",
            429,
        )

    return cfg


def log_ai_usage(
    db: Session,
    *,
    user: User,
    trip_id: str | None,
    feature: str,
    provider: str,
    model: str,
    status: str,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    error_code: str | None = None,
    summary: str | None = None,
) -> AIUsageLog:
    """Persist an append-only AI usage log row."""
    row = AIUsageLog(
        user_id=user.id,
        trip_id=trip_id,
        feature=feature,
        provider=provider,
        model=model,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        status=status,
        error_code=error_code,
        summary=summary,
    )
    db.add(row)
    db.commit()
    return row
