"""Pydantic schemas for Step 1 Decide workspace."""

from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, Field


class DecisionCreateRequest(BaseModel):
    category: str = "destination"
    title: str = Field(min_length=2, max_length=160)
    description: str | None = None
    voting_method: str = "ranked_choice"
    deadline_at: datetime | None = None
    timezone: str = "America/New_York"


class DecisionOptionCreateRequest(BaseModel):
    decision_id: str | None = None
    label: str = Field(min_length=2, max_length=160)
    destination_region: str | None = None
    summary: str | None = None
    courses_json: list[str] = Field(default_factory=list)
    resort_details_json: dict[str, Any] = Field(default_factory=dict)
    estimated_cost: Decimal | None = Field(default=None, ge=0)
    travel_info_json: dict[str, Any] = Field(default_factory=dict)
    inclusions_json: list[str] = Field(default_factory=list)
    exclusions_json: list[str] = Field(default_factory=list)
    source: str = "Organizer curated"
    last_verified_at: datetime | None = None
    expires_at: datetime | None = None
    image_url: str | None = None
    metadata_json: dict[str, Any] | None = None


class VoteSubmitRequest(BaseModel):
    participant_id: str | None = None
    primary_option_id: str | None = None
    response_payload_json: dict[str, Any] = Field(default_factory=dict)
    structured_reasons_json: list[str] = Field(default_factory=list)
    conditional_acceptance: str | None = None
    max_budget: Decimal | None = Field(default=None, ge=0)
    date_constraints_json: list[str] = Field(default_factory=list)
    hard_constraints_json: list[str] = Field(default_factory=list)
    is_blocked: bool = False
    group_note: str | None = None
    organizer_only_note: str | None = None


class DecisionReopenRequest(BaseModel):
    action: str = "reopen"  # reopen | extend | no_revote_justified
    new_deadline_at: datetime | None = None
    justification: str | None = None


class DecisionFinalizeRequest(BaseModel):
    winning_option_id: str
    organizer_rationale: str = Field(min_length=5)
    unresolved_objections_json: list[dict[str, Any]] = Field(default_factory=list)
