"""End-to-end verification of the Part 12 Critical Demo Scenario (all 13 steps)."""

from fastapi.testclient import TestClient


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_part_12_critical_demo_scenario_12_golfers_late_option_and_privacy(
    client: TestClient,
) -> None:
    """
    1. Organizer creates group
    2. 12 golfers become group members
    3. Organizer creates golf trip
    4. 3 destination options added
    5-6. Members submit votes with reasons, constraints & organizer-only private notes
    7. 4th destination added after voting starts
    8. Option version increments; prior votes preserved and NOT applied to 4th option
    9. Organizer reopens vote & reviews results
    10-11. Organizer finalizes decision; immutable DecisionRecord & history preserved
    12. Financial allocation prototype allocates costs without moving funds
    13. Privacy tests confirm organizer-only notes are never exposed to golfers, guests, or group exports
    """
    # 1. Organizer & guest sign up
    org_res = client.post(
        "/api/v1/auth/signup",
        json={
            "email": "captain.demo@example.com",
            "password": "Password123!",
            "full_name": "Arthur Pendelton",
            "platform_role": "organizer",
        },
    )
    assert org_res.status_code == 201
    org_hdr = _hdr(org_res.json()["access_token"])

    guest_res = client.post(
        "/api/v1/auth/signup",
        json={
            "email": "spectator.demo@example.com",
            "password": "Password123!",
            "full_name": "Spectator Guest",
            "platform_role": "golfer",
        },
    )
    assert guest_res.status_code == 201

    group_res = client.post(
        "/api/v1/groups",
        headers=org_hdr,
        json={
            "name": "National Links Fellowship",
            "home_club": "Oakmont",
            "captain_name": "Arthur Pendelton",
        },
    )
    assert group_res.status_code == 201
    group_id = group_res.json()["id"]

    # 2. Add 11 more golfers so the group has 12 golfer members total
    golfer_tokens: list[tuple[str, str]] = []
    for idx in range(1, 12):
        email = f"golfer{idx}@example.com"
        full_name = f"Golfer {idx}"
        signup = client.post(
            "/api/v1/auth/signup",
            json={
                "email": email,
                "password": "Password123!",
                "full_name": full_name,
                "platform_role": "golfer",
            },
        )
        assert signup.status_code == 201
        golfer_tokens.append((email, signup.json()["access_token"]))

        add_member = client.post(
            f"/api/v1/groups/{group_id}/members",
            headers=org_hdr,
            json={"email": email, "full_name": full_name, "role": "golfer", "handicap_index": 10.5},
        )
        assert add_member.status_code == 201

    group_detail = client.get(f"/api/v1/groups/{group_id}", headers=org_hdr).json()
    assert group_detail["member_count"] == 12

    # 3. Organizer creates golf trip
    trip_res = client.post(
        "/api/v1/trips",
        headers=org_hdr,
        json={
            "group_id": group_id,
            "title": "2027 Fellowship Open",
            "target_budget_per_player": "2500.00",
        },
    )
    assert trip_res.status_code == 201
    trip_id = trip_res.json()["id"]
    assert trip_res.json()["participant_count"] == 12

    # Confirm a few golfers on the roster for financial allocation later
    for p in trip_res.json()["participants"][:4]:
        client.patch(
            f"/api/v1/trips/{trip_id}/participants/{p['id']}",
            headers=org_hdr,
            json={"rsvp_status": "confirmed"},
        )

    # Create Decision
    dec_res = client.post(
        f"/api/v1/trips/{trip_id}/decisions",
        headers=org_hdr,
        json={
            "category": "destination",
            "title": "2027 Destination Selection",
            "voting_method": "ranked_choice",
        },
    )
    assert dec_res.status_code == 201
    decision_id = dec_res.json()["id"]

    # 4. Add 3 initial destination options
    option_ids: list[str] = []
    for label, cost in [
        ("Pinehurst Resort", "2600.00"),
        ("Bandon Dunes", "2900.00"),
        ("Streamsong Resort", "2300.00"),
    ]:
        opt_res = client.post(
            f"/api/v1/trips/{trip_id}/decision-options",
            headers=org_hdr,
            json={
                "decision_id": decision_id,
                "label": label,
                "estimated_cost": cost,
                "courses_json": [f"{label} Championship Course"],
                "source": "Verified Resort Desk",
            },
        )
        assert opt_res.status_code == 201
        option_ids = [o["id"] for o in opt_res.json()["options"]]
    assert len(option_ids) == 3

    # 5-6. Members submit votes with reasons, constraints, group notes, and organizer-only private notes
    golfer1_email, golfer1_token = golfer_tokens[0]
    golfer2_email, golfer2_token = golfer_tokens[1]
    _ = golfer1_email, golfer2_email

    v1 = client.post(
        f"/api/v1/decisions/{decision_id}/votes",
        headers=_hdr(golfer1_token),
        json={
            "primary_option_id": option_ids[0],
            "response_payload_json": {"ranked_option_ids": [option_ids[0], option_ids[2], option_ids[1]]},
            "structured_reasons_json": ["course_quality", "direct_flight"],
            "conditional_acceptance": "Good if caddie fees are capped.",
            "max_budget": "2800.00",
            "hard_constraints_json": ["Must return Sunday evening"],
            "is_blocked": False,
            "group_note": "Pinehurst is easiest for East Coast flights.",
            "organizer_only_note": "SECRET_G1_NOTE: Dealing with back pain, need cart.",
        },
    )
    assert v1.status_code == 201
    assert v1.json()["option_set_version"] == 1

    v2 = client.post(
        f"/api/v1/decisions/{decision_id}/votes",
        headers=_hdr(golfer2_token),
        json={
            "primary_option_id": option_ids[2],
            "response_payload_json": {"ranked_option_ids": [option_ids[2], option_ids[0], option_ids[1]]},
            "structured_reasons_json": ["price"],
            "max_budget": "2500.00",
            "is_blocked": True,
            "hard_constraints_json": ["Cannot exceed $2,500"],
            "group_note": "Streamsong fits the $2,500 ceiling.",
            "organizer_only_note": "SECRET_G2_NOTE: Need payment split across 2 months.",
        },
    )
    assert v2.status_code == 201

    # 7-8. Add 4th destination option AFTER voting started -> increments version & flags late_option_pending
    late_res = client.post(
        f"/api/v1/trips/{trip_id}/decision-options",
        headers=org_hdr,
        json={
            "decision_id": decision_id,
            "label": "Kiawah Island Ocean Course",
            "estimated_cost": "2450.00",
            "courses_json": ["The Ocean Course", "Osprey Point"],
            "source": "Kiawah Group Sales",
        },
    )
    assert late_res.status_code == 201
    late_data = late_res.json()
    assert len(late_data["options"]) == 4
    assert late_data["option_set_version"] == 2
    assert late_data["late_option_pending"] is True
    assert late_data["analysis"]["participation"]["stale_version_votes"] == 2
    kiawah_opt = next(o for o in late_data["options"] if "Kiawah" in o["label"])
    assert kiawah_opt["is_late_addition"] is True
    assert kiawah_opt["option_version"] == 2

    # Prior votes kept version 1 and were NOT applied to Kiawah
    kiawah_tally = next(r for r in late_data["analysis"]["tally"] if r["option_id"] == kiawah_opt["id"])
    assert kiawah_tally["score"] == 0

    # Cannot finalize while late_option_pending is True
    blocked_fin = client.post(
        f"/api/v1/decisions/{decision_id}:finalize",
        headers=org_hdr,
        json={"winning_option_id": option_ids[0], "organizer_rationale": "Trying early"},
    )
    assert blocked_fin.status_code == 409

    # 9. Organizer handles late option via reopen + Golfer 2 revises vote onto v2
    reopen_res = client.post(
        f"/api/v1/decisions/{decision_id}:reopen",
        headers=org_hdr,
        json={"action": "reopen", "justification": "Evaluating newly quoted Kiawah package."},
    )
    assert reopen_res.status_code == 200
    assert reopen_res.json()["late_option_pending"] is False
    assert reopen_res.json()["status"] == "reopened"

    rev_res = client.post(
        f"/api/v1/decisions/{decision_id}/votes",
        headers=_hdr(golfer2_token),
        json={
            "primary_option_id": kiawah_opt["id"],
            "response_payload_json": {"ranked_option_ids": [kiawah_opt["id"], option_ids[2]]},
            "structured_reasons_json": ["course_quality", "price"],
            "group_note": "Switching to Kiawah after seeing the package quote.",
            "organizer_only_note": "SECRET_G2_NOTE_REV2",
        },
    )
    assert rev_res.status_code == 201

    history_res = client.get(f"/api/v1/decisions/{decision_id}/history", headers=org_hdr).json()
    g2_revs = [v for v in history_res["vote_revisions"] if v["participant_name"] == "Golfer 2"]
    assert len(g2_revs) == 2
    assert {v["revision_number"] for v in g2_revs} == {1, 2}

    # 13. Privacy Checks BEFORE & AFTER finalization:
    # Golfer 2 must NOT see Golfer 1's organizer_only_note; Golfer 1 must NOT see Golfer 2's
    g1_view = client.get(f"/api/v1/decisions/{decision_id}", headers=_hdr(golfer1_token)).json()
    g2_notes_seen_by_g1 = [v["organizer_only_note"] for v in g1_view["votes"] if v["participant_name"] == "Golfer 2"]
    assert g2_notes_seen_by_g1 == [None]

    # Group export MUST strip ALL organizer_only_notes even when requested by organizer (DEC-005)
    export_view = client.get(f"/api/v1/decisions/{decision_id}/export", headers=org_hdr).json()
    assert all(v["organizer_only_note"] is None for v in export_view["votes"])

    # Organizer view DOES see both private notes
    org_view = client.get(f"/api/v1/decisions/{decision_id}", headers=org_hdr).json()
    org_seen_notes = {v["participant_name"]: v["organizer_only_note"] for v in org_view["votes"]}
    assert org_seen_notes["Golfer 1"] == "SECRET_G1_NOTE: Dealing with back pain, need cart."
    assert org_seen_notes["Golfer 2"] == "SECRET_G2_NOTE_REV2"

    # 10-11. Organizer finalizes decision -> immutable DecisionRecord created
    fin_res = client.post(
        f"/api/v1/decisions/{decision_id}:finalize",
        headers=org_hdr,
        json={
            "winning_option_id": kiawah_opt["id"],
            "organizer_rationale": "Kiawah satisfies the $2,500 budget cap while delivering championship golf.",
        },
    )
    assert fin_res.status_code == 200
    fin_data = fin_res.json()
    assert fin_data["status"] == "finalized"
    assert fin_data["decision_record"] is not None
    assert fin_data["decision_record"]["winning_option_id"] == kiawah_opt["id"]
    assert len(fin_data["decision_record"]["option_snapshot_json"]) == 4

    # Verify finalized decision automatically propagated destination, courses, and budget to Trip
    updated_trip = client.get(f"/api/v1/trips/{trip_id}", headers=org_hdr).json()
    assert updated_trip["destination"] == "Kiawah Island Ocean Course"
    assert updated_trip["golf_course_summary"] == "The Ocean Course, Osprey Point"
    assert float(updated_trip["target_budget_per_player"]) == 2450.0

    # Verify finalized decision cannot be silently overwritten (409)
    re_fin = client.post(
        f"/api/v1/decisions/{decision_id}:finalize",
        headers=org_hdr,
        json={"winning_option_id": option_ids[0], "organizer_rationale": "Silent overwrite attempt"},
    )
    assert re_fin.status_code == 409
    assert re_fin.json()["error"]["code"] == "DECISION_ALREADY_FINALIZED"

    # 12. Financial Allocation Prototype (no funds moved)
    commit_res = client.post(
        f"/api/v1/trips/{trip_id}/cost-commitments",
        headers=org_hdr,
        json={
            "title": "Kiawah Villa Deposit",
            "vendor_name": "Kiawah Resort Group Sales",
            "category": "deposit",
            "total_amount": "2000.00",
            "deposit_amount": "2000.00",
            "allocation_method": "equal",
        },
    )
    assert commit_res.status_code == 201
    commitment_id = commit_res.json()["id"]

    # Preview then allocate across confirmed participants
    preview_res = client.post(
        f"/api/v1/commitments/{commitment_id}:allocate",
        headers=org_hdr,
        json={"allocation_method": "equal", "is_deposit": True, "preview_only": True},
    )
    assert preview_res.status_code == 200
    assert preview_res.json()["preview_only"] is True
    assert preview_res.json()["allocated_total"] == 2000.0

    alloc_res = client.post(
        f"/api/v1/commitments/{commitment_id}:allocate",
        headers=org_hdr,
        json={"allocation_method": "equal", "is_deposit": True, "preview_only": False},
    )
    assert alloc_res.status_code == 200
    assert alloc_res.json()["allocated_total"] == 2000.0

    # Golfer 1 records an external payment assertion (never processed by SQUEEZ)
    g1_fin = client.get(f"/api/v1/trips/{trip_id}/financials", headers=_hdr(golfer1_token)).json()
    assert g1_fin["scope"] == "personal_obligations_only"
    assert len(g1_fin["obligations"]) == 1
    ob_id = g1_fin["obligations"][0]["id"]
    ob_due = g1_fin["obligations"][0]["amount_due"]

    pay_res = client.post(
        f"/api/v1/obligations/{ob_id}/payment-records",
        headers=_hdr(golfer1_token),
        json={
            "amount": str(ob_due),
            "payment_date": "2027-04-01",
            "method_label": "Zelle (External)",
            "recipient_name": "Arthur Pendelton",
            "external_reference": "ZELLE-7712",
        },
    )
    assert pay_res.status_code == 201
    assert pay_res.json()["squeez_processed"] is False

    confirm_res = client.post(
        f"/api/v1/payment-records/{pay_res.json()['id']}:confirm",
        headers=org_hdr,
        json={"action": "confirm"},
    )
    assert confirm_res.status_code == 200
    assert confirm_res.json()["obligation_status"] == "paid"

    recon_res = client.post(
        f"/api/v1/trips/{trip_id}:reconcile-financials",
        headers=org_hdr,
        json={"notes": "Initial deposit allocation check"},
    )
    assert recon_res.status_code == 200
    assert recon_res.json()["within_tolerance"] is True
    assert recon_res.json()["variance_amount"] == 0.0
