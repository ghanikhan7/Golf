"""User notifications module."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppError
from app.core.security import get_current_user
from app.models import NotificationItem, User

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(
    unread_only: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Return notifications scoped to the authenticated user."""
    stmt = select(NotificationItem).where(NotificationItem.user_id == current_user.id)
    if unread_only:
        stmt = stmt.where(NotificationItem.is_read.is_(False))
    items = db.scalars(stmt.order_by(NotificationItem.created_at.desc()).limit(50)).all()
    return [
        {
            "id": n.id,
            "trip_id": n.trip_id,
            "category": n.category,
            "title": n.title,
            "body": n.body,
            "action_href": n.action_href,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in items
    ]


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Mark a notification as read."""
    item = db.get(NotificationItem, notification_id)
    if not item or item.user_id != current_user.id:
        raise AppError("NOTIFICATION_NOT_FOUND", "Notification not found.", 404)
    item.is_read = True
    db.commit()
    return {"id": item.id, "is_read": True}
