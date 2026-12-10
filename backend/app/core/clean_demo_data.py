"""Backup local SQLite DB, remove obsolete dev/test data, and re-seed the single final demo dataset."""

from datetime import datetime
from pathlib import Path
import shutil

from sqlalchemy import delete, select

from app.core.database import SessionLocal
from app.core.seed import seed_demo_data
from app.models import (
    AuditEvent,
    Group,
    NotificationItem,
    SupportIssue,
    User,
)

BACKEND_DIR = Path(__file__).resolve().parents[2]
DB_PATH = BACKEND_DIR / "squeez_golf.db"
BACKUP_DIR = BACKEND_DIR / "backups"
UPLOAD_DIR = BACKEND_DIR / "storage" / "uploads"


def clean_and_reseed() -> dict:
    """Create DB backup, remove obsolete dev/demo groups & records (preserving real users), and re-seed."""
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = BACKUP_DIR / f"squeez_golf_backup_{stamp}.db"
    if DB_PATH.exists():
        shutil.copy2(DB_PATH, backup_path)

    db = SessionLocal()
    removed_groups: list[str] = []
    preserved_real_users: list[str] = []
    try:
        # Record real non-demo users so we never delete them
        real_users = db.scalars(select(User).where(User.is_demo_account.is_(False))).all()
        preserved_real_users = [u.email for u in real_users]

        # Delete ALL existing groups (cascades trips, memberships, decisions, options, votes, financials, invitations, announcements, media)
        # Note: obsolete dev groups ('help', 'Hell king') + previous demo group are cleanly replaced by the single final demo dataset.
        existing_groups = db.scalars(select(Group)).all()
        for g in existing_groups:
            removed_groups.append(g.name)
            db.delete(g)

        db.execute(delete(NotificationItem))
        db.execute(delete(SupportIssue))
        db.execute(delete(AuditEvent))
        db.commit()

        # Clear stale demo uploads before re-seeding clean media assets
        if UPLOAD_DIR.exists():
            for f in UPLOAD_DIR.iterdir():
                if f.is_file():
                    f.unlink(missing_ok=True)

        seed_demo_data(db)
    finally:
        db.close()

    return {
        "backup_path": str(backup_path),
        "removed_groups": removed_groups,
        "preserved_real_users": preserved_real_users,
    }


if __name__ == "__main__":
    result = clean_and_reseed()
    print("CLEAN_RESEED_OK:", result)
