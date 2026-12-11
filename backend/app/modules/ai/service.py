"""Controlled AI orchestration service enforcing BR-15, DEC-011, DEC-012, MEM-002, and AI Safety."""

import json

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.errors import AppError
from app.models import Decision, GolferPreferenceItem, Trip, User, Vote
from app.modules.ai.guardrails import enforce_ai_guardrails, log_ai_usage
from app.modules.ai.provider import call_gemini_json
from app.modules.ai.schemas import (
    AIDecisionSummaryOut,
    AIGroundedRecapDraftOut,
    AITripAssistantOut,
    FactCitation,
    GolferPreferenceItemOut,
    PreferenceExtractionResultOut,
)
from app.modules.ai.tools import (
    get_approved_recap_facts,
    get_decision_context,
    get_golfer_preferences,
    get_trip_context,
    search_available_demo_packages,
)


def serialize_preference(item: GolferPreferenceItem) -> GolferPreferenceItemOut:
    return GolferPreferenceItemOut(
        id=item.id,
        category=item.category,
        label=item.label,
        value=item.value,
        source_type=item.source_type,
        source_trip_id=item.source_trip_id,
        status=item.status,
        created_at=item.created_at.isoformat(),
        updated_at=item.updated_at.isoformat(),
    )


def generate_decision_summary(
    db: Session,
    decision: Decision,
    viewer: User,
    *,
    audience: str,
) -> AIDecisionSummaryOut:
    """Generate a grounded, schema-constrained DEC-011 AI Decision Summary."""
    cfg = enforce_ai_guardrails(
        db, viewer, feature="decision_summary", trip_id=decision.trip_id
    )
    context = get_decision_context(db, decision, audience=audience)

    if audience == "organizer":
        privacy_rule = (
            "You are writing a private organizer brief. You may synthesize unattributed themes "
            "from organizer_private_notes_unattributed at high-level abstraction, and you MUST "
            "NEVER attribute any private concern to a specific individual."
        )
    else:
        privacy_rule = (
            "You are writing a GROUP-VISIBLE summary. Only use public tally, reasons, blockers, "
            "and group_visible_notes. Never mention or speculate about private organizer notes."
        )

    system_instruction = (
        "You are SQUEEZ AI Decision Assistant. "
        "Rules (BR-15): You summarize votes and trade-offs ONLY. You NEVER cast votes, NEVER "
        "finalize decisions, NEVER invent options/prices, and NEVER compute official financial "
        "balances. "
        f"{privacy_rule} "
        "Return strict JSON matching the requested schema."
    )

    user_prompt = (
        "Analyze this verified SQUEEZ decision payload and produce a concise, structured summary:\n"
        f"{json.dumps(context, default=str)}"
    )

    schema = {
        "type": "OBJECT",
        "properties": {
            "decision_result": {"type": "STRING"},
            "participation_summary": {"type": "STRING"},
            "strongest_reasons": {"type": "ARRAY", "items": {"type": "STRING"}},
            "trade_offs": {"type": "ARRAY", "items": {"type": "STRING"}},
            "blockers": {"type": "ARRAY", "items": {"type": "STRING"}},
            "organizer_rationale_draft": {"type": "STRING"},
        },
        "required": [
            "decision_result",
            "participation_summary",
            "strongest_reasons",
            "trade_offs",
            "blockers",
            "organizer_rationale_draft",
        ],
    }

    result = call_gemini_json(
        settings=cfg,
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        response_schema=schema,
    )
    log_ai_usage(
        db,
        user=viewer,
        trip_id=decision.trip_id,
        feature="decision_summary",
        provider=result.provider,
        model=result.model,
        status="success",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        summary=f"Generated {audience} AI decision summary for '{decision.title}'.",
    )

    data = result.data
    return AIDecisionSummaryOut(
        decision_id=decision.id,
        audience="organizer" if audience == "organizer" else "group",
        provider=result.provider,
        model=result.model,
        decision_result=str(data.get("decision_result", "")),
        participation_summary=str(data.get("participation_summary", "")),
        strongest_reasons=[str(x) for x in (data.get("strongest_reasons") or [])][:6],
        trade_offs=[str(x) for x in (data.get("trade_offs") or [])][:6],
        blockers=[str(x) for x in (data.get("blockers") or [])][:6],
        organizer_rationale_draft=str(data.get("organizer_rationale_draft", "")),
        private_notes_included=(
            audience == "organizer" and int(context.get("private_notes_count", 0)) > 0
        ),
        ai_modified_official_data=False,
        disclaimer=(
            "AI summary grounded in stored voting records. AI never casts votes or finalizes "
            "decisions; organizer review is required."
        ),
    )


