"""Strict Pydantic v2 schemas for grounded AI requests and responses (BR-15 / AI Safety)."""

from typing import Literal

from pydantic import BaseModel, Field


class AIStatusOut(BaseModel):
    enabled: bool
    available: bool
    provider: str
    model: str
    demo_expires_at: str | None = None
    is_expired: bool
    daily_limit_global: int
    daily_used_global: int
    daily_limit_user: int
    daily_used_user: int
    reason: str | None = None


class AIDecisionSummaryRequest(BaseModel):
    audience: Literal["group", "organizer"] = "group"


class AIDecisionSummaryOut(BaseModel):
    decision_id: str
    audience: Literal["group", "organizer"]
    provider: str
    model: str
    decision_result: str
    participation_summary: str
    strongest_reasons: list[str] = Field(default_factory=list)
    trade_offs: list[str] = Field(default_factory=list)
    blockers: list[str] = Field(default_factory=list)
    organizer_rationale_draft: str
    private_notes_included: bool = False
    ai_modified_official_data: Literal[False] = False
    disclaimer: str


class AITripAssistantRequest(BaseModel):
    question: str = Field(min_length=3, max_length=600)


class AITripAssistantOut(BaseModel):
    trip_id: str
    provider: str
    model: str
    answer: str
    recommendations: list[str] = Field(default_factory=list)
    trade_offs: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    tools_used: list[str] = Field(default_factory=list)
    ai_modified_official_data: Literal[False] = False
    disclaimer: str


class FactCitation(BaseModel):
    fact_id: str
    category: str
    statement: str


class AIGroundedRecapDraftOut(BaseModel):
    trip_id: str
    provider: str
    model: str
    requires_human_approval: Literal[True] = True
    ai_modified_official_data: Literal[False] = False
    draft_title: str
    draft_body: str
    fact_citations: list[FactCitation] = Field(default_factory=list)
    disclaimer: str


class GolferPreferenceItemOut(BaseModel):
    id: str
    category: str
    label: str
    value: str
    source_type: str
    source_trip_id: str | None = None
    status: str
    created_at: str
    updated_at: str


class GolferPreferenceCreateRequest(BaseModel):
    category: str = Field(min_length=2, max_length=48)
    label: str = Field(min_length=2, max_length=120)
    value: str = Field(min_length=1, max_length=280)


class GolferPreferenceUpdateRequest(BaseModel):
    label: str | None = Field(default=None, min_length=2, max_length=120)
    value: str | None = Field(default=None, min_length=1, max_length=280)
    status: Literal["active", "suppressed"] | None = None


class PreferenceExtractionResultOut(BaseModel):
    extracted_count: int
    provider: str
    model: str
    items: list[GolferPreferenceItemOut]
    disclaimer: str
