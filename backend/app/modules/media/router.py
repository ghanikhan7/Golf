"""Secure image upload, validation, album listing, replacement, deletion, and authorized streaming."""

from io import BytesIO
from pathlib import Path
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import (
    require_group_admin_or_owner,
    require_group_member,
    resolve_group_role,
    validate_active_invitation,
)
from app.core.security import decode_access_token, get_current_user, get_optional_user
from app.models import Group, MediaAsset, Trip, User

router = APIRouter(tags=["media"])

UPLOAD_DIR = Path(__file__).resolve().parents[3] / "storage" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_MIME_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
ALLOWED_ASSET_KINDS = {
    "group_profile",
    "group_cover",
    "trip_cover",
    "group_photo",
    "trip_photo",
}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB


class MediaCaptionUpdateRequest(BaseModel):
    caption: str | None = None


class SetTripCoverRequest(BaseModel):
    trip_id: str


async def _read_and_validate_image(upload: UploadFile) -> tuple[bytes, str, str]:
    content_type = (upload.content_type or "").lower()
    if content_type not in ALLOWED_MIME_TYPES:
        raise AppError(
            "INVALID_FILE_TYPE",
            "Only JPEG, PNG, and WebP images are permitted.",
            400,
        )

    raw = await upload.read()
    if len(raw) == 0:
        raise AppError("EMPTY_FILE", "Uploaded image file is empty.", 400)
    if len(raw) > MAX_IMAGE_BYTES:
        raise AppError(
            "FILE_TOO_LARGE",
            "Image exceeds the 5 MB maximum upload size.",
            413,
        )

    # Verify genuine image bytes using Pillow
    try:
        with Image.open(BytesIO(raw)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError) as exc:
        raise AppError("CORRUPT_IMAGE", "Uploaded file is not a valid image.", 400) from exc

    ext = ALLOWED_MIME_TYPES[content_type]
    return raw, content_type, ext


def _serialize_asset(asset: MediaAsset) -> dict:
    return {
        "id": asset.id,
        "group_id": asset.group_id,
        "trip_id": asset.trip_id,
        "asset_kind": asset.asset_kind,
        "original_filename": asset.original_filename,
        "content_type": asset.content_type,
        "file_size_bytes": asset.file_size_bytes,
        "caption": asset.caption,
        "uploaded_by_name": asset.uploaded_by_name,
        "url": f"/api/v1/media/{asset.id}/file",
        "created_at": asset.created_at.isoformat(),
    }