def run_trip_planning_assistant(
    db: Session,
    trip: Trip,
    viewer: User,
    *,
    question: str,
) -> AITripAssistantOut:
    """Controlled tool-backed AI Trip Planning Assistant for Owner/Admin."""
    cfg = enforce_ai_guardrails(db, viewer, feature="trip_assistant", trip_id=trip.id)

    trip_ctx = get_trip_context(db, trip)
    decisions = list(
        db.scalars(
            select(Decision)
            .where(Decision.trip_id == trip.id)
            .order_by(Decision.created_at.desc())
        ).all()
    )
    decision_ctx = (
        get_decision_context(db, decisions[0], audience="group") if decisions else None
    )
    demo_packages = search_available_demo_packages(
        target_budget=trip_ctx["target_budget_per_player"],
        trip_character=trip_ctx["trip_character"],
    )
    prefs_ctx = get_golfer_preferences(db, viewer)

    tools_used = ["get_trip_context", "search_available_demo_packages", "get_golfer_preferences"]
    if decision_ctx:
        tools_used.append("get_decision_context")

    tool_bundle = {
        "trip": trip_ctx,
        "latest_decision_group_safe": decision_ctx,
        "available_demo_packages": demo_packages,
        "caller_preferences": prefs_ctx,
    }

    system_instruction = (
        "You are SQUEEZ AI Trip Planning Assistant helping a golf trip Owner or Admin. "
        "CRITICAL RULES: "
        "1. Rely ONLY on the provided tool data. NEVER invent live tee-time availability, "
        "live hotel inventory, or unverified prices. Clearly label demo packages as sample demo data. "
        "2. Distinguish SQUEEZ partner packages from external alternatives transparently. "
        "3. Highlight trade-offs and explicitly call out missing information needed from the group. "
        "4. You NEVER book, finalize decisions, alter financial balances, or calculate golf scores. "
        "Return strict JSON matching the requested schema."
    )

    user_prompt = (
        f"Organizer question: {question.strip()}\n\n"
        f"Authorized tool context:\n{json.dumps(tool_bundle, default=str)}"
    )

    schema = {
        "type": "OBJECT",
        "properties": {
            "answer": {"type": "STRING"},
            "recommendations": {"type": "ARRAY", "items": {"type": "STRING"}},
            "trade_offs": {"type": "ARRAY", "items": {"type": "STRING"}},
            "missing_information": {"type": "ARRAY", "items": {"type": "STRING"}},
        },
        "required": ["answer", "recommendations", "trade_offs", "missing_information"],
    }

    result = call_gemini_json(
        settings=cfg,
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        response_schema=schema,
    )
    log_ai_usage(
        db,
        user=viewer,
        trip_id=trip.id,
        feature="trip_assistant",
        provider=result.provider,
        model=result.model,
        status="success",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        summary=f"Answered trip planning question on '{trip.title}'.",
    )

    data = result.data
    return AITripAssistantOut(
        trip_id=trip.id,
        provider=result.provider,
        model=result.model,
        answer=str(data.get("answer", "")),
        recommendations=[str(x) for x in (data.get("recommendations") or [])][:6],
        trade_offs=[str(x) for x in (data.get("trade_offs") or [])][:6],
        missing_information=[str(x) for x in (data.get("missing_information") or [])][:6],
        tools_used=tools_used,
        ai_modified_official_data=False,
        disclaimer=(
            "Recommendations are grounded in your trip data and sample demo packages. "
            "No live resort availability or pricing API is connected."
        ),
    )


