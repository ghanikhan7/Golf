"""Pydantic schemas for Group, GroupMembership, Settings, and Announcements."""

from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, EmailStr, Field


class GroupCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = None
    home_club: str | None = None
    captain_name: str | None = None
    default_currency: str = Field(default="USD", min_length=3, max_length=3)
    house_rules_json: dict[str, Any] | None = None


class GroupUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = None
    home_club: str | None = None
    captain_name: str | None = None
    house_rules_json: dict[str, Any] | None = None


class GroupSettingsUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = None
    home_club: str | None = None
    captain_name: str | None = None
    default_currency: str | None = Field(default=None, min_length=3, max_length=3)
    allow_admins_manage_admins: bool | None = None


class GroupMemberAddRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    role: str = "golfer"
    group_role: str = "invited_golfer"
    handicap_index: Decimal | None = Field(default=None, ge=-10, le=54)


class GroupMemberRoleUpdateRequest(BaseModel):
    role: str


class PromoteAdminRequest(BaseModel):
    can_manage_admins: bool = False


class GroupAnnouncementCreateRequest(BaseModel):
    trip_id: str | None = None
    title: str = Field(min_length=2, max_length=160)
    body: str = Field(min_length=2)
    is_pinned: bool = False


class GroupAnnouncementOut(BaseModel):
    id: str
    group_id: str
    trip_id: str | None = None
    author_name: str
    title: str
    body: str
    is_pinned: bool
    created_at: datetime


class GroupMemberOut(BaseModel):
    id: str
    group_id: str
    user_id: str
    full_name: str
    email: str | None = None
    handicap_index: Decimal | None = None
    golf_experience: str | None = None
    role: str
    group_role: str
    can_manage_admins: bool
    is_owner: bool
    status: str
    joined_at: datetime


class GroupSummaryOut(BaseModel):
    id: str
    name: str
    slug: str
    description: str | None = None
    home_club: str | None = None
    captain_name: str
    owner_user_id: str | None = None
    default_currency: str
    profile_image_url: str | None = None
    cover_image_url: str | None = None
    allow_admins_manage_admins: bool
    viewer_group_role: str | None = None
    member_count: int
    trip_count: int
    created_at: datetime


class GroupDetailOut(GroupSummaryOut):
    house_rules_json: dict[str, Any] | None = None
    members: list[GroupMemberOut]