@router.post("/groups/{group_id}/media", status_code=201)
async def upload_group_media(
    group_id: str,
    file: UploadFile = File(...),
    asset_kind: str = Form("group_photo"),
    trip_id: str | None = Form(None),
    caption: str | None = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Upload a group/trip cover, profile image, or gallery photo (Owner or Group Admin only)."""
    group, _, _ = require_group_admin_or_owner(db, group_id, current_user)
    if asset_kind not in ALLOWED_ASSET_KINDS:
        raise AppError("INVALID_ASSET_KIND", f"Unsupported asset_kind '{asset_kind}'.", 400)

    trip: Trip | None = None
    if trip_id:
        trip = db.get(Trip, trip_id)
        if not trip or trip.group_id != group.id:
            raise AppError("TRIP_NOT_FOUND", "Trip does not belong to this group.", 404)
    elif asset_kind in {"trip_cover", "trip_photo"}:
        raise AppError("TRIP_ID_REQUIRED", "trip_id is required for trip images.", 400)

    raw, content_type, ext = await _read_and_validate_image(file)
    storage_name = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_DIR / storage_name
    dest.write_bytes(raw)

    asset = MediaAsset(
        group_id=group.id,
        trip_id=trip.id if trip else None,
        asset_kind=asset_kind,
        storage_filename=storage_name,
        original_filename=file.filename or storage_name,
        content_type=content_type,
        file_size_bytes=len(raw),
        caption=caption.strip() if caption else None,
        uploaded_by_user_id=current_user.id,
        uploaded_by_name=current_user.full_name,
    )
    db.add(asset)
    db.flush()

    asset_url = f"/api/v1/media/{asset.id}/file"
    if asset_kind == "group_profile":
        group.profile_image_url = asset_url
    elif asset_kind == "group_cover":
        group.cover_image_url = asset_url
    elif asset_kind == "trip_cover" and trip:
        trip.cover_image_url = asset_url

    record_audit_event(
        db,
        event_type="media.uploaded",
        entity_type="media_asset",
        entity_id=asset.id,
        summary=f"Uploaded {asset_kind} image '{asset.original_filename}' in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=trip.id if trip else None,
    )
    db.commit()
    db.refresh(asset)
    return _serialize_asset(asset)


@router.get("/groups/{group_id}/media")
def list_group_media(
    group_id: str,
    trip_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """List group gallery and/or trip album images (active group members only)."""
    group, _, _ = require_group_member(db, group_id, current_user)
    stmt = select(MediaAsset).where(MediaAsset.group_id == group.id)
    if trip_id:
        stmt = stmt.where(MediaAsset.trip_id == trip_id)
    assets = db.scalars(stmt.order_by(MediaAsset.created_at.desc())).all()
    return [_serialize_asset(a) for a in assets]


@router.patch("/media/{asset_id}")
def update_media_caption(
    asset_id: str,
    payload: MediaCaptionUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Update an image caption (Owner or Group Admin)."""
    asset = db.get(MediaAsset, asset_id)
    if not asset:
        raise AppError("MEDIA_NOT_FOUND", "Image not found.", 404)
    require_group_admin_or_owner(db, asset.group_id, current_user)
    asset.caption = payload.caption.strip() if payload.caption else None
    db.commit()
    db.refresh(asset)
    return _serialize_asset(asset)


@router.post("/media/{asset_id}/replace")
async def replace_media_file(
    asset_id: str,
    file: UploadFile = File(...),
    caption: str | None = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Replace an existing image binary safely (Owner or Group Admin)."""
    asset = db.get(MediaAsset, asset_id)
    if not asset:
        raise AppError("MEDIA_NOT_FOUND", "Image not found.", 404)
    group, _, _ = require_group_admin_or_owner(db, asset.group_id, current_user)

    raw, content_type, ext = await _read_and_validate_image(file)
    old_path = UPLOAD_DIR / asset.storage_filename

    new_name = f"{uuid.uuid4().hex}{ext}"
    (UPLOAD_DIR / new_name).write_bytes(raw)
    if old_path.exists():
        old_path.unlink(missing_ok=True)

    asset.storage_filename = new_name
    asset.original_filename = file.filename or new_name
    asset.content_type = content_type
    asset.file_size_bytes = len(raw)
    if caption is not None:
        asset.caption = caption.strip() or None

    record_audit_event(
        db,
        event_type="media.replaced",
        entity_type="media_asset",
        entity_id=asset.id,
        summary=f"Replaced {asset.asset_kind} image in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=asset.trip_id,
    )
    db.commit()
    db.refresh(asset)
    return _serialize_asset(asset)


@router.delete("/media/{asset_id}")
def delete_media_asset(
    asset_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Delete an image and clear any cover/profile pointers (Owner or Group Admin)."""
    asset = db.get(MediaAsset, asset_id)
    if not asset:
        raise AppError("MEDIA_NOT_FOUND", "Image not found.", 404)
    group, _, _ = require_group_admin_or_owner(db, asset.group_id, current_user)

    asset_url = f"/api/v1/media/{asset.id}/file"
    if group.profile_image_url == asset_url:
        group.profile_image_url = None
    if group.cover_image_url == asset_url:
        group.cover_image_url = None
    if asset.trip_id:
        trip = db.get(Trip, asset.trip_id)
        if trip and trip.cover_image_url == asset_url:
            trip.cover_image_url = None

    disk_path = UPLOAD_DIR / asset.storage_filename
    db.delete(asset)
    record_audit_event(
        db,
        event_type="media.deleted",
        entity_type="media_asset",
        entity_id=asset_id,
        summary=f"Deleted {asset.asset_kind} image '{asset.original_filename}' in '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=asset.trip_id,
    )
    db.commit()
    if disk_path.exists():
        disk_path.unlink(missing_ok=True)
    return {"deleted": True}


@router.post("/media/{asset_id}/set-cover")
def set_media_as_trip_cover(
    asset_id: str,
    payload: SetTripCoverRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Promote an existing group/trip photo to be a trip's cover image (Owner or Group Admin)."""
    asset = db.get(MediaAsset, asset_id)
    if not asset:
        raise AppError("MEDIA_NOT_FOUND", "Image not found.", 404)
    group, _, _ = require_group_admin_or_owner(db, asset.group_id, current_user)

    trip = db.get(Trip, payload.trip_id)
    if not trip or trip.group_id != group.id:
        raise AppError("TRIP_NOT_FOUND", "Trip does not belong to this group.", 404)

    asset_url = f"/api/v1/media/{asset.id}/file"
    trip.cover_image_url = asset_url
    if asset.trip_id is None:
        asset.trip_id = trip.id

    record_audit_event(
        db,
        event_type="media.cover_selected",
        entity_type="trip",
        entity_id=trip.id,
        summary=f"Set '{asset.original_filename}' as cover image for '{trip.title}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=trip.id,
    )
    db.commit()
    return {"trip_id": trip.id, "cover_image_url": asset_url}


@router.get("/media/{asset_id}/file")
def serve_authorized_media(
    asset_id: str,
    token: str | None = Query(default=None),
    invite_token: str | None = Query(default=None),
    header_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    """Stream uploaded image strictly to authorized group members or active invitation holders."""
    asset = db.get(MediaAsset, asset_id)
    if not asset:
        raise AppError("MEDIA_NOT_FOUND", "Image not found.", 404)
    group = db.get(Group, asset.group_id)
    if not group:
        raise AppError("GROUP_NOT_FOUND", "Group not found.", 404)

    authorized = False
    resolved_user = header_user
    if resolved_user is None and token:
        payload = decode_access_token(token)
        uid = payload.get("sub")
        if uid:
            resolved_user = db.get(User, uid)

    if resolved_user is not None:
        role, _ = resolve_group_role(db, group, resolved_user)
        if role is not None:
            authorized = True

    if not authorized and invite_token:
        inv = validate_active_invitation(db, invite_token)
        if inv.group_id == asset.group_id:
            if inv.trip_id is None or asset.trip_id is None or inv.trip_id == asset.trip_id:
                authorized = True

    if not authorized:
        raise AppError("MEDIA_FORBIDDEN", "Not authorized to view this private group image.", 403)

    file_path = UPLOAD_DIR / asset.storage_filename
    if not file_path.exists():
        raise AppError("MEDIA_MISSING", "Image file missing on storage.", 404)

    return FileResponse(
        path=file_path,
        media_type=asset.content_type,
        headers={"Cache-Control": "private, max-age=300"},
    )
