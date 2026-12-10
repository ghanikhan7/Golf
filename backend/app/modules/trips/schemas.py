"""Pydantic schemas for Trip, Participant, and Planning endpoints."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, EmailStr, Field


class TripCreateRequest(BaseModel):
    group_id: str
    title: str = Field(min_length=2, max_length=160)
    destination: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    proposed_dates_json: list[str] | None = None
    trip_character: str | None = None
    target_budget_per_player: Decimal | None = Field(default=None, ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    preferences_json: dict[str, Any] | None = None
    notes: str | None = None


class TripUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=160)
    destination: str | None = None
    status: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    proposed_dates_json: list[str] | None = None
    trip_character: str | None = None
    target_budget_per_player: Decimal | None = Field(default=None, ge=0)
    preferences_json: dict[str, Any] | None = None
    notes: str | None = None


class ParticipantAddRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    role: str = "golfer"
    rsvp_status: str = "invited"
    handicap_index: Decimal | None = Field(default=None, ge=-10, le=54)
    room_preference: str | None = None


class ParticipantUpdateRequest(BaseModel):
    rsvp_status: str | None = None
    role: str | None = None
    handicap_index: Decimal | None = Field(default=None, ge=-10, le=54)
    room_preference: str | None = None
    travel_notes: str | None = None
    is_waitlisted: bool | None = None
    financial_exempt: bool | None = None
    exemption_reason: str | None = None


class ParticipantOut(BaseModel):
    id: str
    trip_id: str
    user_id: str | None = None
    full_name: str
    email: str | None = None
    role: str
    rsvp_status: str
    handicap_index: Decimal | None = None
    room_preference: str | None = None
    travel_notes: str | None = None
    is_waitlisted: bool
    financial_exempt: bool
    exemption_reason: str | None = None
    exemption_approved_by: str | None = None


class TripOut(BaseModel):
    id: str
    group_id: str
    group_name: str
    title: str
    destination: str | None = None
    status: str
    start_date: date | None = None
    end_date: date | None = None
    proposed_dates_json: list[str] | None = None
    trip_character: str | None = None
    target_budget_per_player: Decimal | None = None
    currency: str
    preferences_json: dict[str, Any] | None = None
    is_archived: bool
    closed_at: datetime | None = None
    cover_image_url: str | None = None
    accommodation_summary: str | None = None
    golf_course_summary: str | None = None
    notes: str | None = None
    participant_count: int
    confirmed_count: int
    created_at: datetime


class TripDetailOut(TripOut):
    participants: list[ParticipantOut]


class ItineraryItemCreateRequest(BaseModel):
    item_type: str = "round"
    title: str = Field(min_length=2, max_length=160)
    location: str | None = None
    starts_at: datetime
    ends_at: datetime | None = None
    timezone: str = "America/New_York"
    notes: str | None = None


class RoomAssignmentCreateRequest(BaseModel):
    property_name: str = Field(min_length=2, max_length=160)
    room_label: str = Field(min_length=1, max_length=120)
    room_type: str = "Double Queen"
    bed_capacity: int = Field(default=2, ge=1, le=12)
    occupants_json: list[str] = Field(default_factory=list)
    notes: str | None = None


class TravelDetailCreateRequest(BaseModel):
    participant_id: str
    arrival_airport: str | None = None
    flight_number: str | None = None
    arrives_at: datetime | None = None
    departs_at: datetime | None = None
    ride_group: str | None = None
    notes: str | None = None
