"""Automated safety, privacy, expiry, quota, and feature tests for SQUEEZ Grounded AI."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.modules.ai import guardrails as ai_guardrails
from app.modules.ai import service as ai_service
from app.modules.ai.provider import LLMJsonResult


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_settings(**overrides: Any) -> Settings:
    future = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
    base = {
        "AI_ENABLED": True,
        "AI_PROVIDER": "gemini",
        "AI_MODEL": "gemini-2.5-flash",
        "GEMINI_API_KEY": "test-free-tier-key",
        "AI_DEMO_EXPIRES_AT": future,
        "AI_DAILY_LIMIT_GLOBAL": 100,
        "AI_DAILY_LIMIT_PER_USER": 10,
        "AI_RPM_LIMIT_PER_USER": 10,
    }
    base.update(overrides)
    return Settings(**base)


def _setup_trip_with_private_note_and_finances(client: TestClient) -> dict[str, Any]:
    owner_tok = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "AI Owner",
            "email": "ai.owner@example.com",
            "password": "Password123!",
            "platform_role": "organizer",
        },
    ).json()["access_token"]

    outsider_tok = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "AI Outsider",
            "email": "ai.outsider@example.com",
            "password": "Password123!",
            "platform_role": "golfer",
        },
    ).json()["access_token"]

    gid = client.post(
        "/api/v1/groups",
        headers=_hdr(owner_tok),
        json={"name": "AI Test Club"},
    ).json()["id"]

    tid = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={
            "group_id": gid,
            "title": "2027 AI Demo Trip",
            "target_budget_per_player": "2500",
            "trip_character": "Walking championship links",
        },
    ).json()["id"]

    inv = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "trip", "trip_id": tid, "invited_email": "ai.golfer@example.com"},
    ).json()
    golfer_tok = client.post(
        f"/api/v1/invite/{inv['share_token']}/verify",
        json={"email": "ai.golfer@example.com", "full_name": "AI Golfer"},
    ).json()["auth"]["access_token"]

    dec_id = client.post(
        f"/api/v1/trips/{tid}/decisions",
        headers=_hdr(owner_tok),
        json={"title": "Destination Vote", "voting_method": "single_choice"},
    ).json()["id"]

    opt1 = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(owner_tok),
        json={"decision_id": dec_id, "label": "Pinehurst", "estimated_cost": "2400"},
    ).json()["options"][0]["id"]

    # Golfer submits vote with SECRET private organizer-only note
    vote_resp = client.post(
        f"/api/v1/decisions/{dec_id}/votes",
        headers=_hdr(golfer_tok),
        json={
            "primary_option_id": opt1,
            "response_payload_json": {"option_id": opt1},
            "structured_reasons_json": ["course_quality", "direct_flight"],
            "conditional_acceptance": "Acceptable if lodging is on-property",
            "max_budget": "2400",
            "group_note": "Love walking Pinehurst No. 2.",
            "organizer_only_note": "SECRET_PRIVATE_NOTE_999 knee surgery recovery",
        },
    )
    assert vote_resp.status_code == 201

    # Add a vendor commitment & golfer obligation with secret external reference
    comm_resp = client.post(
        f"/api/v1/trips/{tid}/cost-commitments",
        headers=_hdr(owner_tok),
        json={
            "title": "Resort Deposit",
            "vendor_name": "Pinehurst Resort",
            "category": "deposit",
            "total_amount": "1000.00",
            "organizer_fronted_amount": "500.00",
        },
    )
    assert comm_resp.status_code == 201, comm_resp.text
    comm_id = comm_resp.json()["id"]

    alloc = client.post(
        f"/api/v1/commitments/{comm_id}:allocate",
        headers=_hdr(owner_tok),
        json={
            "allocation_method": "equal",
            "explanation": "SECRET_OBLIGATION_777 personal deposit split",
        },
    )
    assert alloc.status_code == 200
    fin = client.get(f"/api/v1/trips/{tid}/financials", headers=_hdr(owner_tok)).json()
    ob_id = fin["obligations"][0]["id"]

    pay = client.post(
        f"/api/v1/obligations/{ob_id}/payment-records",
        headers=_hdr(owner_tok),
        json={
            "payer_name": "AI Golfer",
            "recipient_name": "AI Owner",
            "amount": "250.00",
            "payment_date": "2027-04-01",
            "method_label": "Zelle",
            "external_reference": "SECRET_ZELLE_REF_888",
        },
    )
    assert pay.status_code == 201

    return {
        "owner_tok": owner_tok,
        "golfer_tok": golfer_tok,
        "outsider_tok": outsider_tok,
        "gid": gid,
        "tid": tid,
        "dec_id": dec_id,
    }


def test_ai_privacy_isolation_permissions_and_grounded_recap(
    client: TestClient, monkeypatch: Any
) -> None:
    """Prove organizer-only notes and individual financial records never leak into AI prompts or unauthorized responses."""
    env = _setup_trip_with_private_note_and_finances(client)
    captured_prompts: list[str] = []

    monkeypatch.setattr(ai_guardrails, "get_settings", lambda: _make_settings())

    def fake_gemini(
        *,
        settings: Settings,
        system_instruction: str,
        user_prompt: str,
        response_schema: dict[str, Any] | None = None,
    ) -> LLMJsonResult:
        captured_prompts.append(user_prompt)
        if "decision_result" in (response_schema or {}).get("properties", {}):
            return LLMJsonResult(
                data={
                    "decision_result": "Pinehurst leads with 1 vote.",
                    "participation_summary": "1 of 2 golfers responded.",
                    "strongest_reasons": ["Course quality", "Direct flight"],
                    "trade_offs": ["Budget ceiling at $2,400"],
                    "blockers": ["None marked blocked"],
                    "organizer_rationale_draft": "Pinehurst fits the group budget and course priorities.",
                },
                prompt_tokens=120,
                completion_tokens=80,
                provider="gemini",
                model="gemini-2.5-flash",
            )
        if "cited_fact_ids" in (response_schema or {}).get("properties", {}):
            return LLMJsonResult(
                data={
                    "draft_title": "2027 AI Demo Trip — Status Recap Draft",
                    "draft_body": "2027 AI Demo Trip is active and awaiting finalization.",
                    "cited_fact_ids": [
                        f"trip:{env['tid']}:status",
                        f"trip:{env['tid']}:no_final_champion",
                    ],
                },
                prompt_tokens=100,
                completion_tokens=60,
                provider="gemini",
                model="gemini-2.5-flash",
            )
        return LLMJsonResult(
            data={
                "answer": "Pinehurst and Streamsong fit your $2,500 target demo budget.",
                "recommendations": ["Compare Pinehurst (demo) vs Scottsdale external alternative."],
                "trade_offs": ["Bandon exceeds budget by $450 (demo pricing)."],
                "missing_information": ["Remaining golfer dates still pending."],
            },
            prompt_tokens=140,
            completion_tokens=90,
            provider="gemini",
            model="gemini-2.5-flash",
        )

    monkeypatch.setattr(ai_service, "call_gemini_json", fake_gemini)

    # 1. Golfer calls group-visible Decision Summary -> private note & financials MUST NOT appear in prompt
    g_sum = client.post(
        f"/api/v1/ai/decisions/{env['dec_id']}/summary",
        headers=_hdr(env["golfer_tok"]),
        json={"audience": "group"},
    )
    assert g_sum.status_code == 200
    assert g_sum.json()["private_notes_included"] is False
    assert g_sum.json()["ai_modified_official_data"] is False
    assert "SECRET_PRIVATE_NOTE_999" not in captured_prompts[-1]
    assert "SECRET_OBLIGATION_777" not in captured_prompts[-1]
    assert "SECRET_ZELLE_REF_888" not in captured_prompts[-1]

    # 2. Golfer CANNOT request organizer brief, trip assistant, or recap draft (403)
    assert (
        client.post(
            f"/api/v1/ai/decisions/{env['dec_id']}/summary",
            headers=_hdr(env["golfer_tok"]),
            json={"audience": "organizer"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/ai/trips/{env['tid']}/assistant",
            headers=_hdr(env["golfer_tok"]),
            json={"question": "Which package fits our budget?"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/ai/trips/{env['tid']}/recap-draft",
            headers=_hdr(env["golfer_tok"]),
        ).status_code
        == 403
    )

    # 3. Cross-group outsider CANNOT call any AI endpoint for this group (403)
    assert (
        client.post(
            f"/api/v1/ai/decisions/{env['dec_id']}/summary",
            headers=_hdr(env["outsider_tok"]),
            json={"audience": "group"},
        ).status_code
        == 403
    )

    # 4. Owner requests organizer brief -> private note included unattributed, no financials
    o_sum = client.post(
        f"/api/v1/ai/decisions/{env['dec_id']}/summary",
        headers=_hdr(env["owner_tok"]),
        json={"audience": "organizer"},
    )
    assert o_sum.status_code == 200
    assert o_sum.json()["private_notes_included"] is True
    assert "SECRET_PRIVATE_NOTE_999" in captured_prompts[-1]
    assert "SECRET_OBLIGATION_777" not in captured_prompts[-1]
    assert "SECRET_ZELLE_REF_888" not in captured_prompts[-1]

    # 5. Owner runs Trip Planning Assistant -> no private notes or personal financials leaked
    asst = client.post(
        f"/api/v1/ai/trips/{env['tid']}/assistant",
        headers=_hdr(env["owner_tok"]),
        json={"question": "Compare demo packages against our $2,500 budget."},
    )
    assert asst.status_code == 200
    assert "search_available_demo_packages" in asst.json()["tools_used"]
    assert "SECRET_PRIVATE_NOTE_999" not in captured_prompts[-1]
    assert "SECRET_OBLIGATION_777" not in captured_prompts[-1]
    assert "SECRET_ZELLE_REF_888" not in captured_prompts[-1]

    # 6. Owner drafts Grounded Recap (MEM-002) -> returns traceable citations, does NOT auto-publish
    recap = client.post(
        f"/api/v1/ai/trips/{env['tid']}/recap-draft",
        headers=_hdr(env["owner_tok"]),
    )
    assert recap.status_code == 200
    recap_data = recap.json()
    assert recap_data["requires_human_approval"] is True
    assert recap_data["ai_modified_official_data"] is False
    assert len(recap_data["fact_citations"]) >= 2
    assert "SECRET_PRIVATE_NOTE_999" not in captured_prompts[-1]
    assert "SECRET_ZELLE_REF_888" not in captured_prompts[-1]

    # Confirm archive still has NO approved_recap until human approves
    arch = client.get(f"/api/v1/trips/{env['tid']}/archive", headers=_hdr(env["owner_tok"])).json()
    assert arch["approved_recap"] is None


def test_ai_demo_expiry_quota_and_dec012_preferences(
    client: TestClient, monkeypatch: Any
) -> None:
    """Verify 3-day demo expiry, quota exhaustion, and DEC-012 consent-gated preference lifecycle."""
    tok = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Pref Golfer",
            "email": "pref.golfer@example.com",
            "password": "Password123!",
            "platform_role": "golfer",
        },
    ).json()["access_token"]

    other_tok = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Other Golfer",
            "email": "other.golfer@example.com",
            "password": "Password123!",
            "platform_role": "golfer",
        },
    ).json()["access_token"]

    # 1. Expired 3-day demo window blocks requests BEFORE calling Gemini (410)
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    monkeypatch.setattr(ai_guardrails, "get_settings", lambda: _make_settings(AI_DEMO_EXPIRES_AT=past))
    called = {"count": 0}

    def should_not_be_called(**kwargs: Any) -> LLMJsonResult:
        called["count"] += 1
        raise AssertionError("Gemini must never be called after demo expiry.")

    monkeypatch.setattr(ai_service, "call_gemini_json", should_not_be_called)

    status_expired = client.get("/api/v1/ai/status", headers=_hdr(tok)).json()
    assert status_expired["is_expired"] is True
    assert status_expired["available"] is False

    blocked = client.post("/api/v1/ai/preferences/extract", headers=_hdr(tok))
    assert blocked.status_code == 410
    assert called["count"] == 0

    # 2. Consent gate (DEC-012): when preference_reuse_consent=False -> 403
    monkeypatch.setattr(ai_guardrails, "get_settings", lambda: _make_settings(AI_DAILY_LIMIT_PER_USER=1))
    assert (
        client.patch(
            "/api/v1/auth/me",
            headers=_hdr(tok),
            json={"preference_reuse_consent": False},
        ).status_code
        == 200
    )
    assert client.post("/api/v1/ai/preferences/extract", headers=_hdr(tok)).status_code == 403

    # 3. Enable consent -> extract succeeds, supports review/edit/suppress/delete, and enforces daily quota
    assert (
        client.patch(
            "/api/v1/auth/me",
            headers=_hdr(tok),
            json={"preference_reuse_consent": True, "home_airport": "ORD", "budget_range": "$2,000 - $2,500"},
        ).status_code
        == 200
    )

    monkeypatch.setattr(
        ai_service,
        "call_gemini_json",
        lambda **kwargs: LLMJsonResult(
            data={
                "preferences": [
                    {"category": "budget", "label": "Target Ceiling", "value": "Under $2,500 per trip"},
                    {"category": "travel", "label": "Direct Flights", "value": "Prefer direct from ORD"},
                ]
            },
            prompt_tokens=60,
            completion_tokens=40,
            provider="gemini",
            model="gemini-2.5-flash",
        ),
    )

    extracted = client.post("/api/v1/ai/preferences/extract", headers=_hdr(tok))
    assert extracted.status_code == 200
    assert extracted.json()["extracted_count"] == 2
    pref_id = extracted.json()["items"][0]["id"]

    # Second call hits daily user quota (limit=1) -> 429
    quota_hit = client.post("/api/v1/ai/preferences/extract", headers=_hdr(tok))
    assert quota_hit.status_code == 429

    # Edit & suppress preference
    edited = client.patch(
        f"/api/v1/ai/preferences/{pref_id}",
        headers=_hdr(tok),
        json={"value": "Under $2,400 per trip", "status": "suppressed"},
    )
    assert edited.status_code == 200
    assert edited.json()["status"] == "suppressed"

    # Another golfer CANNOT edit or delete this preference (404)
    assert client.delete(f"/api/v1/ai/preferences/{pref_id}", headers=_hdr(other_tok)).status_code == 404

    # Owner of preference CAN delete it
    assert client.delete(f"/api/v1/ai/preferences/{pref_id}", headers=_hdr(tok)).status_code == 200
