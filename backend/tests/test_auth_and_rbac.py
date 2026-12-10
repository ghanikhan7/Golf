"""Tests for authentication, password reset, onboarding profile, and strict RBAC."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.seed import seed_demo_data


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_password_reset_and_profile_update(client: TestClient) -> None:
    signup_res = client.post(
        "/api/v1/auth/signup",
        json={
            "email": "newgolfer@example.com",
            "password": "Password123!",
            "full_name": "Taylor Reid",
            "platform_role": "golfer",
        },
    )
    assert signup_res.status_code == 201
    token = signup_res.json()["access_token"]
    assert signup_res.json()["is_demo_session"] is False

    # Update onboarding preferences
    patch_res = client.patch(
        "/api/v1/auth/me",
        headers=_auth_header(token),
        json={
            "handicap_index": "9.5",
            "golf_experience": "Single Digit",
            "home_airport": "ORD",
            "budget_range": "$2,000 - $3,000",
            "preferred_destinations_json": ["Pinehurst", "Bandon Dunes"],
            "preference_reuse_consent": True,
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["home_airport"] == "ORD"
    assert float(patch_res.json()["handicap_index"]) == 9.5

    # Forgot + reset password flow
    forgot_res = client.post("/api/v1/auth/forgot-password", json={"email": "newgolfer@example.com"})
    assert forgot_res.status_code == 200
    reset_token = forgot_res.json()["dev_reset_token"]
    assert reset_token

    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={
            "email": "newgolfer@example.com",
            "reset_token": reset_token,
            "new_password": "NewPassword456!",
        },
    )
    assert reset_res.status_code == 200

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "newgolfer@example.com", "password": "NewPassword456!"},
    )
    assert login_res.status_code == 200


def test_role_based_access_controls_for_guest_golfer_and_operations(
    client: TestClient,
    db_session: Session,
) -> None:
    seed_demo_data(db_session)

    guest_login = client.post("/api/v1/auth/demo-login", json={"email": "elena@squeez.demo"})
    golfer_login = client.post("/api/v1/auth/demo-login", json={"email": "jordan@squeez.demo"})
    ops_login = client.post("/api/v1/auth/demo-login", json={"email": "ops@squeez.demo"})

    guest_hdr = _auth_header(guest_login.json()["access_token"])
    golfer_hdr = _auth_header(golfer_login.json()["access_token"])
    ops_hdr = _auth_header(ops_login.json()["access_token"])

    trips = client.get("/api/v1/trips", headers=golfer_hdr).json()
    active_trip_id = next(t["id"] for t in trips if "2027" in t["title"])

    # Guest is strictly blocked from financials, audit, creating groups, and operations (BR-14)
    assert client.get(f"/api/v1/trips/{active_trip_id}/financials", headers=guest_hdr).status_code == 403
    assert client.get(f"/api/v1/trips/{active_trip_id}/audit", headers=guest_hdr).status_code == 403
    assert client.get("/api/v1/operations/overview", headers=guest_hdr).status_code == 403
    assert (
        client.post(
            "/api/v1/groups",
            headers=guest_hdr,
            json={"name": "Unauthorized Guest Group"},
        ).status_code
        == 403
    )

    # Guest trip planning view redacts private rooms and travel
    planning = client.get(f"/api/v1/trips/{active_trip_id}/planning", headers=guest_hdr).json()
    assert planning["privacy_redacted"] is True
    assert planning["rooms"] == []
    assert planning["travel"] == []

    # Ordinary golfer sees only personal financial obligations ("you owe" view) & is blocked from Operations
    golfer_fin = client.get(f"/api/v1/trips/{active_trip_id}/financials", headers=golfer_hdr)
    assert golfer_fin.status_code == 200
    assert golfer_fin.json()["scope"] == "personal_obligations_only"
    assert golfer_fin.json()["cost_commitments"] == []
    assert len(golfer_fin.json()["obligations"]) == 1
    assert client.get("/api/v1/operations/overview", headers=golfer_hdr).status_code == 403

    # Operations role can access Operations dashboard and audit logs
    ops_res = client.get("/api/v1/operations/overview", headers=ops_hdr)
    assert ops_res.status_code == 200
    assert ops_res.json()["metrics"]["total_users"] >= 13