def generate_grounded_recap(
    db: Session,
    trip: Trip,
    viewer: User,
) -> AIGroundedRecapDraftOut:
    """Draft a MEM-002 grounded AI trip recap with explicit fact citations (mandatory human approval)."""
    cfg = enforce_ai_guardrails(db, viewer, feature="recap_draft", trip_id=trip.id)
    facts_payload = get_approved_recap_facts(db, trip)
    valid_fact_map = {f["fact_id"]: f for f in facts_payload["verified_facts"]}

    system_instruction = (
        "You are SQUEEZ Grounded Recap Writer (MEM-002 / BR-15). "
        "Draft a warm, editorial golf trip recap using ONLY the verified_facts provided. "
        "STRICT RULES: "
        "1. Every named destination, decision, financial aggregate, or golf leader MUST cite a "
        "fact_id from verified_facts. "
        "2. If is_archived is false, NEVER invent a champion, winner, or final golf score—state "
        "clearly that the trip is still in progress. "
        "3. Never include individual player bills or private notes. "
        "Return strict JSON matching the requested schema."
    )

    user_prompt = (
        "Draft a concise, grounded trip recap from these verified stored facts:\n"
        f"{json.dumps(facts_payload, default=str)}"
    )

    schema = {
        "type": "OBJECT",
        "properties": {
            "draft_title": {"type": "STRING"},
            "draft_body": {"type": "STRING"},
            "cited_fact_ids": {"type": "ARRAY", "items": {"type": "STRING"}},
        },
        "required": ["draft_title", "draft_body", "cited_fact_ids"],
    }

    result = call_gemini_json(
        settings=cfg,
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        response_schema=schema,
    )
    log_ai_usage(
        db,
        user=viewer,
        trip_id=trip.id,
        feature="recap_draft",
        provider=result.provider,
        model=result.model,
        status="success",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        summary=f"Drafted grounded AI recap for '{trip.title}' (awaiting human approval).",
    )

    data = result.data
    raw_cited = [str(fid) for fid in (data.get("cited_fact_ids") or [])]
    # Validate citations strictly against stored facts; fall back to full verified fact list if empty
    verified_citations: list[FactCitation] = []
    seen: set[str] = set()
    for fid in raw_cited:
        if fid in valid_fact_map and fid not in seen:
            seen.add(fid)
            f = valid_fact_map[fid]
            verified_citations.append(
                FactCitation(fact_id=f["fact_id"], category=f["category"], statement=f["statement"])
            )
    if not verified_citations:
        for f in facts_payload["verified_facts"]:
            verified_citations.append(
                FactCitation(fact_id=f["fact_id"], category=f["category"], statement=f["statement"])
            )

    return AIGroundedRecapDraftOut(
        trip_id=trip.id,
        provider=result.provider,
        model=result.model,
        requires_human_approval=True,
        ai_modified_official_data=False,
        draft_title=str(data.get("draft_title") or f"{trip.title} — Trip Recap Draft"),
        draft_body=str(data.get("draft_body") or ""),
        fact_citations=verified_citations,
        disclaimer=(
            "Draft generated strictly from stored trip facts. Requires explicit Owner or Admin "
            "approval before publishing; AI never modifies official scores or financial balances."
        ),
    )


