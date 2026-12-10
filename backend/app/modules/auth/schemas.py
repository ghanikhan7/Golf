"""Pydantic schemas for authentication, demo sessions, and golfer profiles."""

from decimal import Decimal
from typing import Any

from pydantic import BaseModel, EmailStr, Field


class UserProfileOut(BaseModel):
    id: str
    email: str
    full_name: str
    avatar_url: str | None = None
    platform_role: str
    handicap_index: Decimal | None = None
    golf_experience: str | None = None
    home_airport: str | None = None
    budget_range: str | None = None
    preferred_destinations_json: list[str] | None = None
    travel_preferences_json: dict[str, Any] | None = None
    golf_preferences_json: dict[str, Any] | None = None
    preference_reuse_consent: bool
    is_demo_account: bool
    bio: str | None = None

    model_config = {"from_attributes": True}


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    is_demo_session: bool = False
    user: UserProfileOut


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    platform_role: str = "golfer"


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class DemoLoginRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    reset_token: str
    new_password: str = Field(min_length=6, max_length=128)


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    avatar_url: str | None = None
    handicap_index: Decimal | None = Field(default=None, ge=-10, le=54)
    golf_experience: str | None = None
    home_airport: str | None = Field(default=None, max_length=16)
    budget_range: str | None = None
    preferred_destinations_json: list[str] | None = None
    travel_preferences_json: dict[str, Any] | None = None
    golf_preferences_json: dict[str, Any] | None = None
    preference_reuse_consent: bool | None = None
    bio: str | None = None
