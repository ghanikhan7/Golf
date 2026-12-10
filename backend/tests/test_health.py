"""Tests for health and platform metadata endpoints."""

from fastapi.testclient import TestClient


def test_health_endpoint_returns_ok(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["prototype_mode"] is True
    assert payload["database_backend"] in {"sqlite", "postgresql"}


def test_meta_endpoint_lists_all_modules_and_tables(client: TestClient) -> None:
    response = client.get("/api/v1/meta")
    assert response.status_code == 200
    payload = response.json()
    assert payload["architecture"] == "modular_monolith"
    assert payload["simulated_financials"] is True

    expected_tables = {
        "audit_events",
        "decision_options",
        "decision_records",
        "decisions",
        "financial_reconciliations",
        "group_memberships",
        "groups",
        "itinerary_items",
        "notifications",
        "participant_obligations",
        "participants",
        "payment_records",
        "room_assignments",
        "score_conflicts",
        "score_events",
        "support_issues",
        "travel_details",
        "trip_cost_commitments",
        "trips",
        "users",
        "votes",
    }
    assert expected_tables.issubset(set(payload["domain_tables"]))
    assert len(payload["modules"]) == 12
    module_keys = {m["key"] for m in payload["modules"]}
    assert module_keys == {
        "overview",
        "groups",
        "trips",
        "discover",
        "decisions",
        "financials",
        "golf",
        "memories",
        "notifications",
        "profile",
        "settings",
        "operations",
    }
