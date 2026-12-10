"""Pydantic schemas for secure invitation links and participant verification."""

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class InvitationCreateRequest(BaseModel):
    scope_type: str = "group"  # group | trip
    trip_id: str | None = None
    invited_email: EmailStr | None = None
    invited_name: str | None = None
    label: str | None = Field(default=None, max_length=120)
    granted_group_role: str = "invited_golfer"
    expires_in_hours: int | None = Field(default=168, ge=1, le=2160)
    max_uses: int | None = Field(default=None, ge=1, le=500)


class InvitationVerifyRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    handicap_index: float | None = Field(default=None, ge=-10, le=54)


class InvitationListItemOut(BaseModel):
    id: str
    token_preview: str
    scope_type: str
    group_id: str
    trip_id: str | None = None
    invited_email: str | None = None
    invited_name: str | None = None
    label: str | None = None
    granted_group_role: str
    max_uses: int | None = None
    use_count: int
    status: str
    expires_at: datetime | None = None
    revoked_at: datetime | None = None
    created_by_name: str
    created_at: datetime
