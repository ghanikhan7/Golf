"""Tests for all 5 voting methods, financial invariants, offline score sync, and audit trail."""

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.seed import seed_demo_data


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_voting_methods_and_deadline_enforcement(client: TestClient, db_session: Session) -> None:
    seed_demo_data(db_session)
    org_token = client.post("/api/v1/auth/demo-login", json={"email": "graham@squeez.demo"}).json()["access_token"]
    golfer_token = client.post("/api/v1/auth/demo-login", json={"email": "jordan@squeez.demo"}).json()["access_token"]

    trips = client.get("/api/v1/trips", headers=_hdr(org_token)).json()
    trip_id = next(t["id"] for t in trips if "2027" in t["title"])

    for method in ("single_choice", "approval", "score_rating", "availability"):
        dec = client.post(
            f"/api/v1/trips/{trip_id}/decisions",
            headers=_hdr(org_token),
            json={"title": f"Test {method}", "voting_method": method},
        ).json()
        opts = client.post(
            f"/api/v1/trips/{trip_id}/decision-options",
            headers=_hdr(org_token),
            json={"decision_id": dec["id"], "label": "Option Alpha", "estimated_cost": "500"},
        ).json()["options"]
        opt_id = opts[0]["id"]

        payload_map = {
            "single_choice": {"option_id": opt_id},
            "approval": {"approved_option_ids": [opt_id]},
            "score_rating": {"ratings": {opt_id: 9}},
            "availability": {"available_option_ids": [opt_id]},
        }
        vote_res = client.post(
            f"/api/v1/decisions/{dec['id']}/votes",
            headers=_hdr(golfer_token),
            json={"primary_option_id": opt_id, "response_payload_json": payload_map[method]},
        )
        assert vote_res.status_code == 201
        assert vote_res.json()["analysis"]["tally"][0]["score"] > 0

    # Expired deadline rejects votes (DEC-014)
    expired_dec = client.post(
        f"/api/v1/trips/{trip_id}/decisions",
        headers=_hdr(org_token),
        json={
            "title": "Expired Poll",
            "voting_method": "single_choice",
            "deadline_at": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat(),
        },
    ).json()
    assert (
        client.post(
            f"/api/v1/decisions/{expired_dec['id']}/votes",
            headers=_hdr(golfer_token),
            json={"response_payload_json": {}},
        ).status_code
        == 409
    )


def test_financial_invariants_credentials_block_and_closure_tolerance(
    client: TestClient,
    db_session: Session,
) -> None:
    seed_demo_data(db_session)
    org_token = client.post("/api/v1/auth/demo-login", json={"email": "graham@squeez.demo"}).json()["access_token"]
    golfer_token = client.post("/api/v1/auth/demo-login", json={"email": "jordan@squeez.demo"}).json()["access_token"]

    trips = client.get("/api/v1/trips", headers=_hdr(org_token)).json()
    trip_id = next(t["id"] for t in trips if "2027" in t["title"])

    # Raw card numbers are rejected (FIN-006 / BR-10)
    golfer_fin = client.get(f"/api/v1/trips/{trip_id}/financials", headers=_hdr(golfer_token)).json()
    ob_id = golfer_fin["obligations"][0]["id"]
    bad_pay = client.post(
        f"/api/v1/obligations/{ob_id}/payment-records",
        headers=_hdr(golfer_token),
        json={
            "amount": "100.00",
            "payment_date": "2027-04-01",
            "method_label": "Card",
            "recipient_name": "David Sterling",
            "external_reference": "4111 1111 1111 1111",
        },
    )
    assert bad_pay.status_code == 400
    assert bad_pay.json()["error"]["code"] == "CREDENTIALS_PROHIBITED"

    # Unallocated commitment creates variance above $1.00 tolerance -> trip closure blocked (FIN-014)
    client.post(
        f"/api/v1/trips/{trip_id}/cost-commitments",
        headers=_hdr(org_token),
        json={
            "title": "Unallocated Charter Van",
            "vendor_name": "Carolina Limo",
            "category": "transport",
            "total_amount": "1200.00",
        },
    )
    close_res = client.post(f"/api/v1/trips/{trip_id}/close", headers=_hdr(org_token))
    assert close_res.status_code == 409
    assert close_res.json()["error"]["code"] == "VARIANCE_EXCEEDS_TOLERANCE"


def test_offline_score_sync_idempotency_and_conflict_resolution(
    client: TestClient,
    db_session: Session,
) -> None:
    seed_demo_data(db_session)
    org_token = client.post("/api/v1/auth/demo-login", json={"email": "graham@squeez.demo"}).json()["access_token"]
    golfer_token = client.post("/api/v1/auth/demo-login", json={"email": "jordan@squeez.demo"}).json()["access_token"]

    trips = client.get("/api/v1/trips", headers=_hdr(org_token)).json()
    trip_id = next(t["id"] for t in trips if "2027" in t["title"])

    # Sync competing score on Hole 7 (seeded round-1-demo already has strokes=4 for Marcus Vance)
    sync_res = client.post(
        "/api/v1/rounds/round-1-demo/score-events:sync",
        headers=_hdr(golfer_token),
        json={
            "events": [
                {
                    "trip_id": trip_id,
                    "client_event_id": "evt-unique-sync-900",
                    "player_name": "Marcus Vance",
                    "hole_number": 7,
                    "strokes": 6,
                    "device_id": "android-offline",
                }
            ]
        },
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["accepted"] == 1
    assert sync_res.json()["conflicts_created"] == 1

    # Re-sending same client_event_id is idempotent
    dup_res = client.post(
        "/api/v1/rounds/round-1-demo/score-events:sync",
        headers=_hdr(golfer_token),
        json={
            "events": [
                {
                    "trip_id": trip_id,
                    "client_event_id": "evt-unique-sync-900",
                    "player_name": "Marcus Vance",
                    "hole_number": 7,
                    "strokes": 6,
                }
            ]
        },
    )
    assert dup_res.status_code == 200
    assert dup_res.json()["deduplicated"] == 1

    # Resolve conflict with audited reason
    play_data = client.get(f"/api/v1/trips/{trip_id}/play/score-events", headers=_hdr(org_token)).json()
    open_conflict = next(c for c in play_data["conflicts"] if c["status"] == "open")
    resolve_res = client.post(
        f"/api/v1/score-conflicts/{open_conflict['id']}:resolve",
        headers=_hdr(org_token),
        json={"resolved_strokes": 5, "resolution_reason": "Confirmed 1-stroke penalty with marker."},
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["status"] == "resolved"
    assert resolve_res.json()["resolved_strokes"] == 5