def extract_golfer_preferences(
    db: Session,
    viewer: User,
) -> PreferenceExtractionResultOut:
    """Extract reusable stable golfer preferences strictly with user consent (DEC-012)."""
    if not viewer.preference_reuse_consent:
        raise AppError(
            "CONSENT_REQUIRED",
            "Enable 'Reuse preferences across future trips' in your Profile before extracting reusable preferences (DEC-012).",
            403,
        )

    cfg = enforce_ai_guardrails(db, viewer, feature="preference_extract")

    # Gather ONLY the caller's own votes & profile (never another golfer's data)
    own_votes = list(
        db.scalars(
            select(Vote)
            .where(Vote.user_id == viewer.id, Vote.is_current.is_(True))
            .order_by(Vote.created_at.desc())
            .limit(15)
        ).all()
    )
    own_evidence = {
        "profile": {
            "home_airport": viewer.home_airport,
            "budget_range": viewer.budget_range,
            "golf_experience": viewer.golf_experience,
            "preferred_destinations": viewer.preferred_destinations_json or [],
        },
        "own_voting_signals": [
            {
                "reasons": v.structured_reasons_json or [],
                "max_budget": float(v.max_budget) if v.max_budget is not None else None,
                "conditional_acceptance": v.conditional_acceptance,
                "hard_constraints": v.hard_constraints_json or [],
            }
            for v in own_votes
        ],
    }

    system_instruction = (
        "You are SQUEEZ Preference Extractor (DEC-012). "
        "Extract ONLY stable, reusable golf-travel preferences (e.g., budget ceiling, direct "
        "flight preference, walking vs riding, course style, lodging style) from the golfer's own "
        "profile and voting signals. Exclude one-off trip-specific dates. Return at most 5 concise "
        "items in strict JSON."
    )

    user_prompt = (
        "Extract reusable golfer preferences from this golfer's own consented data:\n"
        f"{json.dumps(own_evidence, default=str)}"
    )

    schema = {
        "type": "OBJECT",
        "properties": {
            "preferences": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "category": {"type": "STRING"},
                        "label": {"type": "STRING"},
                        "value": {"type": "STRING"},
                    },
                    "required": ["category", "label", "value"],
                },
            }
        },
        "required": ["preferences"],
    }

    result = call_gemini_json(
        settings=cfg,
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        response_schema=schema,
    )

    existing_labels = {
        (i.category.lower(), i.label.lower())
        for i in db.scalars(
            select(GolferPreferenceItem).where(GolferPreferenceItem.user_id == viewer.id)
        ).all()
    }

    created: list[GolferPreferenceItem] = []
    for raw in (result.data.get("preferences") or [])[:5]:
        cat = str(raw.get("category", "general"))[:48].strip() or "general"
        lbl = str(raw.get("label", ""))[:120].strip()
        val = str(raw.get("value", ""))[:280].strip()
        if not lbl or not val:
            continue
        key = (cat.lower(), lbl.lower())
        if key in existing_labels:
            continue
        existing_labels.add(key)
        item = GolferPreferenceItem(
            user_id=viewer.id,
            category=cat,
            label=lbl,
            value=val,
            source_type="ai_extracted",
            status="active",
        )
        db.add(item)
        created.append(item)

    record_audit_event(
        db,
        event_type="ai.preferences_extracted",
        entity_type="user",
        entity_id=viewer.id,
        summary=f"Extracted {len(created)} reusable preference(s) with golfer consent (DEC-012).",
        actor=viewer,
    )
    db.commit()
    for item in created:
        db.refresh(item)

    log_ai_usage(
        db,
        user=viewer,
        trip_id=None,
        feature="preference_extract",
        provider=result.provider,
        model=result.model,
        status="success",
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        summary=f"Extracted {len(created)} reusable preferences for {viewer.full_name}.",
    )

    all_items = list(
        db.scalars(
            select(GolferPreferenceItem)
            .where(GolferPreferenceItem.user_id == viewer.id)
            .order_by(GolferPreferenceItem.created_at.desc())
        ).all()
    )
    return PreferenceExtractionResultOut(
        extracted_count=len(created),
        provider=result.provider,
        model=result.model,
        items=[serialize_preference(i) for i in all_items],
        disclaimer="Reusable preferences are private to you and can be edited, suppressed, or deleted anytime.",
    )
